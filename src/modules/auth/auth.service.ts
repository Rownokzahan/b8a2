import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import config from "../../config/env";
import { pool } from "../../db";
import { AppError } from "../../utils/AppError";

export type UserRole = "attendee" | "organizer";

export interface ISignup {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export type ILogin = Pick<ISignup, "email" | "password">;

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
    if (error instanceof Error && "code" in error && error.code === "23505") {
      throw new AppError(409, "Email already registered");
    }
    throw error;
  }
};

const loginUserFromDB = async ({ email, password }: ILogin) => {
  const result = await pool.query<{
    id: number;
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }>("SELECT id, name, email, password, role FROM users WHERE email = $1", [
    email,
  ]);
  const user = result.rows[0];

  if (!user || !(await bcrypt.compare(password, user.password))) {
    throw new AppError(401, "Invalid email or password");
  }

  if (!config.jwt_secret || !config.jwt_expires_in) {
    throw new Error("JWT configuration is missing");
  }

  const token = jwt.sign({ id: user.id, role: user.role }, config.jwt_secret, {
    expiresIn: config.jwt_expires_in as NonNullable<SignOptions["expiresIn"]>,
  });

  return {
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  };
};
export const authService = {
  signupUserIntoDB,
  loginUserFromDB,
};
