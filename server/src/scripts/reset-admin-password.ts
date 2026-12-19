import { stdin, stdout } from "node:process";
import { env } from "../config/env.js";
import { closeDatabaseConnection, connectToDatabase } from "../config/database.js";
import { MongooseUserRepository } from "../repositories/user.repository.js";
import { hashPassword } from "../utils/password.js";
import { safeMongoConnectionError } from "../config/database.js";

const safeCommandErrors = new Set([
  "Run this command from an interactive terminal so password input stays hidden.",
  "Password reset cancelled.",
  "Set INITIAL_ADMIN_EMAIL in the root .env to identify the existing Admin account.",
  "Password must be at least 12 characters and no more than 72 UTF-8 bytes.",
  "The passwords did not match; no changes were made.",
  "No existing Admin account matched INITIAL_ADMIN_EMAIL; no account was created or changed.",
]);

function readHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    return Promise.reject(new Error("Run this command from an interactive terminal so password input stays hidden."));
  }

  return new Promise((resolve, reject) => {
    let value = "";
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();

    const finish = (error?: Error) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk: Buffer | string) => {
      for (const character of chunk.toString()) {
        if (character === "\u0003" || character === "\u0004") {
          finish(new Error("Password reset cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        if (character >= " ") value += character;
      }
    };

    stdin.on("data", onData);
  });
}

async function main(): Promise<void> {
  const adminEmail = env.INITIAL_ADMIN_EMAIL;
  if (!adminEmail) {
    throw new Error("Set INITIAL_ADMIN_EMAIL in the root .env to identify the existing Admin account.");
  }

  const password = await readHidden("New Admin password (minimum 12 characters): ");
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Password must be at least 12 characters and no more than 72 UTF-8 bytes.");
  }
  const confirmation = await readHidden("Confirm new Admin password: ");
  if (password !== confirmation) throw new Error("The passwords did not match; no changes were made.");

  await connectToDatabase();
  const passwordHash = await hashPassword(password);
  const updated = await new MongooseUserRepository().updateAdminPassword(adminEmail, passwordHash);
  if (!updated) {
    throw new Error("No existing Admin account matched INITIAL_ADMIN_EMAIL; no account was created or changed.");
  }
  console.info("Password updated for the existing Admin account. The account email and role were unchanged.");
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "";
    if (safeCommandErrors.has(message)) console.error(message);
    else console.error("Admin password reset failed", safeMongoConnectionError(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    try { await closeDatabaseConnection(); }
    catch (error) { console.error("Database shutdown failed", safeMongoConnectionError(error)); process.exitCode = 1; }
  });
