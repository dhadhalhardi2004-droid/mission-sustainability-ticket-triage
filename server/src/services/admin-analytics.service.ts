import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_SENTIMENTS,
  TICKET_STATUSES,
} from "../constants/ticket.js";
import { AdminAnalyticsRepository, type AnalyticsRange } from "../repositories/admin-analytics.repository.js";
import { env } from "../config/env.js";

export type AnalyticsWindow = "7d" | "30d" | "90d" | "all";

function distribution<T extends string>(keys: readonly T[], rows: Array<{ _id: string | Date; count: number }>) {
  const result: Record<string, number> = Object.fromEntries(keys.map((key) => [key, 0]));
  for (const row of rows) result[String(row._id)] = row.count;
  return result;
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

export class AdminAnalyticsService {
  constructor(private readonly repository = new AdminAnalyticsRepository()) {}

  async get(window: AnalyticsWindow, now = new Date()) {
    const daysByWindow: Partial<Record<AnalyticsWindow, number>> = { "7d": 7, "30d": 30, "90d": 90 };
    const days = daysByWindow[window];
    const range: AnalyticsRange = {
      from: days ? new Date(now.getTime() - days * 24 * 60 * 60 * 1000) : null,
      to: now,
      bucket: window === "all" ? "month" : "day",
    };
    const [tickets, triage, corrections, reviews] = await Promise.all([
      this.repository.ticketStatistics(range),
      this.repository.triageStatistics(range),
      this.repository.correctionStatistics(range),
      this.repository.reviewStatistics(range),
    ]);

    const totalTickets = tickets.totals[0]?.count ?? 0;
    const correctionEvents = corrections.events[0]?.count ?? 0;
    const ticketsWithHumanCorrections = corrections.tickets[0]?.count ?? 0;
    const correctionDenominator = reviews.reviewedPredictionEvents;
    const accuracyDenominator = reviews.comparableAiPredictionEvents;

    return {
      aiConfiguration: {
        provider: env.AI_PROVIDER,
        configured: (env.AI_PROVIDER === "openai" || env.AI_PROVIDER === "gemini") && Boolean(env.AI_API_KEY),
      },
      window: {
        period: window,
        from: range.from,
        to: range.to,
        timeZone: "UTC",
      },
      tickets: {
        total: totalTickets,
        byCategory: distribution(TICKET_CATEGORIES, tickets.categories),
        byPriority: distribution(TICKET_PRIORITIES, tickets.priorities),
        bySentiment: distribution(TICKET_SENTIMENTS, tickets.sentiments),
        byStatus: distribution(TICKET_STATUSES, tickets.statuses),
        createdOverTime: tickets.createdOverTime.map((row) => ({
          date: row._id instanceof Date ? row._id.toISOString() : String(row._id),
          count: row.count,
        })),
        metricDefinitions: {
          total: "Unique tickets created in the selected window, including pending and failed triage tickets.",
          byCategory: "Current category for tickets created in the selected window; unclassified tickets are included explicitly.",
          byPriority: "Current priority for tickets created in the selected window; unclassified tickets are included explicitly.",
          bySentiment: "Current sentiment for tickets created in the selected window; unclassified tickets are included explicitly.",
          byStatus: "Current workflow status for tickets created in the selected window, including tickets with pending or failed triage.",
          createdOverTime: "Ticket creation count by UTC calendar day (or UTC month for all time), from inclusive and to exclusive.",
        },
      },
      aiPerformance: {
        totalTriageRuns: triage.totalTriageRuns,
        totalAiTriageAttempts: triage.totalAiTriageAttempts,
        successfulAiTriageAttempts: triage.successfulAiTriageAttempts,
        failedAiTriageAttempts: triage.failedAiTriageAttempts,
        failedTriageOperations: triage.failedTriageOperations,
        fallbackTriageCount: triage.fallbackTriageCount,
        aiUnavailabilityRate: ratio(triage.failedAiTriageAttempts, triage.totalAiTriageAttempts),
        aiSuccessRate: ratio(triage.successfulAiTriageAttempts, triage.totalAiTriageAttempts),
        fallbackRate: ratio(triage.fallbackTriageCount, triage.totalTriageRuns),
        averageAiTriageDurationMs: ratio(triage.aiDurationTotal, triage.aiDurationRunCount),
        aiDurationRunCount: triage.aiDurationRunCount,
        averageOverallTriageDurationMs: ratio(triage.overallDurationTotal, triage.totalTriageRuns),
        metricDefinitions: {
          totalAiTriageAttempts: "Individual provider requests; retries count as separate attempts.",
          successfulAiTriageAttempts: "Provider requests that returned a response accepted by server-side schema validation.",
          failedAiTriageAttempts: "Provider requests that errored or returned unusable structured output; retries are counted individually.",
          failedTriageOperations: "Triage operations recorded in failure history that did not produce a triage result; these are not included in completed triage runs.",
          aiSuccessRate: "Validated successful provider requests divided by all provider requests. Zero when no requests were recorded.",
          aiUnavailabilityRate: "Failed provider requests divided by all provider requests. Missing credentials before a request produce fallback but are not in this denominator.",
          fallbackRate: "Triage runs handled by deterministic rules divided by all recorded triage runs. This includes missing configuration and unusable provider responses.",
          averageAiTriageDurationMs: "Average elapsed time spent awaiting and validating provider responses for runs that made at least one provider request. Retry backoff and deterministic fallback processing are excluded.",
          aiDurationHistoricalLimitations: "Runs recorded before provider-only timing was introduced may include retry backoff or fallback processing after provider errors; analytics cannot separate those components for older records.",
          averageOverallTriageDurationMs: "Average elapsed duration across all recorded triage runs, including fallback runs.",
          historicalAttemptLimitations: "Triage histories created before request-level counters were introduced have no reconstructable retry counts; missing historical counters contribute zero attempts.",
        },
      },
      aiAccuracy: {
        ticketsWithHumanCorrections,
        correctionEvents,
        correctedByCategory: distribution(TICKET_CATEGORIES, corrections.categories),
        correctedByPriority: distribution(TICKET_PRIORITIES, corrections.priorities),
        reviewedTickets: reviews.reviewedTickets,
        reviewedTicketsWithPrediction: reviews.reviewedTicketsWithPrediction,
        correctedReviewedTickets: reviews.correctedReviewedTickets,
        correctionRate: ratio(reviews.correctedPredictionEvents, correctionDenominator),
        reviewedPredictionEvents: correctionDenominator,
        correctedPredictionEvents: reviews.correctedPredictionEvents,
        comparableAiPredictionEvents: accuracyDenominator,
        accurateAiPredictionEvents: reviews.accurateAiPredictionEvents,
        unlinkedHistoricalReviewEvents: reviews.unlinkedHistoricalReviewEvents,
        comparableAiReviewedTickets: reviews.comparableAiReviewedTickets,
        accurateAiReviewedTickets: reviews.accurateAiReviewedTickets,
        correctionBasedAccuracy: ratio(reviews.accurateAiPredictionEvents, accuracyDenominator),
        metricDefinitions: {
          ticketsWithHumanCorrections: "Distinct tickets with at least one TicketCorrection record in the selected period.",
          correctionEvents: "Human correction records created in the selected review-event window; repeated corrections are separate events.",
          correctionRate: "Unique linked prediction events explicitly marked as human corrections divided by unique linked prediction events reviewed in the selected window. A no-change review is not a correction. Summary wording is excluded.",
          reviewedTicketsWithPrediction: "Distinct tickets with at least one review linked to an exact stored prediction event; legacy unlinked reviews are excluded.",
          correctedReviewedTickets: "Distinct tickets with at least one linked prediction event explicitly marked as corrected in the selected review window.",
          comparableAiReviewedTickets: "Distinct tickets with at least one linked provider-backed AI prediction event reviewed in the selected window.",
          accurateAiReviewedTickets: "Distinct tickets with at least one linked provider-backed prediction event that exactly matches its latest review in the selected window.",
          correctionBasedAccuracy: "Exact category, priority, and sentiment agreement between the latest review in the window and the exact linked provider-backed prediction event, divided by comparable linked prediction events. This is not accuracy across all tickets.",
          unlinkedHistoricalReviewEvents: "Review events whose prediction reference is missing or no longer resolves to a stored triage run; excluded from event-based rates because their meaning cannot be inferred safely.",
          correctedByCategoryAndPriority: "Correction events grouped by the category and priority values recorded after the correction; a ticket corrected multiple times contributes multiple events.",
          historicalReviewLimitations: "Legacy reviews without prediction references are excluded from correction and agreement denominators and reported as unlinked. No historical prediction links are fabricated.",
        },
      },
    };
  }
}
