
      import { createRequire } from 'module';
      const require = createRequire(import.meta.url);
    

// src/app.ts
import express from "express";

// src/modules/auth/auth.route.ts
import { Router } from "express";

// src/modules/auth/auth.service.ts
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// src/config/env.ts
import dotenv from "dotenv";
import path from "path";
dotenv.config({
  path: path.join(process.cwd(), ".env")
});
var config = {
  port: process.env.PORT,
  connection_string: process.env.DATABASE_URL,
  jwt_secret: process.env.JWT_SECRET,
  jwt_expires_in: process.env.JWT_EXPIRES_IN
};
var env_default = config;

// src/db/index.ts
import { Pool } from "pg";
var pool = new Pool({ connectionString: env_default.connection_string });
var initDB = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      role VARCHAR(20) DEFAULT 'attendee' NOT NULL CHECK (role IN ('attendee','organizer')),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS events (
      id SERIAL PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      description TEXT NOT NULL,
      category VARCHAR(255) NOT NULL,
      date TIMESTAMPTZ NOT NULL,
      location VARCHAR(255) NOT NULL,
			total_seats INT NOT NULL CHECK (total_seats > 0),
			available_seats INT NOT NULL CHECK (available_seats >= 0 AND available_seats <= total_seats),
      price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
			organizer_id INT NOT NULL REFERENCES users(id),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bookings (
      id SERIAL PRIMARY KEY,
      event_id INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
			attendee_id INT NOT NULL REFERENCES users(id),
			tickets_booked INT NOT NULL CHECK (tickets_booked > 0),
			total_price NUMERIC(20, 2) NOT NULL CHECK (total_price >= 0),
			status VARCHAR(20) DEFAULT 'confirmed' NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
			created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log("Database Connected Successfully!");
  } catch (error) {
    throw error;
  }
};

// src/utils/AppError.ts
var AppError = class extends Error {
  constructor(statusCode, message, errors) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.name = "AppError";
  }
  statusCode;
  errors;
};

// src/modules/auth/auth.service.ts
var signupUserIntoDB = async (payload) => {
  const { name, email, password, role } = payload;
  const existing = await pool.query("SELECT id FROM users WHERE email = $1", [
    email
  ]);
  if (existing.rowCount) {
    throw new AppError(409, "Email already registered");
  }
  const hashedPassword = await bcrypt.hash(password, 10);
  try {
    const result = await pool.query(
      `INSERT INTO users (name, email, password, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, created_at, updated_at`,
      [name, email, hashedPassword, role]
    );
    return result.rows[0];
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23505") {
      throw new AppError(409, "Email already registered");
    }
    throw error;
  }
};
var loginUserFromDB = async ({ email, password }) => {
  const result = await pool.query("SELECT id, name, email, password, role FROM users WHERE email = $1", [
    email
  ]);
  const user = result.rows[0];
  if (!user || !await bcrypt.compare(password, user.password)) {
    throw new AppError(401, "Invalid email or password");
  }
  if (!env_default.jwt_secret || !env_default.jwt_expires_in) {
    throw new Error("JWT configuration is missing");
  }
  const token = jwt.sign({ id: user.id, role: user.role }, env_default.jwt_secret, {
    expiresIn: env_default.jwt_expires_in
  });
  return {
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  };
};
var authService = {
  signupUserIntoDB,
  loginUserFromDB
};

// src/utils/validation.ts
var isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
var isValidEmail = (value) => value.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
var isPositiveInteger = (value) => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;
var isValidDateString = (value) => {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(
    value
  );
  if (!match || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4] ?? 0) > 59) {
    return false;
  }
  const day = /* @__PURE__ */ new Date(`${match[1]}T00:00:00.000Z`);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === match[1] && Number.isFinite(Date.parse(value));
};
var isValidPrice = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 9999999999e-2 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;

// src/utils/sendResponse.ts
var sendResponse = (res, response) => {
  const { statusCode, success, message, data, errors } = response;
  res.status(statusCode).json(
    success ? { success, message, data } : { success, message, ...errors ? { errors } : {} }
  );
};
var sendResponse_default = sendResponse;

// src/modules/auth/auth.controller.ts
var getBody = (body) => body && typeof body === "object" && !Array.isArray(body) ? body : {};
var validateCredentials = (input, errors) => {
  const email = typeof input["email"] === "string" ? input["email"].trim() : "";
  const password = input["password"];
  if (!isValidEmail(email)) {
    errors.push({ field: "email", message: "Invalid email address" });
  }
  if (!isNonEmptyString(password)) {
    errors.push({ field: "password", message: "Password is required" });
  } else if (Buffer.byteLength(password, "utf8") > 72) {
    errors.push({
      field: "password",
      message: "Password must be at most 72 bytes"
    });
  }
  return { email, password };
};
var validateSignup = (body) => {
  const input = getBody(body);
  const errors = [];
  const name = typeof input["name"] === "string" ? input["name"].trim() : "";
  const role = input["role"] === void 0 ? "attendee" : input["role"];
  if (!name || name.length > 255) {
    errors.push({
      field: "name",
      message: "Name is required and must be at most 255 characters"
    });
  }
  const credentials = validateCredentials(input, errors);
  if (role !== "attendee" && role !== "organizer") {
    errors.push({
      field: "role",
      message: "Role must be attendee or organizer"
    });
  }
  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }
  return { name, ...credentials, role };
};
var validateLogin = (body) => {
  const errors = [];
  const credentials = validateCredentials(getBody(body), errors);
  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }
  return credentials;
};
var signupUser = async (req, res, next) => {
  try {
    const payload = validateSignup(req.body);
    const result = await authService.signupUserIntoDB(payload);
    sendResponse_default(res, {
      statusCode: 201,
      success: true,
      message: "User registered successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var loginUser = async (req, res, next) => {
  try {
    const payload = validateLogin(req.body);
    const result = await authService.loginUserFromDB(payload);
    sendResponse_default(res, {
      statusCode: 200,
      success: true,
      message: "Login successful",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var authController = {
  signupUser,
  loginUser
};

// src/modules/auth/auth.route.ts
var router = Router();
router.post("/signup", authController.signupUser);
router.post("/login", authController.loginUser);
var authRoute = router;

// src/modules/event/event.route.ts
import { Router as Router2 } from "express";

// src/middleware/auth.middleware.ts
import jwt2 from "jsonwebtoken";
var auth = (...roles) => (req, _res, next) => {
  const header = req.headers.authorization;
  const parts = header?.trim().split(/\s+/);
  const token = parts?.length === 1 ? parts[0] : parts?.length === 2 && parts[0]?.toLowerCase() === "bearer" ? parts[1] : void 0;
  if (!token) {
    next(new AppError(401, "Unauthorized access"));
    return;
  }
  if (!env_default.jwt_secret) {
    next(new Error("JWT configuration is missing"));
    return;
  }
  try {
    const decoded = jwt2.verify(token, env_default.jwt_secret, {
      algorithms: ["HS256"]
    });
    if (typeof decoded === "string" || !Number.isSafeInteger(decoded["id"]) || decoded["id"] <= 0 || decoded["role"] !== "attendee" && decoded["role"] !== "organizer") {
      next(new AppError(401, "Unauthorized access"));
      return;
    }
    if (roles.length && !roles.includes(decoded["role"])) {
      next(new AppError(403, "Forbidden"));
      return;
    }
    req.user = { id: decoded["id"], role: decoded["role"] };
    next();
  } catch {
    next(new AppError(401, "Unauthorized access"));
  }
};
var auth_middleware_default = auth;

// src/modules/event/event.service.ts
var createEventIntoDB = async (payload, organizerId) => {
  const { title, description, category, date, location, total_seats, price } = payload;
  const result = await pool.query(
    `INSERT INTO events (
       title, description, category, date, location,
       total_seats, available_seats, price, organizer_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8)
     RETURNING *`,
    [
      title,
      description,
      category,
      date,
      location,
      total_seats,
      price,
      organizerId
    ]
  );
  return result.rows[0];
};
var getAllEventsFromDB = async (search) => {
  if (!search) {
    const result2 = await pool.query(
      "SELECT * FROM events ORDER BY created_at DESC"
    );
    return result2.rows;
  }
  const escapedSearch = search.replace(/[\\%_]/g, "\\$&");
  const result = await pool.query(
    `SELECT * FROM events
     WHERE title ILIKE $1 OR description ILIKE $1
     ORDER BY created_at DESC`,
    [`%${escapedSearch}%`]
  );
  return result.rows;
};
var getSingleEventFromDB = async (id) => {
  const result = await pool.query(
    `SELECT e.*,
       json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS organizer
     FROM events e
     JOIN users u ON u.id = e.organizer_id
     WHERE e.id = $1`,
    [id]
  );
  return result.rows[0];
};
var lockOwnedEvent = async (client, id, user) => {
  const event = await client.query(
    "SELECT organizer_id FROM events WHERE id = $1 FOR UPDATE",
    [id]
  );
  if (!event.rows[0]) {
    throw new AppError(404, "Event not found");
  }
  if (user.role !== "organizer" || event.rows[0].organizer_id !== user.id) {
    throw new AppError(403, "Forbidden");
  }
};
var updateEventInDB = async (id, payload, user) => {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    await lockOwnedEvent(client, id, user);
    const fields = [
      "title",
      "description",
      "category",
      "date",
      "location",
      "total_seats",
      "price"
    ];
    const assignments = [];
    const values = [];
    for (const field of fields) {
      if (payload[field] !== void 0) {
        values.push(payload[field]);
        assignments.push(`${field} = $${values.length}`);
      }
    }
    if (payload.total_seats !== void 0) {
      const sold = await client.query(
        "SELECT COALESCE(SUM(tickets_booked), 0) AS sold FROM bookings WHERE event_id = $1 AND status = $2",
        [id, "confirmed"]
      );
      const available = payload.total_seats - Number(sold.rows[0]?.sold ?? 0);
      if (available < 0) {
        throw new AppError(
          400,
          "Total seats cannot be below confirmed tickets sold"
        );
      }
      values.push(available);
      assignments.push(`available_seats = $${values.length}`);
    }
    assignments.push("updated_at = NOW()");
    values.push(id);
    const updated = await client.query(
      `UPDATE events SET ${assignments.join(", ")} WHERE id = $${values.length} RETURNING *`,
      values
    );
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError instanceof Error ? rollbackError : new Error("Rollback failed");
      console.error("Event update rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};
var deleteEventFromDB = async (id, user) => {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    await lockOwnedEvent(client, id, user);
    const confirmed = await client.query(
      "SELECT 1 FROM bookings WHERE event_id = $1 AND status = $2 LIMIT 1",
      [id, "confirmed"]
    );
    if (confirmed.rows.length) {
      throw new AppError(
        400,
        "Event has confirmed bookings and cannot be deleted"
      );
    }
    await client.query("DELETE FROM events WHERE id = $1", [id]);
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError instanceof Error ? rollbackError : new Error("Rollback failed");
      console.error("Event deletion rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};
var eventService = {
  createEventIntoDB,
  getAllEventsFromDB,
  getSingleEventFromDB,
  updateEventInDB,
  deleteEventFromDB
};

// src/modules/event/event.controller.ts
var parseEventId = (rawId) => {
  const id = typeof rawId === "string" && /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  if (!isPositiveInteger(id)) {
    throw new AppError(400, "Validation Error", [
      { field: "id", message: "ID must be a positive integer" }
    ]);
  }
  return id;
};
var validateEvent = (body, partial = false) => {
  const input = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const errors = [];
  const payload = {};
  const hasField = (field) => Object.prototype.hasOwnProperty.call(input, field);
  for (const field of [
    "title",
    "description",
    "category",
    "location"
  ]) {
    if (partial && !hasField(field)) continue;
    const value = typeof input[field] === "string" ? input[field].trim() : "";
    if (!isNonEmptyString(value) || field !== "description" && value.length > 255) {
      errors.push({
        field,
        message: field === "description" ? "Description is required" : "Required and must be at most 255 characters"
      });
    } else {
      payload[field] = value;
    }
  }
  if (!partial || hasField("date")) {
    const date = input["date"];
    if (!isValidDateString(date)) {
      errors.push({
        field: "date",
        message: "A valid ISO date and time is required"
      });
    } else {
      payload.date = date;
    }
  }
  if (!partial || hasField("total_seats")) {
    const seats = input["total_seats"];
    if (!isPositiveInteger(seats)) {
      errors.push({
        field: "total_seats",
        message: "Must be a positive integer"
      });
    } else {
      payload.total_seats = seats;
    }
  }
  if (!partial || hasField("price")) {
    const price = input["price"];
    if (!isValidPrice(price)) {
      errors.push({
        field: "price",
        message: "Must be a nonnegative amount with at most two decimal places"
      });
    } else {
      payload.price = price;
    }
  }
  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }
  if (partial && !Object.keys(payload).length) {
    throw new AppError(400, "At least one updatable field is required");
  }
  return payload;
};
var createEvent = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }
    const payload = validateEvent(req.body);
    const result = await eventService.createEventIntoDB(payload, req.user.id);
    sendResponse_default(res, {
      statusCode: 201,
      success: true,
      message: "Event created successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var getAllEvents = async (req, res, next) => {
  try {
    const search = req.query["search"];
    if (search !== void 0 && typeof search !== "string") {
      throw new AppError(400, "Validation Error", [
        { field: "search", message: "Search must be a string" }
      ]);
    }
    const result = await eventService.getAllEventsFromDB(search);
    sendResponse_default(res, {
      statusCode: 200,
      success: true,
      message: "Events retrieved successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var getSingleEvent = async (req, res, next) => {
  try {
    const id = parseEventId(req.params["id"]);
    const result = await eventService.getSingleEventFromDB(id);
    if (!result) {
      throw new AppError(404, "Event not found");
    }
    sendResponse_default(res, {
      statusCode: 200,
      success: true,
      message: "Event retrieved successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var updateEvent = async (req, res, next) => {
  try {
    const id = parseEventId(req.params["id"]);
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }
    const payload = validateEvent(req.body, true);
    const result = await eventService.updateEventInDB(id, payload, req.user);
    sendResponse_default(res, {
      statusCode: 200,
      success: true,
      message: "Event updated successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var deleteEvent = async (req, res, next) => {
  try {
    const id = parseEventId(req.params["id"]);
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }
    await eventService.deleteEventFromDB(id, req.user);
    sendResponse_default(res, {
      statusCode: 200,
      success: true,
      message: "Event deleted successfully",
      data: null
    });
  } catch (error) {
    next(error);
  }
};
var eventController = {
  createEvent,
  getAllEvents,
  getSingleEvent,
  updateEvent,
  deleteEvent
};

// src/modules/event/event.route.ts
var router2 = Router2();
router2.post("/", auth_middleware_default("organizer"), eventController.createEvent);
router2.get("/", eventController.getAllEvents);
router2.get("/:id", eventController.getSingleEvent);
router2.patch("/:id", auth_middleware_default(), eventController.updateEvent);
router2.delete("/:id", auth_middleware_default(), eventController.deleteEvent);
var eventRoute = router2;

// src/modules/booking/booking.route.ts
import { Router as Router3 } from "express";

// src/modules/booking/booking.service.ts
var bookTicketsIntoDB = async (payload, attendeeId) => {
  const { event_id, tickets_booked } = payload;
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "SELECT organizer_id, date, available_seats FROM events WHERE id = $1 FOR UPDATE",
      [event_id]
    );
    const event = result.rows[0];
    if (!event) {
      throw new AppError(404, "Event not found");
    }
    if (event.organizer_id === attendeeId) {
      throw new AppError(403, "Organizers cannot book their own events");
    }
    if (new Date(event.date) <= /* @__PURE__ */ new Date()) {
      throw new AppError(400, "Event has already passed");
    }
    if (event.available_seats < tickets_booked) {
      throw new AppError(400, "Insufficient available seats for this event");
    }
    await client.query(
      "UPDATE events SET available_seats = available_seats - $1, updated_at = NOW() WHERE id = $2",
      [tickets_booked, event_id]
    );
    const booking = await client.query(
      `INSERT INTO bookings (event_id, attendee_id, tickets_booked, total_price, status)
       SELECT id, $2::integer, $3::integer, price * $3::integer, 'confirmed'
       FROM events WHERE id = $1
       RETURNING *`,
      [event_id, attendeeId, tickets_booked]
    );
    await client.query("COMMIT");
    return booking.rows[0];
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError instanceof Error ? rollbackError : new Error("Rollback failed");
      console.error("Booking rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};
var getUserBookingsFromDB = async (attendeeId) => {
  const result = await pool.query(
    `SELECT b.id, e.id AS event_id, e.title AS event_title,
       e.date AS event_date, e.location AS event_location,
       b.tickets_booked, b.total_price, b.status, b.created_at
     FROM bookings b
     JOIN events e ON e.id = b.event_id
     WHERE b.attendee_id = $1
     ORDER BY b.created_at DESC, b.id DESC`,
    [attendeeId]
  );
  return result.rows.map((row) => ({
    id: row.id,
    event: {
      id: row.event_id,
      title: row.event_title,
      date: row.event_date,
      location: row.event_location
    },
    tickets_booked: row.tickets_booked,
    total_price: row.total_price,
    status: row.status,
    created_at: row.created_at
  }));
};
var cancelBookingInDB = async (id, attendeeId) => {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const lookup = await client.query(
      "SELECT event_id FROM bookings WHERE id = $1",
      [id]
    );
    const eventId = lookup.rows[0]?.event_id;
    if (eventId === void 0) {
      throw new AppError(404, "Booking not found");
    }
    const event = await client.query(
      "SELECT date FROM events WHERE id = $1 FOR UPDATE",
      [eventId]
    );
    const lockedEvent = event.rows[0];
    if (!lockedEvent) {
      throw new AppError(404, "Booking not found");
    }
    const booking = await client.query(
      "SELECT attendee_id, tickets_booked, status FROM bookings WHERE id = $1 FOR UPDATE",
      [id]
    );
    const lockedBooking = booking.rows[0];
    if (!lockedBooking) {
      throw new AppError(404, "Booking not found");
    }
    if (lockedBooking.attendee_id !== attendeeId) {
      throw new AppError(403, "Forbidden");
    }
    if (lockedBooking.status === "cancelled") {
      throw new AppError(409, "Booking already cancelled");
    }
    if (lockedEvent.date.getTime() <= Date.now()) {
      throw new AppError(400, "Event has already started");
    }
    const updated = await client.query(
      "UPDATE bookings SET status = 'cancelled', updated_at = NOW() WHERE id = $1 RETURNING *",
      [id]
    );
    await client.query(
      "UPDATE events SET available_seats = available_seats + $1, updated_at = NOW() WHERE id = $2",
      [lockedBooking.tickets_booked, eventId]
    );
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError instanceof Error ? rollbackError : new Error("Rollback failed");
      console.error("Booking cancellation rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};
var bookingService = {
  bookTicketsIntoDB,
  getUserBookingsFromDB,
  cancelBookingInDB
};

// src/modules/booking/booking.controller.ts
var validateBooking = (body) => {
  const input = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const eventId = input["event_id"];
  const tickets = input["tickets_booked"];
  const errors = [];
  if (!isPositiveInteger(eventId)) {
    errors.push({ field: "event_id", message: "Must be a positive integer" });
  }
  if (!isPositiveInteger(tickets)) {
    errors.push({
      field: "tickets_booked",
      message: "Must be a positive integer"
    });
  }
  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }
  return { event_id: eventId, tickets_booked: tickets };
};
var bookTickets = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }
    const payload = validateBooking(req.body);
    const result = await bookingService.bookTicketsIntoDB(payload, req.user.id);
    sendResponse_default(res, {
      statusCode: 201,
      success: true,
      message: "Tickets booked successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var getUserBookings = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }
    const result = await bookingService.getUserBookingsFromDB(req.user.id);
    sendResponse_default(res, {
      statusCode: 200,
      success: true,
      message: "Bookings retrieved successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var cancelBooking = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }
    const rawId = req.params["id"];
    const id = typeof rawId === "string" && /^\d+$/.test(rawId) ? Number(rawId) : NaN;
    if (!isPositiveInteger(id)) {
      throw new AppError(400, "Validation Error", [
        { field: "id", message: "ID must be a positive integer" }
      ]);
    }
    const result = await bookingService.cancelBookingInDB(id, req.user.id);
    sendResponse_default(res, {
      statusCode: 200,
      success: true,
      message: "Booking cancelled successfully",
      data: result
    });
  } catch (error) {
    next(error);
  }
};
var bookingController = {
  bookTickets,
  getUserBookings,
  cancelBooking
};

// src/modules/booking/booking.route.ts
var router3 = Router3();
router3.post("/", auth_middleware_default(), bookingController.bookTickets);
router3.get("/", auth_middleware_default(), bookingController.getUserBookings);
router3.patch("/:id/cancel", auth_middleware_default(), bookingController.cancelBooking);
var bookingRoute = router3;

// src/middleware/error.middleware.ts
var errorHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof AppError) {
    sendResponse_default(res, {
      statusCode: error.statusCode,
      success: false,
      message: error.message,
      ...error.errors ? { errors: error.errors } : {}
    });
    return;
  }
  if (error?.type === "entity.parse.failed") {
    sendResponse_default(res, {
      statusCode: 400,
      success: false,
      message: "Invalid JSON body"
    });
    return;
  }
  console.error("Unexpected request error:", error);
  sendResponse_default(res, {
    statusCode: 500,
    success: false,
    message: "Internal Server Error"
  });
};
var error_middleware_default = errorHandler;

// src/app.ts
var app = express();
app.use(express.json());
app.get("/", (_req, res) => {
  res.status(200).json({
    message: "This is route route"
  });
});
app.use("/api/v1/auth", authRoute);
app.use("/api/v1/events", eventRoute);
app.use("/api/v1/bookings", bookingRoute);
app.use(error_middleware_default);
var app_default = app;

// src/server.ts
var main = async () => {
  await initDB();
  app_default.listen(env_default.port, () => {
    console.log(`The server is running on port : ${env_default.port}`);
  });
};
main().catch(async (error) => {
  console.error("Server startup failed:", error);
  await pool.end();
  process.exitCode = 1;
});
//# sourceMappingURL=server.js.map