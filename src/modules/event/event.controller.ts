import type { NextFunction, Request, Response } from "express";
import { eventService } from "./event.service";
import type { ICreateEvent } from "./event.interface";
import { AppError, type ValidationIssue } from "../../utils/AppError";
import {
  isNonEmptyString,
  isValidDateString,
  isPositiveInteger,
  isValidPrice,
} from "../../utils/validation";
import sendResponse from "../../utils/sendResponse";

const parseEventId = (rawId: unknown): number => {
  const id =
    typeof rawId === "string" && /^\d+$/.test(rawId) ? Number(rawId) : NaN;

  if (!isPositiveInteger(id)) {
    throw new AppError(400, "Validation Error", [
      { field: "id", message: "ID must be a positive integer" },
    ]);
  }

  return id;
};

const validateEvent = (
  body: unknown,
  partial = false,
): Partial<ICreateEvent> => {
  const input =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const errors: ValidationIssue[] = [];
  const payload: Partial<ICreateEvent> = {};
  const hasField = (field: string) =>
    Object.prototype.hasOwnProperty.call(input, field);

  for (const field of [
    "title",
    "description",
    "category",
    "location",
  ] as const) {
    if (partial && !hasField(field)) continue;
    const value = typeof input[field] === "string" ? input[field].trim() : "";
    if (
      !isNonEmptyString(value) ||
      (field !== "description" && value.length > 255)
    ) {
      errors.push({
        field,
        message:
          field === "description"
            ? "Description is required"
            : "Required and must be at most 255 characters",
      });
    } else {
      payload[field] = value;
    }
  }

  if (!partial || hasField("date")) {
    const date = input["date"];
    if (!isValidDateString(date)) {
      errors.push({
        field: "date",
        message: "A valid ISO date and time is required",
      });
    } else {
      payload.date = date;
    }
  }

  if (!partial || hasField("total_seats")) {
    const seats = input["total_seats"];
    if (!isPositiveInteger(seats)) {
      errors.push({
        field: "total_seats",
        message: "Must be a positive integer",
      });
    } else {
      payload.total_seats = seats;
    }
  }

  if (!partial || hasField("price")) {
    const price = input["price"];
    if (!isValidPrice(price)) {
      errors.push({
        field: "price",
        message: "Must be a nonnegative amount with at most two decimal places",
      });
    } else {
      payload.price = price;
    }
  }

  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }
  if (partial && !Object.keys(payload).length) {
    throw new AppError(400, "At least one updatable field is required");
  }

  return payload;
};

const createEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }

    const payload = validateEvent(req.body) as ICreateEvent;
    const result = await eventService.createEventIntoDB(payload, req.user.id);

    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: "Event created successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getAllEvents = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const search = req.query["search"];
    if (search !== undefined && typeof search !== "string") {
      throw new AppError(400, "Validation Error", [
        { field: "search", message: "Search must be a string" },
      ]);
    }

    const result = await eventService.getAllEventsFromDB(search);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Events retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getSingleEvent = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const id = parseEventId(req.params["id"]);

    const result = await eventService.getSingleEventFromDB(id);
    if (!result) {
      throw new AppError(404, "Event not found");
    }

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Event retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const updateEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseEventId(req.params["id"]);
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }

    const payload = validateEvent(req.body, true);
    const result = await eventService.updateEventInDB(id, payload, req.user);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Event updated successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const deleteEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = parseEventId(req.params["id"]);
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }

    await eventService.deleteEventFromDB(id, req.user);

    sendResponse(res, {
      statusCode: 200,
      success: true,
      message: "Event deleted successfully",
      data: null,
    });
  } catch (error) {
    next(error);
  }
};

export const eventController = {
  createEvent,
  getAllEvents,
  getSingleEvent,
  updateEvent,
  deleteEvent,
};
