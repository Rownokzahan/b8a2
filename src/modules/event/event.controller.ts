import type { NextFunction, Request, Response } from "express";
import { eventService, type ICreateEvent } from "./event.service";
import { AppError, type ValidationIssue } from "../../utils/AppError";
import {
  isNonEmptyString,
  isValidDateString,
  isPositiveInteger,
  isValidPrice,
} from "../../utils/validation";
import sendResponse from "../../utils/sendResponse";

const validateCreateEvent = (body: unknown): ICreateEvent => {
  const input =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  const errors: ValidationIssue[] = [];
  const title = typeof input["title"] === "string" ? input["title"].trim() : "";
  const description =
    typeof input["description"] === "string" ? input["description"].trim() : "";
  const category =
    typeof input["category"] === "string" ? input["category"].trim() : "";
  const location =
    typeof input["location"] === "string" ? input["location"].trim() : "";
  const date = input["date"];
  const totalSeats = input["total_seats"];
  const price = input["price"];

  for (const [field, value] of Object.entries({ title, category, location })) {
    if (!isNonEmptyString(value) || value.length > 255) {
      errors.push({
        field,
        message: "Required and must be at most 255 characters",
      });
    }
  }
  if (!isNonEmptyString(description)) {
    errors.push({ field: "description", message: "Description is required" });
  }
  if (!isValidDateString(date)) {
    errors.push({
      field: "date",
      message: "A valid ISO date and time is required",
    });
  }
  if (!isPositiveInteger(totalSeats)) {
    errors.push({
      field: "total_seats",
      message: "Must be a positive integer",
    });
  }
  if (!isValidPrice(price)) {
    errors.push({
      field: "price",
      message: "Must be a nonnegative amount with at most two decimal places",
    });
  }

  if (errors.length) {
    throw new AppError(400, "Validation Error", errors);
  }

  return {
    title,
    description,
    category,
    date: date as string,
    location,
    total_seats: totalSeats as number,
    price: price as number,
  };
};

const createEvent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError(401, "Unauthorized access");
    }

    const payload = validateCreateEvent(req.body);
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
    const rawId = req.params["id"];
    const id =
      typeof rawId === "string" && /^\d+$/.test(rawId) ? Number(rawId) : NaN;

    if (!isPositiveInteger(id)) {
      throw new AppError(400, "Validation Error", [
        { field: "id", message: "ID must be a positive integer" },
      ]);
    }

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

export const eventController = {
  createEvent,
  getAllEvents,
  getSingleEvent,
};
