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
    { name: "Health" }, { name: "Authentication" }, { name: "Tickets" }, { name: "Customer" }, { name: "Admin" }, { name: "Documentation" },
  ],
  paths: {
    "/docs/openapi.json": {
      get: { tags: ["Documentation"], summary: "Retrieve this OpenAPI contract", security: [], responses: { "200": { description: "OpenAPI 3.1 JSON document", content: { "application/json": { schema: { $ref: "#/components/schemas/OpenApiDocument" } } } } } },
    },
    "/health": {
      get: { tags: ["Health"], summary: "Check API liveness", responses: { "200": { description: "API process is alive", content: { "application/json": { example: { status: "ok", service: "mission-sustainability-api", timestamp: "2026-01-01T00:00:00.000Z", uptimeSeconds: 15 } } } } } },
    },
    "/health/ready": {
      get: { tags: ["Health"], summary: "Check database readiness", description: "Returns 503 if MongoDB is not connected or cannot answer a ping. No connection details are returned.", responses: { "200": { description: "Application and database are ready" }, "503": { description: "Database is unavailable" } } },
    },
    "/auth/login": {
      post: {
        tags: ["Authentication"], summary: "Log in an active admin with email and password", description: "Only active admins may use password login. Agents and customers use verified email OTP or Google identity. Sets HTTP-only access and readable signed CSRF cookies. Login is rate-limited and requires the configured client Origin.",
        requestBody: jsonBody("LoginRequest", { email: "agent@example.com", password: "your-password" }),
        responses: { ...dataResponse("AuthResponse"), "200": { description: "Authenticated; Set-Cookie contains access and CSRF cookies", headers: { "Set-Cookie": { schema: { type: "array", items: { type: "string" } } }, "Set-Cookie-HttpOnly": { description: "The access cookie is HttpOnly", schema: { type: "boolean", example: true } } } }, "401": errorResponse },
      },
    },
    "/auth/otp/request": {
      post: { tags: ["Authentication"], summary: "Request an email sign-in code", description: "Existing active agents may sign in; new verified identities become customers. Admins and inactive users receive the same generic response. OTP requests are rate-limited and subject to a per-email resend cooldown.", requestBody: jsonBody("OtpRequest", { email: "customer@example.com", name: "Taylor Lee" }), responses: { ...dataResponse("MessageResponse", "Request accepted", "202"), "503": errorResponse } },
    },
    "/auth/otp/verify": {
      post: { tags: ["Authentication"], summary: "Verify a single-use email code", description: "Successful verification sets the HTTP-only access and signed CSRF cookies. Codes expire and are limited to five attempts.", requestBody: jsonBody("OtpVerifyRequest", { email: "customer@example.com", code: "123456" }), security: [], responses: { ...dataResponse("AuthResponse"), "401": errorResponse } },
    },
    "/auth/google": {
      post: { tags: ["Authentication"], summary: "Sign in with a server-verified Google ID token", description: "Google ID tokens are verified against the configured OAuth web client ID and the one-time nonce returned by GET /auth/google/nonce. New identities receive only the customer role; existing admins cannot use this flow.", requestBody: jsonBody("GoogleAuthRequest", { credential: "google-id-token", nonce: "one-time-server-nonce" }), security: [], responses: { ...dataResponse("AuthResponse"), "401": errorResponse, "503": errorResponse } },
    },
    "/auth/google/nonce": {
      get: { tags: ["Authentication"], summary: "Create a one-time nonce for Google sign-in", description: "Requires the configured client Origin. The nonce is short-lived and single-use; pass it to Google Identity Services and include it with the resulting ID token.", security: [], responses: { ...dataResponse("GoogleNonceResponse"), "503": errorResponse } },
    },
    "/auth/logout": {
      post: { tags: ["Authentication"], summary: "Clear authentication cookies", description: "Requires a trusted Origin and matching signed CSRF cookie/header; an active access session is not required.", parameters: [csrfHeader], security: [], responses: { ...dataResponse("MessageResponse"), "200": { description: "Cookies cleared", headers: { "Set-Cookie": { schema: { type: "array", items: { type: "string" } } } } } } },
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
        tags: ["Tickets"], summary: "Search and page through tickets", description: "Admin and agent only.", security: staffCookie,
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
    "/customer/tickets": {
      get: { tags: ["Customer"], summary: "List the authenticated customer's tickets", description: "Customer role only. Results are scoped to the authenticated account ID and verified account email, so prior guest tickets using that verified email are available to the owner.", security: staffCookie, parameters: [{ name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } }, { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 10 } }], responses: dataResponse("CustomerTicketListResponse") },
      post: { tags: ["Customer"], summary: "Submit a ticket as the authenticated customer", description: "Customer name and email are derived from the authenticated account; callers cannot assign ticket ownership or classification.", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("CustomerTicketRequest", { subject: "Delivery question", message: "Could you provide an update on my order?" }), responses: { ...dataResponse("TicketConfirmation", "Ticket created", "201"), "429": errorResponse } },
    },
    "/customer/tickets/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      get: { tags: ["Customer"], summary: "Read one owned ticket", description: "The ticket must be associated with the authenticated account ID or its verified email; other owners receive not found.", security: staffCookie, responses: dataResponse("CustomerTicketDetailsResponse") },
    },
    "/tickets/stats": {
      get: { tags: ["Tickets"], summary: "Get queue totals by status and priority", description: "Admin and agent only.", security: staffCookie, responses: dataResponse("TicketStatsResponse") },
    },
    "/tickets/{id}": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      get: { tags: ["Tickets"], summary: "Get ticket details and audit history", description: "Admin and agent only. Includes prediction runs, linked correction records, internal notes, and status audit history.", security: staffCookie, responses: dataResponse("TicketDetailsResponse") },
    },
    "/tickets/{id}/classification": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      patch: { tags: ["Tickets"], summary: "Correct ticket classification", description: "Admin and agent only. The correction record references the current prediction event when available; ticket and history changes are transactional.", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("ClassificationCorrection", { category: "delivery", priority: "high", sentiment: "negative", summary: "Customer's package is delayed." }), responses: dataResponse("TicketMutationResponse") },
    },
    "/tickets/{id}/status": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      patch: { tags: ["Tickets"], summary: "Update ticket status", description: "Admin and agent only. The authenticated server-side actor, old/new status, source, and timestamp are written atomically with the ticket update. GET /tickets/{id} returns the audit history.", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("TicketStatusRequest", { status: "in_progress" }), responses: { ...dataResponse("TicketMutationResponse"), "401": errorResponse, "403": errorResponse, "409": errorResponse } },
    },
    "/tickets/{id}/retriage": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      post: { tags: ["Tickets"], summary: "Run AI triage again with fallback protection", description: "Admin and agent only. Adds a distinct prediction run; previous prediction and correction history are retained.", security: staffCookie, parameters: [csrfHeader], responses: dataResponse("TicketMutationResponse") },
    },
    "/tickets/{id}/notes": {
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } }],
      post: { tags: ["Tickets"], summary: "Add an internal staff note", description: "Admin and agent only. Notes are never included in customer ticket responses.", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("TicketNoteRequest", { body: "Customer confirmed the replacement delivery address." }), responses: { ...dataResponse("TicketNoteResponse", "Note created", "201") } },
    },
    "/admin/analytics": {
      get: { tags: ["Admin"], summary: "Read ticket, AI, and correction analytics", description: "Admin only. All windows use UTC with an inclusive start and exclusive end. Correction and agreement rates use reviews linked to exact prediction events; unlinked legacy reviews are excluded and counted separately.", security: staffCookie, parameters: [{ name: "period", in: "query", schema: { type: "string", enum: ["7d", "30d", "90d", "all"], default: "30d" } }], responses: dataResponse("AnalyticsResponse") },
    },
    "/admin/agents": {
      get: { tags: ["Admin"], summary: "List agents with pagination", description: "Admin only.", security: staffCookie, parameters: [{ name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } }, { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } }], responses: dataResponse("AgentListResponse") },
      post: { tags: ["Admin"], summary: "Create an agent account", description: "Admin only. Agents authenticate later using verified email OTP or Google identity; public role registration is not available.", security: staffCookie, parameters: [csrfHeader], requestBody: jsonBody("CreateAgentRequest", { name: "Jordan Agent", email: "jordan@example.com" }), responses: { ...dataResponse("AgentResponse", "Agent created", "201"), "409": errorResponse } },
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
      OpenApiDocument: { type: "object", description: "OpenAPI 3.1 contract document", additionalProperties: true },
      Error: { type: "object", required: ["error"], properties: { error: { type: "object", required: ["code", "message"], properties: { code: { type: "string" }, message: { type: "string" } } } } },
      Category: { type: "string", enum: ["billing", "refund", "delivery", "account", "technical", "product_question", "other"] },
      Priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
      Sentiment: { type: "string", enum: ["positive", "neutral", "negative", "angry"] },
      TicketStatus: { type: "string", enum: ["triaged", "in_progress", "resolved"] },
      TriageFailureCategory: { type: ["string", "null"], enum: ["configuration", "authentication", "rate_limit", "timeout", "network", "invalid_response", "provider_error", null] },
      Classification: { type: "object", required: ["category", "priority", "sentiment", "summary"], properties: { category: { $ref: "#/components/schemas/Category" }, priority: { $ref: "#/components/schemas/Priority" }, sentiment: { $ref: "#/components/schemas/Sentiment" }, summary: { type: "string", minLength: 5, maxLength: 300 } } },
      LoginRequest: { type: "object", additionalProperties: false, required: ["email", "password"], properties: { email: { type: "string", format: "email" }, password: { type: "string", maxLength: 72 } } },
      CreateAgentRequest: { type: "object", additionalProperties: false, required: ["name", "email"], properties: { name: { type: "string", minLength: 1, maxLength: 120 }, email: { type: "string", format: "email" } } },
      AgentStatusRequest: { type: "object", additionalProperties: false, required: ["isActive"], properties: { isActive: { type: "boolean" } } },
      TicketSubmission: { type: "object", additionalProperties: false, required: ["customerName", "customerEmail", "subject", "message"], properties: { customerName: { type: "string", minLength: 1, maxLength: 120 }, customerEmail: { type: "string", format: "email", maxLength: 254 }, subject: { type: "string", minLength: 1, maxLength: 200 }, message: { type: "string", minLength: 1, maxLength: 10000 } } },
      TicketConfirmation: { type: "object", properties: { data: { type: "object", properties: { ticketId: { type: "string", example: "MS-20261218-A1B2C3D4" } } } } },
      ClassificationCorrection: { type: "object", additionalProperties: false, minProperties: 1, properties: { category: { $ref: "#/components/schemas/Category" }, priority: { $ref: "#/components/schemas/Priority" }, sentiment: { $ref: "#/components/schemas/Sentiment" }, summary: { type: "string", minLength: 5, maxLength: 300 } } },
      TicketStatusRequest: { type: "object", additionalProperties: false, required: ["status"], properties: { status: { $ref: "#/components/schemas/TicketStatus" } } },
      PublicUser: { type: "object", required: ["id", "name", "email", "role", "isActive"], properties: { id: { type: "string" }, name: { type: "string" }, email: { type: "string", format: "email" }, role: { type: "string", enum: ["admin", "agent", "customer"] }, isActive: { type: "boolean" } } },
      OtpRequest: { type: "object", additionalProperties: false, required: ["email", "name"], properties: { email: { type: "string", format: "email", maxLength: 254 }, name: { type: "string", minLength: 1, maxLength: 120 } } },
      OtpVerifyRequest: { type: "object", additionalProperties: false, required: ["email", "code"], properties: { email: { type: "string", format: "email" }, code: { type: "string", pattern: "^[0-9]{6}$" } } },
      GoogleNonceResponse: { type: "object", properties: { data: { type: "object", properties: { nonce: { type: "string", minLength: 43, maxLength: 43 } } } } },
      GoogleAuthRequest: { type: "object", additionalProperties: false, required: ["credential", "nonce"], properties: { credential: { type: "string", minLength: 20, maxLength: 8192 }, nonce: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" } } },
      TicketNoteRequest: { type: "object", additionalProperties: false, required: ["body"], properties: { body: { type: "string", minLength: 1, maxLength: 5000 } } },
      TicketNoteResponse: { type: "object", properties: { data: { type: "object", properties: { note: { $ref: "#/components/schemas/TicketNote" } } } } },
      TicketNote: { type: "object", properties: { id: { type: "string" }, author: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, role: { type: "string", enum: ["admin", "agent"] } } }, body: { type: "string" }, createdAt: { type: "string", format: "date-time" } } },
      TicketStatusHistoryEntry: { type: "object", required: ["id", "actor", "previousStatus", "newStatus", "source", "createdAt"], properties: { id: { type: "string" }, actor: { type: "object", required: ["id", "name", "email", "role"], properties: { id: { type: "string" }, name: { type: "string" }, email: { type: "string", format: "email" }, role: { type: "string", enum: ["admin", "agent"] } } }, previousStatus: { $ref: "#/components/schemas/TicketStatus" }, newStatus: { $ref: "#/components/schemas/TicketStatus" }, source: { type: "string", enum: ["manual", "system"] }, createdAt: { type: "string", format: "date-time" } } },
      CustomerTicketRequest: { type: "object", additionalProperties: false, required: ["subject", "message"], properties: { subject: { type: "string", minLength: 1, maxLength: 200 }, message: { type: "string", minLength: 10, maxLength: 10000 } } },
      CustomerTicket: { type: "object", properties: { id: { type: "string" }, ticketId: { type: "string" }, subject: { type: "string" }, message: { type: "string" }, currentClassification: { anyOf: [{ $ref: "#/components/schemas/Classification" }, { type: "null" }] }, status: { $ref: "#/components/schemas/TicketStatus" }, createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" } } },
      CustomerTicketListResponse: { type: "object", properties: { data: { type: "object", properties: { tickets: { type: "array", items: { $ref: "#/components/schemas/CustomerTicket" } }, pagination: { $ref: "#/components/schemas/Pagination" } } } } },
      CustomerTicketDetailsResponse: { type: "object", properties: { data: { type: "object", properties: { ticket: { $ref: "#/components/schemas/CustomerTicket" } } } } },
      AuthResponse: { type: "object", properties: { data: { type: "object", properties: { user: { $ref: "#/components/schemas/PublicUser" }, csrfToken: { type: "string" } } } } },
      MessageResponse: { type: "object", properties: { data: { type: "object", properties: { message: { type: "string" } } } } },
      AgentResponse: { type: "object", properties: { data: { type: "object", properties: { agent: { $ref: "#/components/schemas/PublicUser" } } } } },
      AgentListResponse: { type: "object", properties: { data: { type: "object", properties: { agents: { type: "array", items: { $ref: "#/components/schemas/PublicUser" } }, pagination: { $ref: "#/components/schemas/Pagination" } } } } },
      Pagination: { type: "object", properties: { page: { type: "integer" }, limit: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" } } },
      TicketSummary: { type: "object", properties: { id: { type: "string" }, ticketId: { type: "string" }, customerName: { type: "string" }, customerEmail: { type: "string" }, subject: { type: "string" }, originalAiPrediction: { anyOf: [{ $ref: "#/components/schemas/Classification" }, { type: "null" }] }, currentClassification: { anyOf: [{ $ref: "#/components/schemas/Classification" }, { type: "null" }] }, triageProvider: { type: "string", enum: ["none", "openai", "gemini", "rule_based"] }, triageStatus: { type: "string", enum: ["pending", "processing", "completed", "fallback", "failed"] }, triageRecoveryAttempts: { type: "integer" }, triageDuration: { type: ["integer", "null"] }, triageModel: { type: ["string", "null"], maxLength: 100 }, triageFailureCategory: { $ref: "#/components/schemas/TriageFailureCategory" }, triagedAt: { type: ["string", "null"], format: "date-time" }, triageHistory: { type: "array", items: { type: "object", properties: { predictionId: { type: "string", format: "uuid", description: "Stable reference for this prediction run; absent on legacy runs." }, classification: { $ref: "#/components/schemas/Classification" }, provider: { type: "string", enum: ["openai", "gemini", "rule_based"] }, status: { type: "string", enum: ["completed", "fallback"] }, model: { type: ["string", "null"] }, failureCategory: { $ref: "#/components/schemas/TriageFailureCategory" }, durationMs: { type: "integer" }, aiAttempts: { type: "integer" }, successfulAiAttempts: { type: "integer" }, failedAiAttempts: { type: "integer" }, aiDurationMs: { type: ["integer", "null"] }, triagedAt: { type: "string", format: "date-time" } } } }, assignedAgent: { anyOf: [{ type: "object", properties: { id: { type: "string" }, name: { type: "string" }, email: { type: "string", format: "email" }, role: { type: "string", enum: ["admin", "agent"] } } }, { type: "null" }] }, status: { $ref: "#/components/schemas/TicketStatus" }, createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" } } },
      TicketListResponse: { type: "object", properties: { data: { type: "object", properties: { tickets: { type: "array", items: { $ref: "#/components/schemas/TicketSummary" } }, pagination: { $ref: "#/components/schemas/Pagination" } } } } },
      TicketDetailsResponse: { type: "object", properties: { data: { type: "object", properties: { ticket: { allOf: [{ $ref: "#/components/schemas/TicketSummary" }, { type: "object", properties: { message: { type: "string" } } }] }, corrections: { type: "array", items: { type: "object", properties: { id: { type: "string" }, predictionId: { type: ["string", "null"], format: "uuid", description: "Prediction run corrected, or null for legacy/unlinked corrections." }, previousValues: { $ref: "#/components/schemas/Classification" }, correctedValues: { $ref: "#/components/schemas/Classification" }, correctedBy: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, email: { type: "string", format: "email" }, role: { type: "string", enum: ["admin", "agent"] } } }, createdAt: { type: "string", format: "date-time" } } } }, notes: { type: "array", items: { $ref: "#/components/schemas/TicketNote" } }, statusHistory: { type: "array", items: { $ref: "#/components/schemas/TicketStatusHistoryEntry" }, description: "Empty for tickets with no status changes recorded since this audit feature was introduced." } } } } },
      TicketMutationResponse: { type: "object", properties: { data: { type: "object", properties: { ticket: { $ref: "#/components/schemas/TicketSummary" }, changed: { type: "boolean", description: "Present for classification correction responses." } } } } },
      TicketStatsResponse: { type: "object", properties: { data: { type: "object", properties: { total: { type: "integer" }, byStatus: { type: "object", additionalProperties: { type: "integer" } }, byPriority: { type: "object", additionalProperties: { type: "integer" } } } } } },
      AnalyticsResponse: {
        type: "object",
        required: ["data"],
        properties: {
          data: {
            type: "object",
            required: ["aiConfiguration", "window", "tickets", "aiPerformance", "aiAccuracy"],
            properties: {
              aiConfiguration: { type: "object", required: ["provider", "configured"], properties: { provider: { type: "string" }, configured: { type: "boolean", description: "Whether the selected provider has the required server-side credentials; never exposes credential values." } } },
              window: { type: "object", properties: { period: { type: "string", enum: ["7d", "30d", "90d", "all"] }, from: { type: ["string", "null"], format: "date-time" }, to: { type: "string", format: "date-time" }, timeZone: { type: "string", example: "UTC" } } },
              tickets: { type: "object", properties: { total: { type: "integer" }, byCategory: { type: "object", additionalProperties: { type: "integer" } }, byPriority: { type: "object", additionalProperties: { type: "integer" } }, bySentiment: { type: "object", additionalProperties: { type: "integer" } }, byStatus: { type: "object", additionalProperties: { type: "integer" } }, createdOverTime: { type: "array", items: { type: "object", properties: { date: { type: "string", format: "date-time" }, count: { type: "integer" } } } }, metricDefinitions: { type: "object", additionalProperties: { type: "string" } } } },
              aiPerformance: { type: "object", properties: { totalTriageRuns: { type: "integer" }, totalAiTriageAttempts: { type: "integer" }, successfulAiTriageAttempts: { type: "integer" }, failedAiTriageAttempts: { type: "integer" }, failedTriageOperations: { type: "integer" }, fallbackTriageCount: { type: "integer" }, aiUnavailabilityRate: { type: "number" }, aiSuccessRate: { type: "number" }, fallbackRate: { type: "number" }, averageAiTriageDurationMs: { type: "number" }, aiDurationRunCount: { type: "integer" }, averageOverallTriageDurationMs: { type: "number" }, metricDefinitions: { type: "object", additionalProperties: { type: "string" } } } },
              aiAccuracy: { type: "object", properties: { ticketsWithHumanCorrections: { type: "integer" }, correctionEvents: { type: "integer" }, correctedByCategory: { type: "object", additionalProperties: { type: "integer" } }, correctedByPriority: { type: "object", additionalProperties: { type: "integer" } }, reviewedTickets: { type: "integer" }, reviewedTicketsWithPrediction: { type: "integer" }, correctedReviewedTickets: { type: "integer" }, reviewedPredictionEvents: { type: "integer" }, correctedPredictionEvents: { type: "integer" }, correctionRate: { type: "number" }, comparableAiPredictionEvents: { type: "integer" }, accurateAiPredictionEvents: { type: "integer" }, unlinkedHistoricalReviewEvents: { type: "integer" }, comparableAiReviewedTickets: { type: "integer" }, accurateAiReviewedTickets: { type: "integer" }, correctionBasedAccuracy: { type: "number" }, metricDefinitions: { type: "object", additionalProperties: { type: "string" } } } },
            },
          },
        },
      },
    },
  },
} as const;
