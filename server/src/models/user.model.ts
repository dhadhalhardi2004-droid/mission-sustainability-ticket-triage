import { model, Schema, type HydratedDocument } from "mongoose";
import { USER_ROLES } from "../constants/user.js";
import type { IUser } from "../types/domain.js";

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
      match: /^\$2[aby]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/,
    },
    role: { type: String, enum: USER_ROLES, required: true },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, strict: "throw", versionKey: false },
);

userSchema.index({ email: 1 }, { unique: true, name: "user_email_unique" });

export const UserModel = model<IUser>("User", userSchema);
export type UserDocument = HydratedDocument<IUser>;
