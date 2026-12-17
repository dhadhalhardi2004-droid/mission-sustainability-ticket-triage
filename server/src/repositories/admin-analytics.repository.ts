import { TicketCorrectionModel } from "../models/ticket-correction.model.js";
import { TicketModel } from "../models/ticket.model.js";
import { TicketReviewModel } from "../models/ticket-review.model.js";

export interface AnalyticsRange {
  from: Date | null;
  to: Date;
  bucket: "day" | "month";
}

interface CountRow { _id: string | Date; count: number; }
interface TicketAggregate {
  totals: Array<{ count: number }>;
  categories: CountRow[];
  priorities: CountRow[];
  statuses: CountRow[];
  createdOverTime: CountRow[];
}
interface TriageAggregate {
  totalTriageRuns: number;
  totalAiTriageAttempts: number;
  successfulAiTriageAttempts: number;
  failedAiTriageAttempts: number;
  fallbackTriageCount: number;
  overallDurationTotal: number;
  aiDurationTotal: number;
  aiDurationRunCount: number;
}
interface CorrectionAggregate {
  events: Array<{ count: number }>;
  tickets: Array<{ count: number }>;
  categories: CountRow[];
  priorities: CountRow[];
}
interface ReviewAggregate {
  reviewedTickets: number;
  reviewedTicketsWithPrediction: number;
  correctedReviewedTickets: number;
  comparableAiReviewedTickets: number;
  accurateAiReviewedTickets: number;
}

function dateBounds(range: AnalyticsRange): Record<string, Date> {
  return {
    ...(range.from ? { $gte: range.from } : {}),
    $lte: range.to,
  };
}

function ticketTimeMatch(range: AnalyticsRange) {
  return { createdAt: dateBounds(range) };
}

export class AdminAnalyticsRepository {
  async ticketStatistics(range: AnalyticsRange): Promise<TicketAggregate> {
    const [result] = await TicketModel.aggregate<TicketAggregate>([
      { $match: ticketTimeMatch(range) },
      {
        $facet: {
          totals: [{ $count: "count" }],
          categories: [
            { $group: { _id: { $ifNull: ["$currentClassification.category", "unclassified"] }, count: { $sum: 1 } } },
          ],
          priorities: [
            { $group: { _id: { $ifNull: ["$currentClassification.priority", "unclassified"] }, count: { $sum: 1 } } },
          ],
          statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          createdOverTime: [
            {
              $group: {
                _id: { $dateTrunc: { date: "$createdAt", unit: range.bucket, timezone: "UTC" } },
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]).exec();
    return result ?? { totals: [], categories: [], priorities: [], statuses: [], createdOverTime: [] };
  }

  async triageStatistics(range: AnalyticsRange): Promise<TriageAggregate> {
    const bounds = dateBounds(range);
    const [result] = await TicketModel.aggregate<TriageAggregate>([
      { $match: { "triageHistory.triagedAt": bounds } },
      { $unwind: "$triageHistory" },
      { $match: { "triageHistory.triagedAt": bounds } },
      {
        $group: {
          _id: null,
          totalTriageRuns: { $sum: 1 },
          totalAiTriageAttempts: { $sum: { $ifNull: ["$triageHistory.aiAttempts", 0] } },
          successfulAiTriageAttempts: { $sum: { $ifNull: ["$triageHistory.successfulAiAttempts", 0] } },
          failedAiTriageAttempts: { $sum: { $ifNull: ["$triageHistory.failedAiAttempts", 0] } },
          fallbackTriageCount: {
            $sum: { $cond: [{ $eq: ["$triageHistory.provider", "rule_based"] }, 1, 0] },
          },
          overallDurationTotal: { $sum: "$triageHistory.durationMs" },
          aiDurationTotal: {
            $sum: { $cond: [{ $gt: [{ $ifNull: ["$triageHistory.aiAttempts", 0] }, 0] }, "$triageHistory.aiDurationMs", 0] },
          },
          aiDurationRunCount: {
            $sum: { $cond: [{ $gt: [{ $ifNull: ["$triageHistory.aiAttempts", 0] }, 0] }, 1, 0] },
          },
        },
      },
    ]).exec();
    return result ?? {
      totalTriageRuns: 0,
      totalAiTriageAttempts: 0,
      successfulAiTriageAttempts: 0,
      failedAiTriageAttempts: 0,
      fallbackTriageCount: 0,
      overallDurationTotal: 0,
      aiDurationTotal: 0,
      aiDurationRunCount: 0,
    };
  }

  async correctionStatistics(range: AnalyticsRange): Promise<CorrectionAggregate> {
    const [result] = await TicketCorrectionModel.aggregate<CorrectionAggregate>([
      { $match: { createdAt: dateBounds(range) } },
      {
        $facet: {
          events: [{ $count: "count" }],
          tickets: [{ $group: { _id: "$ticket" } }, { $count: "count" }],
          categories: [{ $group: { _id: "$correctedValues.category", count: { $sum: 1 } } }],
          priorities: [{ $group: { _id: "$correctedValues.priority", count: { $sum: 1 } } }],
        },
      },
    ]).exec();
    return result ?? { events: [], tickets: [], categories: [], priorities: [] };
  }

  async reviewStatistics(range: AnalyticsRange): Promise<ReviewAggregate> {
    const [result] = await TicketReviewModel.aggregate<ReviewAggregate>([
      { $match: { createdAt: dateBounds(range) } },
      { $sort: { ticket: 1, createdAt: -1, _id: -1 } },
      {
        $group: {
          _id: "$ticket",
          reviewedClassification: { $first: "$reviewedClassification" },
        },
      },
      {
        $lookup: {
          from: TicketModel.collection.name,
          localField: "_id",
          foreignField: "_id",
          as: "ticket",
        },
      },
      { $unwind: "$ticket" },
      {
        $addFields: {
          initialRun: { $arrayElemAt: ["$ticket.triageHistory", 0] },
          originalPrediction: "$ticket.originalAiPrediction",
        },
      },
      {
        $project: {
          hasPrediction: { $ne: ["$originalPrediction", null] },
          isAiComparable: {
            $and: [
              { $ne: [{ $ifNull: ["$initialRun.provider", null] }, null] },
              { $ne: ["$initialRun.provider", "rule_based"] },
              { $ne: ["$initialRun.classification", null] },
            ],
          },
          isCorrected: {
            $or: [
              { $ne: ["$reviewedClassification.category", "$originalPrediction.category"] },
              { $ne: ["$reviewedClassification.priority", "$originalPrediction.priority"] },
              { $ne: ["$reviewedClassification.sentiment", "$originalPrediction.sentiment"] },
            ],
          },
          isAccurate: {
            $and: [
              { $eq: ["$reviewedClassification.category", "$initialRun.classification.category"] },
              { $eq: ["$reviewedClassification.priority", "$initialRun.classification.priority"] },
              { $eq: ["$reviewedClassification.sentiment", "$initialRun.classification.sentiment"] },
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          reviewedTickets: { $sum: 1 },
          reviewedTicketsWithPrediction: { $sum: { $cond: ["$hasPrediction", 1, 0] } },
          correctedReviewedTickets: {
            $sum: { $cond: [{ $and: ["$hasPrediction", "$isCorrected"] }, 1, 0] },
          },
          comparableAiReviewedTickets: { $sum: { $cond: ["$isAiComparable", 1, 0] } },
          accurateAiReviewedTickets: {
            $sum: { $cond: [{ $and: ["$isAiComparable", "$isAccurate"] }, 1, 0] },
          },
        },
      },
    ]).exec();
    return result ?? {
      reviewedTickets: 0,
      reviewedTicketsWithPrediction: 0,
      correctedReviewedTickets: 0,
      comparableAiReviewedTickets: 0,
      accurateAiReviewedTickets: 0,
    };
  }
}
