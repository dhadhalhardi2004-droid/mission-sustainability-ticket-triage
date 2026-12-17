import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from "../constants/ticket.js";
import { AdminAnalyticsRepository, type AnalyticsRange } from "../repositories/admin-analytics.repository.js";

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
    const correctionDenominator = reviews.reviewedTicketsWithPrediction;
    const accuracyDenominator = reviews.comparableAiReviewedTickets;

    return {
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
        byStatus: distribution(TICKET_STATUSES, tickets.statuses),
        createdOverTime: tickets.createdOverTime.map((row) => ({
          date: row._id instanceof Date ? row._id.toISOString() : String(row._id),
          count: row.count,
        })),
      },
      aiPerformance: {
        totalTriageRuns: triage.totalTriageRuns,
        totalAiTriageAttempts: triage.totalAiTriageAttempts,
        successfulAiTriageAttempts: triage.successfulAiTriageAttempts,
        failedAiTriageAttempts: triage.failedAiTriageAttempts,
        fallbackTriageCount: triage.fallbackTriageCount,
        aiUnavailabilityRate: ratio(triage.failedAiTriageAttempts, triage.totalAiTriageAttempts),
        fallbackRate: ratio(triage.fallbackTriageCount, triage.totalTriageRuns),
        averageAiTriageDurationMs: ratio(triage.aiDurationTotal, triage.aiDurationRunCount),
        aiDurationRunCount: triage.aiDurationRunCount,
        averageOverallTriageDurationMs: ratio(triage.overallDurationTotal, triage.totalTriageRuns),
        metricDefinitions: {
          totalAiTriageAttempts: "Individual provider requests; retries count as separate attempts.",
          successfulAiTriageAttempts: "Provider requests that returned a response accepted by server-side schema validation.",
          failedAiTriageAttempts: "Provider requests that errored or returned unusable structured output; retries are counted individually.",
          aiUnavailabilityRate: "Failed provider requests divided by all provider requests. Missing credentials before a request produce fallback but are not in this denominator.",
          fallbackRate: "Triage runs handled by deterministic rules divided by all recorded triage runs. This includes missing configuration and unusable provider responses.",
          averageAiTriageDurationMs: "Average provider processing time for runs that made at least one provider request; excludes deterministic fallback-only runs.",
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
        reviewedTicketsWithPrediction: correctionDenominator,
        correctedReviewedTickets: reviews.correctedReviewedTickets,
        correctionRate: ratio(reviews.correctedReviewedTickets, correctionDenominator),
        comparableAiReviewedTickets: accuracyDenominator,
        accurateAiReviewedTickets: reviews.accurateAiReviewedTickets,
        correctionBasedAccuracy: ratio(reviews.accurateAiReviewedTickets, accuracyDenominator),
        metricDefinitions: {
          ticketsWithHumanCorrections: "Distinct tickets with at least one TicketCorrection record in the selected period.",
          correctionRate: "Distinct reviewed tickets whose latest recorded reviewed category, priority, or sentiment differs from the stored original prediction, divided by reviewed tickets with an original prediction. Summary wording is excluded.",
          correctionBasedAccuracy: "Among tickets with a human review, an original provider-backed AI prediction, and a recorded first triage run: exact agreement on category, priority, and sentiment divided by comparable reviewed tickets. Summary wording is excluded. This is not accuracy across all tickets.",
          correctedByCategoryAndPriority: "Correction events grouped by the category and priority values recorded after the correction; a ticket corrected multiple times contributes multiple events.",
          historicalReviewLimitations: "Review coverage begins when TicketReview events were introduced; older ticket corrections are counted as corrections but cannot establish whether an unchanged review occurred.",
        },
      },
    };
  }
}
