import type { UserDocument } from "../models/user.model.js";
import { UserModel } from "../models/user.model.js";
import type { IUser } from "../types/domain.js";

export interface UserRepository {
  create(input: Pick<IUser, "name" | "email" | "passwordHash" | "role">): Promise<UserDocument>;
  findByEmail(email: string, includePasswordHash?: boolean): Promise<UserDocument | null>;
  findById(id: string): Promise<UserDocument | null>;
  countAdmins(): Promise<number>;
  listAgents(page: number, limit: number): Promise<{ agents: UserDocument[]; total: number }>;
  updateAgentStatus(id: string, isActive: boolean): Promise<UserDocument | null>;
}

export class MongooseUserRepository implements UserRepository {
  create(input: Pick<IUser, "name" | "email" | "passwordHash" | "role">): Promise<UserDocument> {
    return UserModel.create(input);
  }

  findByEmail(email: string, includePasswordHash = false): Promise<UserDocument | null> {
    const query = UserModel.findOne({ email: email.trim().toLowerCase() });
    if (includePasswordHash) query.select("+passwordHash");
    return query.exec();
  }

  findById(id: string): Promise<UserDocument | null> {
    return UserModel.findById(id).exec();
  }

  countAdmins(): Promise<number> {
    return UserModel.countDocuments({ role: "admin" }).exec();
  }

  async listAgents(page: number, limit: number): Promise<{ agents: UserDocument[]; total: number }> {
    const [agents, total] = await Promise.all([
      UserModel.find({ role: "agent" }).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).exec(),
      UserModel.countDocuments({ role: "agent" }).exec(),
    ]);
    return { agents, total };
  }

  updateAgentStatus(id: string, isActive: boolean): Promise<UserDocument | null> {
    return UserModel.findOneAndUpdate(
      { _id: id, role: "agent" },
      { $set: { isActive } },
      { returnDocument: "after", runValidators: true },
    ).exec();
  }
}
