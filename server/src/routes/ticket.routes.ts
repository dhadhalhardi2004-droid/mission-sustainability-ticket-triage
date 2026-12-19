import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { createPublicTicketController, createTicketManagementController } from "../controllers/ticket.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireRole } from "../middleware/authorize.js";
import { requireCsrfToken } from "../middleware/csrf.js";
import { validateBody } from "../middleware/validate-body.js";
import { MongooseTicketRepository } from "../repositories/ticket.repository.js";
import { TicketManagementService } from "../services/ticket-management.service.js";
import { TicketService } from "../services/ticket.service.js";
import { asyncHandler } from "../utils/async-handler.js";
import { createTicketBodySchema } from "../validators/ticket.validator.js";

export const ticketService = new TicketService(new MongooseTicketRepository());

export function createTicketRouter(
  service = ticketService,
  limit = 5,
  managementService = new TicketManagementService(),
) {
  const router = Router();
  router.post("/", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many ticket submissions. Please try again later." } },
  }), validateBody(createTicketBodySchema), asyncHandler(createPublicTicketController(service)));
  router.use(authenticate, requireRole("admin", "agent"));
  const controller = createTicketManagementController(managementService);
  router.get("/", asyncHandler(controller.list));
  router.get("/stats", asyncHandler(controller.statistics));
  router.get("/:id", asyncHandler(controller.get));
  router.post("/:id/notes", requireCsrfToken, asyncHandler(controller.addNote));
  router.patch("/:id/classification", requireCsrfToken, asyncHandler(controller.correct));
  router.patch("/:id/status", requireCsrfToken, asyncHandler(controller.updateStatus));
  router.post("/:id/retriage", requireCsrfToken, asyncHandler(controller.retriage));
  return router;
}

export const ticketRouter = createTicketRouter();
