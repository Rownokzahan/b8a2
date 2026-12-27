import { pool } from "../../db";
import { AppError } from "../../utils/AppError";

export interface IBookTickets {
  event_id: number;
  tickets_booked: number;
}

const bookTicketsIntoDB = async (payload: IBookTickets, attendeeId: number) => {
  const { event_id, tickets_booked } = payload;
  const client = await pool.connect();
  let releaseError: Error | undefined;

  try {
    await client.query("BEGIN");
    const result = await client.query<{
      organizer_id: number;
      date: Date;
      available_seats: number;
    }>(
      "SELECT organizer_id, date, available_seats FROM events WHERE id = $1 FOR UPDATE",
      [event_id],
    );
    const event = result.rows[0];
    if (!event) {
      throw new AppError(404, "Event not found");
    }
    if (event.organizer_id === attendeeId) {
      throw new AppError(403, "Organizers cannot book their own events");
    }
    if (event.date.getTime() <= Date.now()) {
      throw new AppError(400, "Event has already started");
    }
    if (event.available_seats < tickets_booked) {
      throw new AppError(400, "Insufficient available seats for this event");
    }

    await client.query(
      "UPDATE events SET available_seats = available_seats - $1, updated_at = NOW() WHERE id = $2",
      [tickets_booked, event_id],
    );
    const booking = await client.query(
      `INSERT INTO bookings (event_id, attendee_id, tickets_booked, total_price, status)
       SELECT id, $2::integer, $3::integer, price * $3::integer, 'confirmed'
       FROM events WHERE id = $1
       RETURNING *`,
      [event_id, attendeeId, tickets_booked],
    );
    await client.query("COMMIT");
    return booking.rows[0];
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError =
        rollbackError instanceof Error
          ? rollbackError
          : new Error("Rollback failed");
      console.error("Booking rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};

const getUserBookingsFromDB = async (attendeeId: number) => {
  const result = await pool.query<{
    id: number;
    event_id: number;
    event_title: string;
    event_date: Date;
    event_location: string;
    tickets_booked: number;
    total_price: string;
    status: string;
    created_at: Date;
  }>(
    `SELECT b.id, e.id AS event_id, e.title AS event_title,
       e.date AS event_date, e.location AS event_location,
       b.tickets_booked, b.total_price, b.status, b.created_at
     FROM bookings b
     JOIN events e ON e.id = b.event_id
     WHERE b.attendee_id = $1
     ORDER BY b.created_at DESC, b.id DESC`,
    [attendeeId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    event: {
      id: row.event_id,
      title: row.event_title,
      date: row.event_date,
      location: row.event_location,
    },
    tickets_booked: row.tickets_booked,
    total_price: row.total_price,
    status: row.status,
    created_at: row.created_at,
  }));
};

const cancelBookingInDB = async (id: number, attendeeId: number) => {
  const client = await pool.connect();
  let releaseError: Error | undefined;

  try {
    await client.query("BEGIN");

    const lookup = await client.query<{ event_id: number }>(
      "SELECT event_id FROM bookings WHERE id = $1",
      [id],
    );
    const eventId = lookup.rows[0]?.event_id;
    if (eventId === undefined) {
      throw new AppError(404, "Booking not found");
    }

    const event = await client.query<{ date: Date }>(
      "SELECT date FROM events WHERE id = $1 FOR UPDATE",
      [eventId],
    );
    const lockedEvent = event.rows[0];
    if (!lockedEvent) {
      throw new AppError(404, "Booking not found");
    }

    const booking = await client.query<{
      attendee_id: number;
      tickets_booked: number;
      status: string;
    }>(
      "SELECT attendee_id, tickets_booked, status FROM bookings WHERE id = $1 FOR UPDATE",
      [id],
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
      [id],
    );
    await client.query(
      "UPDATE events SET available_seats = available_seats + $1, updated_at = NOW() WHERE id = $2",
      [lockedBooking.tickets_booked, eventId],
    );

    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError =
        rollbackError instanceof Error
          ? rollbackError
          : new Error("Rollback failed");
      console.error("Booking cancellation rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};

export const bookingService = {
  bookTicketsIntoDB,
  getUserBookingsFromDB,
  cancelBookingInDB,
};
