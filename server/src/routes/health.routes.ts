import { Router } from "express";
import { createReadinessHandler, getHealth } from "../controllers/health.controller.js";

export const healthRouter = Router();

healthRouter.get("/", getHealth);
healthRouter.get("/ready", createReadinessHandler());
