import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { UserRepository } from "../repositories/user.repository.js";
import type { UserDocument } from "../models/user.model.js";
import { HttpError } from "../utils/http-error.js";
import { hashPassword, verifyPassword } from "../utils/password.js";

const DUMMY_PASSWORD_HASH = bcrypt.hashSync(randomBytes(32).toString("hex"), 12);
const INVALID_CREDENTIALS = "Invalid email or password";

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async login(email: string, password: string): Promise<UserDocument> {
    const user = await this.users.findByEmail(email, true);
    const passwordHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const passwordIsValid = await verifyPassword(password, passwordHash);

    if (!user || user.role !== "admin" || !passwordIsValid || !user.isActive) {
      throw new HttpError(401, "INVALID_CREDENTIALS", INVALID_CREDENTIALS);
    }

    return user;
  }
}

export async function ensureInitialAdmin(
  users: UserRepository,
  initialAdmin: { name: string; email?: string; password?: string },
): Promise<boolean> {
  if (await users.countAdmins() > 0) return false;

  if (!initialAdmin.email || !initialAdmin.password) {
    throw new Error("No administrator exists. Configure INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD to bootstrap the first administrator.");
  }

  try {
    await users.create({
      name: initialAdmin.name,
      email: initialAdmin.email,
      passwordHash: await hashPassword(initialAdmin.password),
      role: "admin",
    });
    return true;
  } catch (error) {
    const duplicateKey = typeof error === "object" && error !== null && "code" in error && error.code === 11000;
    if (duplicateKey && await users.countAdmins() > 0) return false;
    throw error;
  }
}
