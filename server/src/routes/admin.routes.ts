import { Router } from "express";
import { createAgent, listAgents, updateAgentStatus } from "../controllers/agent.controller.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireCsrfToken } from "../middleware/csrf.js";
import { requireRole } from "../middleware/authorize.js";
import { validateBody } from "../middleware/validate-body.js";
import { asyncHandler } from "../utils/async-handler.js";
import { agentStatusBodySchema, createAgentBodySchema } from "../validators/auth.validator.js";
import { getAdminAnalytics } from "../controllers/admin-analytics.controller.js";

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole("admin"));
adminRouter.get("/analytics", asyncHandler(getAdminAnalytics));
adminRouter.post("/agents", requireCsrfToken, validateBody(createAgentBodySchema), asyncHandler(createAgent));
adminRouter.get("/agents", asyncHandler(listAgents));
adminRouter.patch("/agents/:id/status", requireCsrfToken, validateBody(agentStatusBodySchema), asyncHandler(updateAgentStatus));
