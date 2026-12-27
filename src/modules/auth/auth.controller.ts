import type { NextFunction, Request, Response } from "express";
import { authService, type ISignup } from "./auth.service";
import { AppError, type ValidationIssue } from "../../utils/AppError";
import { isNonEmptyString, isValidEmail } from "../../utils/validation";
import sendResponse from "../../utils/sendResponse";

const validateSignup = (body: unknown): ISignup => {
  const input =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const errors: ValidationIssue[] = [];
  const name = typeof input["name"] === "string" ? input["name"].trim() : "";
  const email = typeof input["email"] === "string" ? input["email"].trim() : "";
  const password = input["password"];
  const role = input["role"] === undefined ? "attendee" : input["role"];

  if (!name || name.length > 255) {
    errors.push({
      field: "name",
      message: "Name is required and must be at most 255 characters",
    });
  }
  if (!isValidEmail(email)) {
    errors.push({ field: "email", message: "Invalid email address" });
  }
  if (!isNonEmptyString(password)) {
    errors.push({ field: "password", message: "Password is required" });
  } else if (Buffer.byteLength(password, "utf8") > 72) {
    errors.push({
      field: "password",
      message: "Password must be at most 72 bytes",
    });
  }
  if (role !== "attendee" && role !== "organizer") {
    errors.push({
      field: "role",
      message: "Role must be attendee or organizer",
    });
  }

  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }

  return {
    name,
    email,
    password: password as string,
    role: role as ISignup["role"],
  };
};

const signupUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = validateSignup(req.body);
    const result = await authService.signupUserIntoDB(payload);

    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: "User registered successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const authController = {
  signupUser,
};
