import type { Request, Response } from "express";
import { AgentService } from "../services/agent.service.js";
import { MongooseUserRepository } from "../repositories/user.repository.js";
import { HttpError } from "../utils/http-error.js";
import { toPublicUser } from "../utils/public-user.js";
import { agentListQuerySchema } from "../validators/auth.validator.js";

const agentService = new AgentService(new MongooseUserRepository());
const objectIdPattern = /^[a-f\d]{24}$/i;

export async function createAgent(request: Request, response: Response): Promise<void> {
  const agent = await agentService.create(request.body as { name: string; email: string; password: string });
  response.status(201).json({ data: { agent: toPublicUser(agent) } });
}

export async function listAgents(request: Request, response: Response): Promise<void> {
  const parsed = agentListQuerySchema.safeParse(request.query);
  if (!parsed.success) throw new HttpError(400, "INVALID_QUERY", "Agent list query parameters are invalid");
  const result = await agentService.list(parsed.data.page, parsed.data.limit);
  response.status(200).json({
    data: {
      agents: result.agents.map(toPublicUser),
      pagination: {
        page: parsed.data.page,
        limit: parsed.data.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / parsed.data.limit),
      },
    },
  });
}

export async function updateAgentStatus(request: Request, response: Response): Promise<void> {
  const paramId = request.params.id;
  const id = Array.isArray(paramId) ? paramId[0] : paramId;
  if (!id || !objectIdPattern.test(id)) {
    throw new HttpError(400, "INVALID_AGENT_ID", "Agent ID is invalid");
  }

  const { isActive } = request.body as { isActive: boolean };
  const agent = await agentService.setActiveStatus(id, isActive);
  response.status(200).json({ data: { agent: toPublicUser(agent) } });
}
