import { Buffer } from "node:buffer";
import { z } from "zod";

const emailSchema = z.string().trim().email().transform((email) => email.toLowerCase());
const passwordSchema = z.string().min(1).max(72)
  .refine((password) => Buffer.byteLength(password, "utf8") <= 72, "Password must be at most 72 bytes");

export const agentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const loginBodySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
}).strict();

export const emailOtpRequestSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(1).max(120),
}).strict();

export const emailOtpVerifySchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/),
}).strict();

export const googleAuthBodySchema = z.object({
  credential: z.string().min(20).max(8192),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
}).strict();

export const createAgentBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: emailSchema,
}).strict();

export const agentStatusBodySchema = z.object({ isActive: z.boolean() }).strict();
