import type { ErrorRequestHandler } from "express";
import { AppError } from "../utils/AppError";
import sendResponse from "../utils/sendResponse";

const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    sendResponse(res, {
      statusCode: error.statusCode,
      success: false,
      message: error.message,
      ...(error.errors ? { errors: error.errors } : {}),
    });
    return;
  }

  if (error?.type === "entity.parse.failed") {
    sendResponse(res, {
      statusCode: 400,
      success: false,
      message: "Invalid JSON body",
    });
    return;
  }

  console.error("Unexpected request error:", error);
  sendResponse(res, {
    statusCode: 500,
    success: false,
    message: "Internal Server Error",
  });
};

export default errorHandler;
