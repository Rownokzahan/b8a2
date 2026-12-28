import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import config from "../config/env";
import type { UserRole } from "../modules/auth/auth.interface";
import { AppError } from "../utils/AppError";

type AuthUser = { id: number; role: UserRole };

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const auth =
  (...roles: UserRole[]): RequestHandler =>
  (req, _res, next) => {
    const header = req.headers.authorization;
    const parts = header?.trim().split(/\s+/);
    const token =
      parts?.length === 1
        ? parts[0]
        : parts?.length === 2 && parts[0]?.toLowerCase() === "bearer"
          ? parts[1]
          : undefined;

    if (!token) {
      next(new AppError(401, "Unauthorized access"));
      return;
    }
    if (!config.jwt_secret) {
      next(new Error("JWT configuration is missing"));
      return;
    }

    try {
      const decoded = jwt.verify(token, config.jwt_secret, {
        algorithms: ["HS256"],
      });
      if (
        typeof decoded === "string" ||
        !Number.isSafeInteger(decoded["id"]) ||
        decoded["id"] <= 0 ||
        (decoded["role"] !== "attendee" && decoded["role"] !== "organizer")
      ) {
        next(new AppError(401, "Unauthorized access"));
        return;
      }

      if (roles.length && !roles.includes(decoded["role"])) {
        next(new AppError(403, "Forbidden"));
        return;
      }

      req.user = { id: decoded["id"] as number, role: decoded["role"] };
      next();
    } catch {
      next(new AppError(401, "Unauthorized access"));
    }
  };

export default auth;
