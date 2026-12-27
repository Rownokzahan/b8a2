import bcrypt from "bcryptjs";
import { pool } from "../../db";
import { AppError } from "../../utils/AppError";

export type UserRole = "attendee" | "organizer";

export interface ISignup {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

const signupUserIntoDB = async (payload: ISignup) => {
  const { name, email, password, role } = payload;
  const existing = await pool.query("SELECT id FROM users WHERE email = $1", [
    email,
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
      [name, email, hashedPassword, role],
    );

    return result.rows[0];
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "23505"
    ) {
      throw new AppError(409, "Email already registered");
    }
    throw error;
  }
};

export const authService = {
  signupUserIntoDB,
};
