import type { Response } from "express";
import type { ValidationIssue } from "./AppError";

type TResponse<T> = {
  statusCode: number;
  success: boolean;
  message: string;
  data?: T;
  errors?: ValidationIssue[];
};

const sendResponse = <T>(res: Response, response: TResponse<T>) => {
  const { statusCode, success, message, data, errors } = response;

  res.status(statusCode).json(
    success
      ? { success, message, data }
      : { success, message, ...(errors ? { errors } : {}) },
  );
};

export default sendResponse;
