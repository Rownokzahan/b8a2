import type { NextFunction, Request, Response } from "express";
import { bookingService } from "./booking.service";
import type { IBookTickets } from "./booking.interface";
import { AppError, type ValidationIssue } from "../../utils/AppError";
import { isPositiveInteger } from "../../utils/validation";
import sendResponse from "../../utils/sendResponse";

const validateBooking = (body: unknown): IBookTickets => {
  const input =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const eventId = input["event_id"];
  const tickets = input["tickets_booked"];
  const errors: ValidationIssue[] = [];

  if (!isPositiveInteger(eventId)) {
    errors.push({ field: "event_id", message: "Must be a positive integer" });
  }
  if (!isPositiveInteger(tickets)) {
    errors.push({
      field: "tickets_booked",
      message: "Must be a positive integer",
    });
  }
  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }

  return { event_id: eventId as number, tickets_booked: tickets as number };
};

const bookTickets = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }

    const payload = validateBooking(req.body);
    const result = await bookingService.bookTicketsIntoDB(payload, req.user.id);

    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: "Tickets booked successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getUserBookings = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }

    const result = await bookingService.getUserBookingsFromDB(req.user.id);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Bookings retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const cancelBooking = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }

    const rawId = req.params["id"];
    const id =
      typeof rawId === "string" && /^\d+$/.test(rawId) ? Number(rawId) : NaN;
    if (!isPositiveInteger(id)) {
      throw new AppError(400, "Validation Error", [
        { field: "id", message: "ID must be a positive integer" },
      ]);
    }

    const result = await bookingService.cancelBookingInDB(id, req.user.id);
    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Booking cancelled successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const bookingController = {
  bookTickets,
  getUserBookings,
  cancelBooking,
};
