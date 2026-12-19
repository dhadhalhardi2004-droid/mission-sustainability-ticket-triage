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
  sentiments: CountRow[];
  statuses: CountRow[];
  createdOverTime: CountRow[];
}
interface TriageAggregate {
  totalTriageRuns: number;
  totalAiTriageAttempts: number;
  successfulAiTriageAttempts: number;
  failedAiTriageAttempts: number;
  failedTriageOperations: number;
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
  reviewedPredictionEvents: number;
  correctedPredictionEvents: number;
  comparableAiPredictionEvents: number;
  accurateAiPredictionEvents: number;
  unlinkedHistoricalReviewEvents: number;
}

function dateBounds(range: AnalyticsRange): Record<string, Date> {
  return {
    ...(range.from ? { $gte: range.from } : {}),
    $lt: range.to,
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
          sentiments: [
            { $group: { _id: { $ifNull: ["$currentClassification.sentiment", "unclassified"] }, count: { $sum: 1 } } },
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
    return result ?? { totals: [], categories: [], priorities: [], sentiments: [], statuses: [], createdOverTime: [] };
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
    const failures = await TicketModel.aggregate<{ _id: null; failedTriageOperations: number; totalAiTriageAttempts: number; failedAiTriageAttempts: number }>([
      { $match: { "triageFailureHistory.failedAt": bounds } },
      { $unwind: "$triageFailureHistory" },
      { $match: { "triageFailureHistory.failedAt": bounds } },
      { $group: {
        _id: null,
        failedTriageOperations: { $sum: 1 },
        totalAiTriageAttempts: { $sum: { $ifNull: ["$triageFailureHistory.aiAttempts", 0] } },
        failedAiTriageAttempts: { $sum: { $ifNull: ["$triageFailureHistory.failedAiAttempts", 0] } },
      } },
    ]).exec();
    const failure = failures[0];
    if (result) result.failedTriageOperations = failure?.failedTriageOperations ?? 0;
    if (result && failure) {
      result.totalAiTriageAttempts += failure.totalAiTriageAttempts;
      result.failedAiTriageAttempts += failure.failedAiTriageAttempts;
    } else if (!result && failure) {
      return {
        totalTriageRuns: 0, totalAiTriageAttempts: failure.totalAiTriageAttempts,
        successfulAiTriageAttempts: 0, failedAiTriageAttempts: failure.failedAiTriageAttempts,
        failedTriageOperations: failure.failedTriageOperations, fallbackTriageCount: 0,
        overallDurationTotal: 0, aiDurationTotal: 0, aiDurationRunCount: 0,
      };
    }
    return result ?? {
      totalTriageRuns: 0,
      totalAiTriageAttempts: 0,
      successfulAiTriageAttempts: 0,
      failedAiTriageAttempts: 0,
      failedTriageOperations: 0,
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
      { $lookup: { from: TicketModel.collection.name, localField: "ticket", foreignField: "_id", as: "ticketDoc" } },
      { $unwind: "$ticketDoc" },
      { $addFields: { matchingPrediction: { $arrayElemAt: [{ $filter: { input: "$ticketDoc.triageHistory", as: "run", cond: { $eq: ["$$run.predictionId", "$predictionId"] } } }, 0] } } },
      { $addFields: { linked: { $and: [{ $ne: [{ $ifNull: ["$predictionId", null] }, null] }, { $ne: [{ $ifNull: ["$matchingPrediction", null] }, null] }] } } },
      { $sort: { createdAt: 1, _id: 1 } },
      {
        $group: {
          _id: { $cond: ["$linked", { ticket: "$ticket", predictionId: "$predictionId" }, { legacyReview: "$_id" }] },
          linked: { $max: { $cond: ["$linked", 1, 0] } },
          isAi: { $max: { $cond: [{ $and: ["$linked", { $in: ["$matchingPrediction.provider", ["openai", "gemini"]] }] }, 1, 0] } },
          predictedClassification: { $first: "$matchingPrediction.classification" },
          latestReview: { $last: "$reviewedClassification" },
          correctionFlag: { $max: { $cond: [{ $eq: ["$wasCorrection", true] }, 1, 0] } },
        },
      },
      { $project: { linked: 1, isAi: 1, correctionFlag: 1, predictedClassification: 1, latestReview: 1 } },
      {
        $group: {
          _id: null,
          reviewedTickets: { $addToSet: { $ifNull: ["$_id.ticket", "$_id.legacyReview"] } },
          reviewedLinkedTicketIds: { $addToSet: { $cond: [{ $eq: ["$linked", 1] }, "$_id.ticket", null] } },
          correctedTicketIds: { $addToSet: { $cond: [{ $and: [{ $eq: ["$linked", 1] }, { $eq: ["$correctionFlag", 1] }] }, "$_id.ticket", null] } },
          comparableAiTicketIds: { $addToSet: { $cond: [{ $and: [{ $eq: ["$linked", 1] }, { $eq: ["$isAi", 1] }] }, "$_id.ticket", null] } },
          accurateAiTicketIds: { $addToSet: { $cond: [{ $and: [{ $eq: ["$linked", 1] }, { $eq: ["$isAi", 1] }, { $eq: ["$latestReview.category", "$predictedClassification.category"] }, { $eq: ["$latestReview.priority", "$predictedClassification.priority"] }, { $eq: ["$latestReview.sentiment", "$predictedClassification.sentiment"] }] }, "$_id.ticket", null] } },
          reviewedPredictionEvents: { $sum: { $cond: [{ $eq: ["$linked", 1] }, 1, 0] } },
          correctedPredictionEvents: { $sum: { $cond: [{ $and: [{ $eq: ["$linked", 1] }, { $eq: ["$correctionFlag", 1] }] }, 1, 0] } },
          comparableAiPredictionEvents: { $sum: { $cond: [{ $and: [{ $eq: ["$linked", 1] }, { $eq: ["$isAi", 1] }] }, 1, 0] } },
          accurateAiPredictionEvents: { $sum: { $cond: [{ $and: [{ $eq: ["$linked", 1] }, { $eq: ["$isAi", 1] }, { $eq: ["$latestReview.category", "$predictedClassification.category"] }, { $eq: ["$latestReview.priority", "$predictedClassification.priority"] }, { $eq: ["$latestReview.sentiment", "$predictedClassification.sentiment"] }] }, 1, 0] } },
          unlinkedHistoricalReviewEvents: { $sum: { $cond: [{ $eq: ["$linked", 1] }, 0, 1] } },
        },
      },
      { $addFields: {
        reviewedTickets: { $size: "$reviewedTickets" },
        reviewedTicketsWithPrediction: { $size: { $filter: { input: "$reviewedLinkedTicketIds", as: "id", cond: { $ne: ["$$id", null] } } } },
        correctedReviewedTickets: { $size: { $filter: { input: "$correctedTicketIds", as: "id", cond: { $ne: ["$$id", null] } } } },
        comparableAiReviewedTickets: { $size: { $filter: { input: "$comparableAiTicketIds", as: "id", cond: { $ne: ["$$id", null] } } } },
        accurateAiReviewedTickets: { $size: { $filter: { input: "$accurateAiTicketIds", as: "id", cond: { $ne: ["$$id", null] } } } },
      } },
    ]).exec();
    return result ?? {
      reviewedTickets: 0,
      reviewedTicketsWithPrediction: 0,
      correctedReviewedTickets: 0,
      comparableAiReviewedTickets: 0,
      accurateAiReviewedTickets: 0,
      reviewedPredictionEvents: 0,
      correctedPredictionEvents: 0,
      comparableAiPredictionEvents: 0,
      accurateAiPredictionEvents: 0,
      unlinkedHistoricalReviewEvents: 0,
    };
  }
}
