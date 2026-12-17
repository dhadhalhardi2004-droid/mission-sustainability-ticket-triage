import type { Request, Response } from "express";
import { AdminAnalyticsService, type AnalyticsWindow } from "../services/admin-analytics.service.js";
import { HttpError } from "../utils/http-error.js";
import { analyticsQuerySchema } from "../validators/analytics.validator.js";

const analyticsService = new AdminAnalyticsService();

export async function getAdminAnalytics(request: Request, response: Response): Promise<void> {
  const parsed = analyticsQuerySchema.safeParse(request.query);
  if (!parsed.success) throw new HttpError(400, "INVALID_QUERY", "Analytics query parameters are invalid");
  const analytics = await analyticsService.get(parsed.data.period as AnalyticsWindow);
  response.status(200).json({ data: analytics });
}
