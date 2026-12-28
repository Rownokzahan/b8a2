import type { NextFunction, Request, Response } from "express";
import { authService } from "./auth.service";
import type { ISignup, ILogin } from "./auth.interface";
import { AppError, type ValidationIssue } from "../../utils/AppError";
import { isNonEmptyString, isValidEmail } from "../../utils/validation";
import sendResponse from "../../utils/sendResponse";

const getBody = (body: unknown): Record<string, unknown> =>
  body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};

const validateCredentials = (
  input: Record<string, unknown>,
  errors: ValidationIssue[],
): ILogin => {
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
      message: "Password must be at most 72 bytes",
    });
  }

  return { email, password: password as string };
};

const validateSignup = (body: unknown): ISignup => {
  const input = getBody(body);
  const errors: ValidationIssue[] = [];
  const name = typeof input["name"] === "string" ? input["name"].trim() : "";
  const role = input["role"] === undefined ? "attendee" : input["role"];

  if (!name || name.length > 255) {
    errors.push({
      field: "name",
      message: "Name is required and must be at most 255 characters",
    });
  }

  const credentials = validateCredentials(input, errors);
  if (role !== "attendee" && role !== "organizer") {
    errors.push({
      field: "role",
      message: "Role must be attendee or organizer",
    });
  }

  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }

  return { name, ...credentials, role: role as ISignup["role"] };
};

const validateLogin = (body: unknown): ILogin => {
  const errors: ValidationIssue[] = [];
  const credentials = validateCredentials(getBody(body), errors);

  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }

  return credentials;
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

const loginUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payload = validateLogin(req.body);
    const result = await authService.loginUserFromDB(payload);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Login successful",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const authController = {
  signupUser,
  loginUser,
};
