import { pool } from "../../db";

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

export const eventService = {
  createEventIntoDB,
  getAllEventsFromDB,
  getSingleEventFromDB,
};
