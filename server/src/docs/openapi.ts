const errorResponse = {
  description: "Request failed",
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/Error" },
      examples: {
        validation: { value: { error: { code: "VALIDATION_ERROR", message: "Request is invalid" } } },
        unauthorized: { value: { error: { code: "UNAUTHENTICATED", message: "Authentication required" } } },
      },
    },
  },
} as const;

const staffCookie = [{ AccessCookie: [] }] as const;
const csrfHeader = {
  name: "X-CSRF-Token",
  in: "header",
  required: true,
  schema: { type: "string" },
  description: "Must match the readable csrf_token cookie. Mutations also require the configured client Origin.",
} as const;

function jsonBody(schema: string, example: unknown) {
  return {
    required: true,
    content: { "application/json": { schema: { $ref: `#/components/schemas/${schema}` }, example } },
  };
}

function dataResponse(schema: string, description = "Successful response", status = "200") {
  return {
    [status]: {
      description,
      content: { "application/json": { schema: { $ref: `#/components/schemas/${schema}` } } },
    },
    "400": errorResponse,
    "401": errorResponse,
    "403": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
    "500": errorResponse,
  };
}

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Mission Sustainability Ticket Triage API",
    version: "1.0.0",
    description: "REST API for public support ticket intake, staff ticket operations, authentication, agent administration, and measured analytics. Authentication uses an HTTP-only access cookie; never send or store a bearer token.",
  },
  servers: [{ url: "http://localhost:4000/api", description: "Local development" }],
  tags: [
    { name: "Health" }, { name: "Authentication" }, { name: "Tickets" }, { name: "Admin" },
  ],
  paths: {
    "/health": {
      get: { tags: ["Health"], summary: "Check API liveness", responses: { "200": { description: "API process is alive", content: { "application/json": { example: { status: "ok", service: "mission-sustainability-api", timestamp: "2026-01-01T00:00:00.000Z", uptimeSeconds: 15 } } } } } },
    },
    "/auth/login": {
      post: {
        tags: ["Authentication"], summary: "Log in an active admin or agent", description: "Sets HTTP-only access and readable signed CSRF cookies. Login is rate-limited and requires the configured client Origin.",
        requestBody: jsonBody("LoginRequest", { email: "agent@example.com", password: "your-password" }),
        responses: { ...dataResponse("AuthResponse"), "200": { description: "Authenticated; Set-Cookie contains access and CSRF cookies", headers: { "Set-Cookie": { schema: { type: "array", items: { type: "string" } } }, "Set-Cookie-HttpOnly": { description: "The access cookie is HttpOnly", schema: { type: "boolean", example: true } } } }, "401": errorResponse },
      },
    },
    "/auth/logout": {
      post: { tags: ["Authentication"], summary: "Clear authentication cookies", parameters: [csrfHeader], security: staffCookie, responses: { ...dataResponse("MessageResponse"), "200": { description: "Cookies cleared", headers: { "Set-Cookie": { schema: { type: "array", items: { type: "string" } } } } } } },
    },
    "/auth/me": {
      get: { tags: ["Authentication"], summary: "Get the current active user and CSRF token", security: staffCookie, responses: dataResponse("AuthResponse") },
    },
    "/tickets": {
      post: {
        tags: ["Tickets"], summary: "Submit a public support ticket", description: "Requires no customer account. Ticket persistence succeeds even if AI triage is unavailable; deterministic fallback triage is recorded.",
        requestBody: jsonBody("TicketSubmission", { customerName: "Taylor Lee", customerEmail: "taylor@example.com", subject: "Package delivery status", message: "My package has not arrived. Could you check the tracking?" }),
        responses: { ...dataResponse("TicketConfirmation", "Ticket created", "201"), "429": errorResponse },
      },
      get: {
        tags: ["Tickets"], summary: "Search and page through tickets", security: staffCookie,
        parameters: [
          { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
          { name: "search", in: "query", schema: { type: "string", maxLength: 100 }, description: "Matches ticket ID, customer name/email, or subject." },
          { name: "category", in: "query", schema: { $ref: "#/components/schemas/Category" } },
          { name: "priority", in: "query", schema: { $ref: "#/components/schemas/Priority" } },
          { name: "status", in: "query", schema: { $ref: "#/components/schemas/TicketStatus" } },
          { name: "sort", in: "query", schema: { type: "string", enum: ["asc", "desc"], default: "desc" } },
        ],
        responses: dataResponse("TicketListResponse"),
      },
    },
    "/tickets/stats": {
      get: { tags: ["Tickets"], summary: "Get queue totals by status and priority", security: staffCookie, responses: dataResponse("TicketStatsResponse") },
    },
    "/tickets/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      get: { tags: ["Tickets"], summary: "Get ticket details and audit history", security: staffCookie, responses: dataResponse("TicketDetailsResponse") },
    },
    "/tickets/{id}/classification": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      patch: { tags: ["Tickets"], summary: "Correct ticket classification", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("ClassificationCorrection", { category: "delivery", priority: "high", sentiment: "negative", summary: "Customer's package is delayed." }), responses: dataResponse("TicketMutationResponse") },
    },
    "/tickets/{id}/status": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      patch: { tags: ["Tickets"], summary: "Update ticket status", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("TicketStatusRequest", { status: "in_progress" }), responses: { ...dataResponse("TicketMutationResponse"), "409": errorResponse } },
    },
    "/tickets/{id}/retriage": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      post: { tags: ["Tickets"], summary: "Run AI triage again with fallback protection", security: staffCookie, parameters: [csrfHeader], responses: dataResponse("TicketMutationResponse") },
    },
    "/admin/analytics": {
      get: { tags: ["Admin"], summary: "Read ticket, AI, and correction analytics", description: "Admin only. Correction-based accuracy is calculated only from comparable human-reviewed AI predictions and is not universal model accuracy.", security: staffCookie, parameters: [{ name: "period", in: "query", schema: { type: "string", enum: ["7d", "30d", "90d", "all"], default: "30d" } }], responses: dataResponse("AnalyticsResponse") },
    },
    "/admin/agents": {
      get: { tags: ["Admin"], summary: "List agents with pagination", security: staffCookie, parameters: [{ name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } }, { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } }], responses: dataResponse("AgentListResponse") },
      post: { tags: ["Admin"], summary: "Create an agent account", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("CreateAgentRequest", { name: "Jordan Agent", email: "jordan@example.com", password: "use-a-strong-password" }), responses: { ...dataResponse("AgentResponse", "Agent created", "201"), "409": errorResponse } },
    },
    "/admin/agents/{id}/status": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      patch: { tags: ["Admin"], summary: "Activate or deactivate an agent", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("AgentStatusRequest", { isActive: false }), responses: dataResponse("AgentResponse") },
    },
  },
  components: {
    securitySchemes: {
      AccessCookie: { type: "apiKey", in: "cookie", name: "__Host-access_token", description: "Production cookie name. Local development uses access_token. Obtain it through POST /auth/login; do not copy it into browser storage." },
    },
    schemas: {
      Error: { type: "object", required: ["error"], properties: { error: { type: "object", required: ["code", "message"], properties: { code: { type: "string" }, message: { type: "string" } } } } },
      Category: { type: "string", enum: ["billing", "refund", "delivery", "account", "technical", "product_question", "other"] },
      Priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
      Sentiment: { type: "string", enum: ["positive", "neutral", "negative", "angry"] },
      TicketStatus: { type: "string", enum: ["triaged", "in_progress", "resolved"] },
      Classification: { type: "object", required: ["category", "priority", "sentiment", "summary"], properties: { category: { $ref: "#/components/schemas/Category" }, priority: { $ref: "#/components/schemas/Priority" }, sentiment: { $ref: "#/components/schemas/Sentiment" }, summary: { type: "string", minLength: 5, maxLength: 300 } } },
      LoginRequest: { type: "object", additionalProperties: false, required: ["email", "password"], properties: { email: { type: "string", format: "email" }, password: { type: "string", maxLength: 72 } } },
      CreateAgentRequest: { type: "object", additionalProperties: false, required: ["name", "email", "password"], properties: { name: { type: "string", minLength: 1, maxLength: 120 }, email: { type: "string", format: "email" }, password: { type: "string", minLength: 12, maxLength: 72 } } },
      AgentStatusRequest: { type: "object", additionalProperties: false, required: ["isActive"], properties: { isActive: { type: "boolean" } } },
      TicketSubmission: { type: "object", additionalProperties: false, required: ["customerName", "customerEmail", "subject", "message"], properties: { customerName: { type: "string", minLength: 1, maxLength: 120 }, customerEmail: { type: "string", format: "email", maxLength: 254 }, subject: { type: "string", minLength: 1, maxLength: 200 }, message: { type: "string", minLength: 1, maxLength: 10000 } } },
      TicketConfirmation: { type: "object", properties: { data: { type: "object", properties: { ticketId: { type: "string", example: "MS-20261218-A1B2C3D4" } } } } },
      ClassificationCorrection: { type: "object", additionalProperties: false, minProperties: 1, properties: { category: { $ref: "#/components/schemas/Category" }, priority: { $ref: "#/components/schemas/Priority" }, sentiment: { $ref: "#/components/schemas/Sentiment" }, summary: { type: "string", minLength: 5, maxLength: 300 } } },
      TicketStatusRequest: { type: "object", additionalProperties: false, required: ["status"], properties: { status: { $ref: "#/components/schemas/TicketStatus" } } },
      PublicUser: { type: "object", required: ["id", "name", "email", "role", "isActive"], properties: { id: { type: "string" }, name: { type: "string" }, email: { type: "string", format: "email" }, role: { type: "string", enum: ["admin", "agent"] }, isActive: { type: "boolean" } } },
      AuthResponse: { type: "object", properties: { data: { type: "object", properties: { user: { $ref: "#/components/schemas/PublicUser" }, csrfToken: { type: "string" } } } } },
      MessageResponse: { type: "object", properties: { data: { type: "object", properties: { message: { type: "string" } } } } },
      AgentResponse: { type: "object", properties: { data: { type: "object", properties: { agent: { $ref: "#/components/schemas/PublicUser" } } } } },
      AgentListResponse: { type: "object", properties: { data: { type: "object", properties: { agents: { type: "array", items: { $ref: "#/components/schemas/PublicUser" } }, pagination: { $ref: "#/components/schemas/Pagination" } } } } },
      Pagination: { type: "object", properties: { page: { type: "integer" }, limit: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" } } },
      TicketSummary: { type: "object", properties: { id: { type: "string" }, ticketId: { type: "string" }, customerName: { type: "string" }, customerEmail: { type: "string" }, subject: { type: "string" }, originalAiPrediction: { anyOf: [{ $ref: "#/components/schemas/Classification" }, { type: "null" }] }, currentClassification: { anyOf: [{ $ref: "#/components/schemas/Classification" }, { type: "null" }] }, triageProvider: { type: "string", enum: ["none", "openai", "rule_based"] }, triageStatus: { type: "string", enum: ["pending", "completed", "fallback"] }, triageDuration: { type: ["integer", "null"] }, triagedAt: { type: ["string", "null"], format: "date-time" }, triageHistory: { type: "array", items: { type: "object" } }, status: { $ref: "#/components/schemas/TicketStatus" }, createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" } } },
      TicketListResponse: { type: "object", properties: { data: { type: "object", properties: { tickets: { type: "array", items: { $ref: "#/components/schemas/TicketSummary" } }, pagination: { $ref: "#/components/schemas/Pagination" } } } } },
      TicketDetailsResponse: { type: "object", properties: { data: { type: "object", properties: { ticket: { allOf: [{ $ref: "#/components/schemas/TicketSummary" }, { type: "object", properties: { message: { type: "string" } } }] }, corrections: { type: "array", items: { type: "object", properties: { previousValues: { $ref: "#/components/schemas/Classification" }, correctedValues: { $ref: "#/components/schemas/Classification" }, correctedBy: { $ref: "#/components/schemas/PublicUser" }, createdAt: { type: "string", format: "date-time" } } } } } } } },
      TicketMutationResponse: { type: "object", properties: { data: { type: "object", properties: { ticket: { $ref: "#/components/schemas/TicketSummary" }, changed: { type: "boolean" } } } } },
      TicketStatsResponse: { type: "object", properties: { data: { type: "object", properties: { total: { type: "integer" }, byStatus: { type: "object", additionalProperties: { type: "integer" } }, byPriority: { type: "object", additionalProperties: { type: "integer" } } } } } },
      AnalyticsResponse: {
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "object",
            required: ["window", "tickets", "aiPerformance", "aiAccuracy"],
            properties: {
              window: { type: "object", properties: { period: { type: "string", enum: ["7d", "30d", "90d", "all"] }, from: { type: ["string", "null"], format: "date-time" }, to: { type: "string", format: "date-time" }, timeZone: { type: "string", example: "UTC" } } },
              tickets: { type: "object", properties: { total: { type: "integer" }, byCategory: { type: "object", additionalProperties: { type: "integer" } }, byPriority: { type: "object", additionalProperties: { type: "integer" } }, byStatus: { type: "object", additionalProperties: { type: "integer" } }, createdOverTime: { type: "array", items: { type: "object", properties: { date: { type: "string", format: "date-time" }, count: { type: "integer" } } } } } },
              aiPerformance: { type: "object", properties: { totalTriageRuns: { type: "integer" }, totalAiTriageAttempts: { type: "integer" }, successfulAiTriageAttempts: { type: "integer" }, failedAiTriageAttempts: { type: "integer" }, fallbackTriageCount: { type: "integer" }, aiUnavailabilityRate: { type: "number" }, fallbackRate: { type: "number" }, averageAiTriageDurationMs: { type: "number" }, aiDurationRunCount: { type: "integer" }, averageOverallTriageDurationMs: { type: "number" }, metricDefinitions: { type: "object", additionalProperties: { type: "string" } } } },
              aiAccuracy: { type: "object", properties: { ticketsWithHumanCorrections: { type: "integer" }, correctionEvents: { type: "integer" }, correctedByCategory: { type: "object", additionalProperties: { type: "integer" } }, correctedByPriority: { type: "object", additionalProperties: { type: "integer" } }, reviewedTickets: { type: "integer" }, reviewedTicketsWithPrediction: { type: "integer" }, correctedReviewedTickets: { type: "integer" }, correctionRate: { type: "number" }, comparableAiReviewedTickets: { type: "integer" }, accurateAiReviewedTickets: { type: "integer" }, correctionBasedAccuracy: { type: "number" }, metricDefinitions: { type: "object", additionalProperties: { type: "string" } } } },
            },
          },
        },
      },
    },
  },
} as const;
