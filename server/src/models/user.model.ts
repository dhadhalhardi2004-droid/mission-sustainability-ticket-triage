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
      // Password login is reserved for admins. Existing agent hashes remain valid
      // and hidden, but newly provisioned agents no longer need an unused secret.
      required: function(this: IUser) { return this.role === "admin"; },
      select: false,
      match: /^\$2[aby]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/,
    },
    googleSubject: { type: String, trim: true, maxlength: 255, select: false },
    role: { type: String, enum: USER_ROLES, required: true },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, strict: "throw", versionKey: false },
);

userSchema.index({ email: 1 }, { unique: true, name: "user_email_unique" });
userSchema.index({ googleSubject: 1 }, { unique: true, sparse: true, name: "user_google_subject_unique" });

export const UserModel = model("User", userSchema);
export type UserDocument = HydratedDocument<IUser>;
