import type { UserDocument } from "../models/user.model.js";
import type { UserRepository } from "../repositories/user.repository.js";
import { HttpError } from "../utils/http-error.js";
import { hashPassword } from "../utils/password.js";

export interface CreateAgentInput {
  name: string;
  email: string;
  password: string;
}

export class AgentService {
  constructor(private readonly users: UserRepository) {}

  async create(input: CreateAgentInput): Promise<UserDocument> {
    try {
      return await this.users.create({
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        role: "agent",
      });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        throw new HttpError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
      }
      throw error;
    }
  }

  list(page: number, limit: number): Promise<{ agents: UserDocument[]; total: number }> {
    return this.users.listAgents(page, limit);
  }

  async setActiveStatus(id: string, isActive: boolean): Promise<UserDocument> {
    const agent = await this.users.updateAgentStatus(id, isActive);
    if (!agent) throw new HttpError(404, "AGENT_NOT_FOUND", "Agent not found");
    return agent;
  }
}
