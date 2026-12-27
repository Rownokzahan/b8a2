import type { PoolClient } from "pg";
import { pool } from "../../db";
import type { UserRole } from "../auth/auth.service";
import { AppError } from "../../utils/AppError";

export interface ICreateEvent {
  title: string;
  description: string;
  category: string;
  date: string;
  location: string;
  total_seats: number;
  price: number;
}

const createEventIntoDB = async (
  payload: ICreateEvent,
  organizerId: number,
) => {
  const { title, description, category, date, location, total_seats, price } =
    payload;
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
      organizerId,
    ],
  );

  return result.rows[0];
};

const getAllEventsFromDB = async (search?: string) => {
  if (!search) {
    const result = await pool.query(
      "SELECT * FROM events ORDER BY created_at DESC",
    );
    return result.rows;
  }

  const escapedSearch = search.replace(/[\\%_]/g, "\\$&");
  const result = await pool.query(
    `SELECT * FROM events
     WHERE title ILIKE $1 OR description ILIKE $1
     ORDER BY created_at DESC`,
    [`%${escapedSearch}%`],
  );
  return result.rows;
};

const getSingleEventFromDB = async (id: number) => {
  const result = await pool.query(
    `SELECT e.*,
       json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS organizer
     FROM events e
     JOIN users u ON u.id = e.organizer_id
     WHERE e.id = $1`,
    [id],
  );

  return result.rows[0];
};

type EventUser = { id: number; role: UserRole };

const lockOwnedEvent = async (
  client: PoolClient,
  id: number,
  user: EventUser,
) => {
  const event = await client.query<{ organizer_id: number }>(
    "SELECT organizer_id FROM events WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!event.rows[0]) {
    throw new AppError(404, "Event not found");
  }
  if (user.role !== "organizer" || event.rows[0].organizer_id !== user.id) {
    throw new AppError(403, "Forbidden");
  }
};

const updateEventInDB = async (
  id: number,
  payload: Partial<ICreateEvent>,
  user: EventUser,
) => {
  const client = await pool.connect();
  let releaseError: Error | undefined;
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
      "price",
    ] as const;
    const assignments: string[] = [];
    const values: unknown[] = [];
    for (const field of fields) {
      if (payload[field] !== undefined) {
        values.push(payload[field]);
        assignments.push(`${field} = $${values.length}`);
      }
    }

    if (payload.total_seats !== undefined) {
      const sold = await client.query<{ sold: string }>(
        "SELECT COALESCE(SUM(tickets_booked), 0) AS sold FROM bookings WHERE event_id = $1 AND status = $2",
        [id, "confirmed"],
      );
      const available = payload.total_seats - Number(sold.rows[0]?.sold ?? 0);
      if (available < 0) {
        throw new AppError(
          400,
          "Total seats cannot be below confirmed tickets sold",
        );
      }
      values.push(available);
      assignments.push(`available_seats = $${values.length}`);
    }

    assignments.push("updated_at = NOW()");
    values.push(id);
    const updated = await client.query(
      `UPDATE events SET ${assignments.join(", ")} WHERE id = $${values.length} RETURNING *`,
      values,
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
      console.error("Event update rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};

const deleteEventFromDB = async (id: number, user: EventUser) => {
  const client = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await client.query("BEGIN");
    await lockOwnedEvent(client, id, user);

    const confirmed = await client.query(
      "SELECT 1 FROM bookings WHERE event_id = $1 AND status = $2 LIMIT 1",
      [id, "confirmed"],
    );
    if (confirmed.rows.length) {
      throw new AppError(
        400,
        "Event has confirmed bookings and cannot be deleted",
      );
    }

    await client.query("DELETE FROM events WHERE id = $1", [id]);
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError =
        rollbackError instanceof Error
          ? rollbackError
          : new Error("Rollback failed");
      console.error("Event deletion rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
};

export const eventService = {
  createEventIntoDB,
  getAllEventsFromDB,
  getSingleEventFromDB,
  updateEventInDB,
  deleteEventFromDB,
};
