import { Router } from "express";
import auth from "../../middleware/auth.middleware";
import { bookingController } from "./booking.controller";

const router = Router();

router.post("/", auth(), bookingController.bookTickets);
router.get("/", auth(), bookingController.getUserBookings);

export const bookingRoute = router;
