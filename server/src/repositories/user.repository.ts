import type { UserDocument } from "../models/user.model.js";
import { UserModel } from "../models/user.model.js";
import type { IUser } from "../types/domain.js";

export interface UserRepository {
  create(input: Pick<IUser, "name" | "email" | "role"> & Partial<Pick<IUser, "passwordHash" | "googleSubject">>): Promise<UserDocument>;
  findByEmail(email: string, includePasswordHash?: boolean): Promise<UserDocument | null>;
  findByGoogleSubject(subject: string): Promise<UserDocument | null>;
  linkGoogleSubject(id: string, subject: string): Promise<boolean>;
  findById(id: string): Promise<UserDocument | null>;
  updateAdminPassword(email: string, passwordHash: string): Promise<boolean>;
  countAdmins(): Promise<number>;
  listAgents(page: number, limit: number): Promise<{ agents: UserDocument[]; total: number }>;
  updateAgentStatus(id: string, isActive: boolean): Promise<UserDocument | null>;
}

export class MongooseUserRepository implements UserRepository {
  create(input: Pick<IUser, "name" | "email" | "role"> & Partial<Pick<IUser, "passwordHash" | "googleSubject">>): Promise<UserDocument> {
    return UserModel.create(input);
  }

  findByEmail(email: string, includePasswordHash = false): Promise<UserDocument | null> {
    const query = UserModel.findOne({ email: email.trim().toLowerCase() }).select("+googleSubject");
    if (includePasswordHash) query.select("+passwordHash");
    return query.exec();
  }

  findByGoogleSubject(subject: string): Promise<UserDocument | null> {
    return UserModel.findOne({ googleSubject: subject }).select("+googleSubject").exec();
  }

  async linkGoogleSubject(id: string, subject: string): Promise<boolean> {
    try {
      const result = await UserModel.updateOne(
        { _id: id, $or: [{ googleSubject: { $exists: false } }, { googleSubject: null }, { googleSubject: subject }] },
        { $set: { googleSubject: subject } },
        { runValidators: true },
      ).exec();
      if (result.modifiedCount === 1) return true;
      return (await this.findByGoogleSubject(subject))?._id.toString() === id;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) return false;
      throw error;
    }
  }

  findById(id: string): Promise<UserDocument | null> {
    return UserModel.findById(id).exec();
  }

  async updateAdminPassword(email: string, passwordHash: string): Promise<boolean> {
    const result = await UserModel.updateOne(
      { email: email.trim().toLowerCase(), role: "admin" },
      { $set: { passwordHash } },
      { runValidators: true },
    ).exec();
    return result.modifiedCount === 1;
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
