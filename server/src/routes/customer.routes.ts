import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { createCustomerTicket, getCustomerTicket, listCustomerTickets } from "../controllers/customer-ticket.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/authorize.js";
import { requireCsrfToken } from "../middleware/csrf.js";
import { asyncHandler } from "../utils/async-handler.js";

export const customerRouter = Router();

customerRouter.use(authenticate, requireRole("customer"));
customerRouter.get("/tickets", asyncHandler(listCustomerTickets));
customerRouter.get("/tickets/:id", asyncHandler(getCustomerTicket));
customerRouter.post("/tickets", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many ticket submissions. Please try again later." } },
}), requireCsrfToken, asyncHandler(createCustomerTicket));
