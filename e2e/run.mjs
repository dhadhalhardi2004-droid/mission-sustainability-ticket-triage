import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { MongoClient } from "mongodb";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const processes = [];
const otpByEmail = new Map();
let mailServer;
let mailControlServer;
let mongo;
let runtimeRoot;
let clientDistPath;
let shuttingDown = false;

function listen(server, host = "127.0.0.1") {
  return new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, host, () => {
      server.removeListener("error", reject);
      resolveListen(server.address().port);
    });
  });
}

async function freePort() {
  const server = createServer();
  const port = await listen(server);
  await new Promise((resolveClose) => server.close(resolveClose));
  return port;
}

function startProcess(command, args, options) {
  const child = spawn(command, args, { stdio: "ignore", ...options });
  processes.push(child);
  child.on("error", () => {});
  return child;
}

async function waitFor(check, child, label) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`${label} exited before becoming ready.`);
    try {
      if (await check()) return;
    } catch {}
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(`${label} did not become ready in time.`);
}

function smtpSink() {
  return createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 e2e.local ESMTP\r\n");
    let lineBuffer = "";
    let message = "";
    let inData = false;
    socket.on("data", (chunk) => {
      lineBuffer += chunk;
      while (lineBuffer.includes("\r\n")) {
        const end = lineBuffer.indexOf("\r\n");
        const line = lineBuffer.slice(0, end);
        lineBuffer = lineBuffer.slice(end + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            const recipient = message.match(/^To:\s*([^\r\n]+)/im)?.[1]?.trim().toLowerCase();
            const code = message.match(/sign-in code is (\d{6})/i)?.[1];
            if (recipient && code) otpByEmail.set(recipient, code);
            message = "";
            socket.write("250 Message accepted for test delivery\r\n");
          } else {
            message += `${line}\r\n`;
          }
          continue;
        }
        const command = line.toUpperCase();
        if (command.startsWith("EHLO") || command.startsWith("HELO")) {
          socket.write("250-e2e.local\r\n250-PIPELINING\r\n250-SIZE 10485760\r\n250 8BITMIME\r\n");
        } else if (command.startsWith("MAIL FROM:") || command.startsWith("RCPT TO:")) {
          socket.write("250 OK\r\n");
        } else if (command === "DATA") {
          inData = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (command === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        } else if (command === "RSET" || command === "NOOP") {
          socket.write("250 OK\r\n");
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });
}

async function seedQueueTickets(uri) {
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const tickets = client.db().collection("tickets");
    const now = new Date();
    const classification = { category: "product_question", priority: "medium", sentiment: "neutral", summary: "Customer asks about sustainable product materials." };
    const entries = Array.from({ length: 12 }, (_, index) => ({
      ticketId: index === 0 ? "MS-E2E-PRIMARY-QUEUE" : `MS-E2E-QUEUE-${String(index).padStart(2, "0")}`,
      customerName: `Queue Customer ${index}`,
      customerEmail: `queue-customer-${index}@e2e.invalid`,
      subject: index === 0 ? "Primary queue ticket" : `Synthetic pagination ticket ${index}`,
      message: "Synthetic ticket used only by the isolated browser test database.",
      originalAiPrediction: classification,
      currentClassification: classification,
      triageProvider: "gemini",
      triageStatus: "completed",
      triageDuration: 10,
      triageModel: "e2e-synthetic-model",
      triageFailureCategory: null,
      triageRecoveryAttempts: 1,
      triageFailureHistory: [],
      triageRetryAt: null,
      triageLeaseToken: null,
      triageLeaseUntil: null,
      triagedAt: now,
      triageHistory: [{ classification, provider: "gemini", status: "completed", durationMs: 10, aiAttempts: 1, successfulAiAttempts: 1, failedAiAttempts: 0, aiDurationMs: 8, model: "e2e-synthetic-model", failureCategory: null, triagedAt: now }],
      status: "triaged",
      assignedAgent: null,
      customerUser: null,
      createdAt: new Date(now.getTime() - index),
      updatedAt: now,
    }));
    entries.push({
      ticketId: "MS-E2E-FAILED-TRIAGE",
      customerName: "Recovery Customer",
      customerEmail: "recovery-customer@e2e.invalid",
      subject: "Failed initial triage recovery ticket",
      message: "This synthetic ticket is waiting for an authorized retry.",
      originalAiPrediction: null,
      currentClassification: null,
      triageProvider: "none",
      triageStatus: "failed",
      triageDuration: null,
      triageModel: null,
      triageFailureCategory: "provider_error",
      triageRecoveryAttempts: 1,
      triageFailureHistory: [],
      triageRetryAt: null,
      triageLeaseToken: null,
      triageLeaseUntil: null,
      triagedAt: null,
      triageHistory: [],
      status: "triaged",
      assignedAgent: null,
      customerUser: null,
      createdAt: new Date(now.getTime() - 100),
      updatedAt: now,
    });
    await tickets.insertMany(entries);
  } finally {
    await client.close();
  }
}

async function stop() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of processes.reverse()) {
    if (child.exitCode === null) child.kill("SIGTERM");
  }
  await Promise.all(processes.map((child) => new Promise((resolveExit) => {
    if (child.exitCode !== null) return resolveExit();
    const timer = setTimeout(() => { child.kill("SIGKILL"); resolveExit(); }, 5000);
    child.once("exit", () => { clearTimeout(timer); resolveExit(); });
  })));
  await new Promise((resolveClose) => mailControlServer?.close(resolveClose));
  await new Promise((resolveClose) => mailServer?.close(resolveClose));
  await mongo?.stop();
  if (clientDistPath) await rm(clientDistPath, { recursive: true, force: true });
  if (runtimeRoot) await rm(runtimeRoot, { recursive: true, force: true });
}

process.once("SIGINT", () => { void stop().finally(() => process.exit(130)); });
process.once("SIGTERM", () => { void stop().finally(() => process.exit(143)); });

try {
  const adminPassword = randomBytes(24).toString("base64url");
  runtimeRoot = await mkdtemp(join(tmpdir(), "mission-sustainability-e2e-"));
  const serverCwd = join(runtimeRoot, "server-run");
  await mkdir(serverCwd);

  mailServer = smtpSink();
  const smtpPort = await listen(mailServer);
  mailControlServer = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname !== "/otp") {
      response.writeHead(404).end();
      return;
    }
    const email = url.searchParams.get("email")?.trim().toLowerCase() ?? "";
    const code = otpByEmail.get(email);
    if (!code) {
      response.writeHead(404).end();
      return;
    }
    otpByEmail.delete(email);
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ code }));
  });
  const smtpControlPort = await listen(mailControlServer);

  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  const mongoUri = mongo.getUri("mission_sustainability_e2e");
  const serverPort = await freePort();
  const clientPort = await freePort();
  const clientDistDir = `.next-e2e-${clientPort}`;
  clientDistPath = join(root, "client", clientDistDir);
  const apiOrigin = `http://127.0.0.1:${serverPort}`;
  const webOrigin = `http://127.0.0.1:${clientPort}`;

  const minimalEnv = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: process.env.HOME ?? tmpdir(),
    TMPDIR: process.env.TMPDIR ?? tmpdir(),
    CI: "1",
  };
  const server = startProcess(resolve(root, "node_modules/.bin/tsx"), [resolve(root, "server/src/server.ts")], {
    cwd: serverCwd,
    env: {
      ...minimalEnv,
      NODE_ENV: "test",
      PORT: String(serverPort),
      CLIENT_ORIGIN: webOrigin,
      MONGODB_URI: mongoUri,
      MONGODB_SERVER_SELECTION_TIMEOUT_MS: "5000",
      JWT_SECRET: randomBytes(48).toString("base64url"),
      INITIAL_ADMIN_NAME: "E2E Administrator",
      INITIAL_ADMIN_EMAIL: "admin@e2e.invalid",
      INITIAL_ADMIN_PASSWORD: adminPassword,
      AI_PROVIDER: "gemini",
      AI_API_KEY: "",
      AI_TIMEOUT_MS: "1000",
      AI_MAX_ATTEMPTS: "1",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(smtpPort),
      SMTP_SECURE: "false",
      SMTP_FROM: "support@e2e.invalid",
      OTP_TTL_SECONDS: "300",
      OTP_RESEND_COOLDOWN_SECONDS: "30",
    },
  });
  await waitFor(async () => (await fetch(`${apiOrigin}/api/health/ready`)).ok, server, "Test API");

  const client = startProcess(process.execPath, [
    resolve(root, "node_modules/next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", String(clientPort),
  ], {
    cwd: resolve(root, "client"),
    env: {
      ...minimalEnv,
      NODE_ENV: "development",
      NEXT_PUBLIC_API_URL: `${apiOrigin}/api`,
      NEXT_PUBLIC_GOOGLE_CLIENT_ID: "",
      NEXT_TELEMETRY_DISABLED: "1",
      E2E_NEXT_DIST_DIR: clientDistDir,
    },
  });
  await waitFor(async () => (await fetch(webOrigin)).ok, client, "Test web client");
  await seedQueueTickets(mongoUri);

  const playwright = startProcess(resolve(root, "node_modules/.bin/playwright"), ["test", "--config=playwright.config.ts"], {
    cwd: root,
    env: {
      ...minimalEnv,
      E2E_BASE_URL: webOrigin,
      E2E_API_URL: `${apiOrigin}/api`,
      E2E_SMTP_CONTROL_URL: `http://127.0.0.1:${smtpControlPort}`,
      E2E_ADMIN_PASSWORD: adminPassword,
      E2E_CHROME_EXECUTABLE: chromePath,
      E2E_ADMIN_EMAIL: "admin@e2e.invalid",
    },
    stdio: "inherit",
  });
  const exitCode = await new Promise((resolveExit) => playwright.once("exit", (code) => resolveExit(code ?? 1)));
  process.exitCode = exitCode;
} catch (error) {
  process.exitCode = 1;
  const message = error instanceof Error ? error.message : "Unexpected E2E harness failure.";
  console.error(`E2E harness failed: ${message}`);
} finally {
  await stop();
}
