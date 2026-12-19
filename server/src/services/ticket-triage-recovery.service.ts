import { randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import type { TicketDocument } from "../models/ticket.model.js";
import type { TriageFailureCategory } from "../types/domain.js";
import type { TicketRepository } from "../repositories/ticket.repository.js";
import { AiProviderError } from "../integrations/ai/ai-provider.error.js";
import { TicketTriageService, TriageFallbackError } from "./ticket-triage.service.js";

const DEFAULT_MAX_RECOVERY_ATTEMPTS = 5;
const DEFAULT_LEASE_MS = 120_000;
const DEFAULT_POLL_MS = 5_000;

export interface TriageRecoveryOptions {
  maxAttempts?: number;
  leaseMs?: number;
  retryDelayMs?: (attempt: number) => number;
}

function safeFailureCategory(error: unknown): TriageFailureCategory {
  return error instanceof AiProviderError ? error.failureCategory : "provider_error";
}

/** Durable, lease-based recovery for initial ticket triage. The ticket itself is the queue record. */
export class TicketTriageRecoveryService {
  private readonly maxAttempts: number;
  private readonly leaseMs: number;
  private readonly retryDelayMs: (attempt: number) => number;

  constructor(
    private readonly tickets: TicketRepository,
    private readonly triage: TicketTriageService = new TicketTriageService(),
    options: TriageRecoveryOptions = {},
  ) {
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_RECOVERY_ATTEMPTS;
    this.leaseMs = options.leaseMs ?? Math.max(DEFAULT_LEASE_MS, env.AI_TIMEOUT_MS * env.AI_MAX_ATTEMPTS + 10_000);
    this.retryDelayMs = options.retryDelayMs ?? ((attempt) => Math.min(60_000, 1_000 * 2 ** Math.max(0, attempt - 1)));
  }

  async processTicket(id: string): Promise<boolean> {
    const now = new Date();
    await this.tickets.failExhaustedTriageClaims(now, this.maxAttempts);
    const claim = await this.tickets.claimTriageTicket({
      now,
      leaseUntil: new Date(Date.now() + this.leaseMs),
      leaseToken: randomUUID(),
      id,
      maxAttempts: this.maxAttempts,
    });
    if (!claim) return false;
    await this.processClaim(claim);
    return true;
  }

  async processNext(): Promise<boolean> {
    const now = new Date();
    await this.tickets.failExhaustedTriageClaims(now, this.maxAttempts);
    const claim = await this.tickets.claimTriageTicket({
      now,
      leaseUntil: new Date(now.getTime() + this.leaseMs),
      leaseToken: randomUUID(),
      maxAttempts: this.maxAttempts,
    });
    if (!claim) return false;
    await this.processClaim(claim);
    return true;
  }

  async retryFailedTicket(id: string): Promise<boolean> {
    await this.tickets.resetFailedTriage(id, new Date());
    return this.processTicket(id);
  }

  private async processClaim(claim: TicketDocument): Promise<void> {
    const token = claim.triageLeaseToken;
    if (!token) return;
    try {
      const outcome = await this.triage.triage({ subject: claim.subject, message: claim.message });
      // One atomic compare-and-set appends history and marks completion. A later worker
      // cannot append a duplicate if this write succeeded but its acknowledgement was lost.
      await this.tickets.completeInitialTriage(claim._id.toString(), token, outcome);
    } catch (error) {
      const nextAttempt = claim.triageRecoveryAttempts;
      const retryAt = nextAttempt < this.maxAttempts
        ? new Date(Date.now() + this.retryDelayMs(nextAttempt))
        : null;
      try {
        const failureAttempt = error instanceof TriageFallbackError ? error.attempt : undefined;
        await this.tickets.failTriageClaim(claim._id.toString(), token, safeFailureCategory(error), retryAt, failureAttempt);
      } catch {
        // If Mongo is unavailable, leave the lease in place. Another process will reclaim
        // the ticket after it expires, so the durable work item is not discarded.
      }
      console.error("Initial ticket triage could not be persisted", {
        ticketId: claim.ticketId,
        failureCategory: safeFailureCategory(error),
        recoveryAttempt: nextAttempt,
        retryScheduled: retryAt !== null,
      });
    }
  }
}

export class TicketTriageRecoveryWorker {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | undefined;

  constructor(private readonly recovery: TicketTriageRecoveryService, private readonly intervalMs = DEFAULT_POLL_MS) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick().catch(() => console.warn("Triage recovery poll failed; the worker will retry")), this.intervalMs);
    this.timer.unref();
    void this.tick().catch(() => console.warn("Triage recovery poll failed; the worker will retry"));
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.running?.catch(() => undefined);
  }

  private tick(): Promise<void> {
    if (this.running) return this.running;
    this.running = (async () => {
      for (let index = 0; index < 20; index += 1) {
        if (!await this.recovery.processNext()) break;
      }
    })().finally(() => { this.running = undefined; });
    return this.running;
  }
}
