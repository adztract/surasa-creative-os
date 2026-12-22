import { gmailArtworkFailure, readGmailArtworkConfig, readLatestGmailArtwork, readGmailInbox, readGmailWithToken } from "./server/gmailArtwork.ts";
import { analyzeArchive, readArchiveAnalysisInput } from "./server/archiveAnalysis.ts";
import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import { getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import {
  authorizeWorkspaceRequest,
  loadFirebaseAppletConfig,
  matchesConfiguredOwnerEmail,
  type FirebaseAppletConfig,
  type VerifiedIdentity,
  type VerifyIdTokenFn,
} from "./server/authGuard.ts";
import {
  PHASE05_RESPONSE_SCHEMA,
  SOCIAL_PLAN_RESPONSE_SCHEMA,
  STRUCTURED_PHASE05_OUTPUT_TYPES,
  buildAiSystemInstruction,
  buildAiUserPrompt,
  validateAiRequestPayload,
} from "./server/aiContract.ts";

import { parseContentPlan } from "./src/social/content.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const OPENAI_STRUCTURED_FORMAT = {
  type: "json_schema",
  name: "surasa_creative_output",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["summaryMarkdown", "proposedTasks", "qaFindings"],
    properties: {
      summaryMarkdown: { type: "string" },
      proposedTasks: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "description", "priority", "dueDateOffsetDays"],
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            priority: { type: "string", enum: ["High", "Medium", "Low"] },
            dueDateOffsetDays: { type: "integer" },
          },
        },
      },
      qaFindings: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["severity", "check", "detail"],
          properties: {
            severity: { type: "string", enum: ["warning", "info", "pass"] },
            check: { type: "string" },
            detail: { type: "string" },
          },
        },
      },
    },
  },
};

class OpenAiRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function generateOpenAiText(input: {
  apiKey: string;
  instructions: string;
  prompt: string;
  format?: { type: string; name: string; strict: boolean; schema: object };
}): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${input.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL?.trim() || "gpt-6.1-terra",
      instructions: input.instructions,
      input: input.prompt,
      store: false,
      max_output_tokens: 4200,
      ...(input.format ? { text: { format: input.format } } : {}),
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new OpenAiRequestError(403, "OpenAI access was denied. Check the server key and project permissions.");
    }
    if (response.status === 429) {
      const details = await response.json().catch(() => null) as
        { error?: { code?: string; type?: string } } | null;
      const code = details?.error?.code;
      if (code === "insufficient_quota" || code === "billing_hard_limit_reached" || details?.error?.type === "insufficient_quota") {
        throw new OpenAiRequestError(429, "The OpenAI project has insufficient API quota. Check available API credits and the organization billing limit in OpenAI Platform.");
      }
      if (code === "rate_limit_exceeded" || details?.error?.type === "rate_limit_exceeded") {
        throw new OpenAiRequestError(429, "OpenAI request or token rate limit reached. Wait before retrying, or check the model limits in OpenAI Platform.");
      }
      throw new OpenAiRequestError(429, "OpenAI returned HTTP 429. Check your OpenAI project usage and rate limits before retrying.");
    }
    if (response.status === 404) {
      throw new OpenAiRequestError(502, "The configured OpenAI model is unavailable to this API project.");
    }
    throw new OpenAiRequestError(502, "OpenAI generation is unavailable. Try again or select Gemini.");
  }

  const result = await response.json() as {
    status?: string;
    output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };

  if (result.status === "incomplete") {
    throw new OpenAiRequestError(502, "OpenAI returned an incomplete draft. Try again with a shorter request.");
  }
  const parts = (result.output || []).flatMap((item) =>
    item.type === "message" && Array.isArray(item.content) ? item.content : []
  );
  if (parts.some((part) => part.type === "refusal")) {
    throw new OpenAiRequestError(422, "OpenAI could not complete this request. Review the supplied content and try again.");
  }
  return parts.filter((part) => part.type === "output_text").map((part) => part.text || "").join("\n").trim();
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("403") ||
    lower.includes("401")
  ) {
    return {
      status: 403,
      message: "Gemini API authentication failed. Verify GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      status: 429,
      message: "Gemini API quota reached. Wait briefly and retry, or check your key tier in Settings > Secrets.",
    };
  }
  if (lower.includes("not_found") || lower.includes("404")) {
    return {
      status: 502,
      message: "Configured Gemini model could not be reached. Please verify server model configuration.",
    };
  }
  return {
    status: 502,
    message: rawMessage || "Failed to generate content from Gemini.",
  };
}

function initAdminFirebase(config: FirebaseAppletConfig | null): {
  adminApp: App | null;
  verifyIdToken: VerifyIdTokenFn | null;
} {
  if (!config) return { adminApp: null, verifyIdToken: null };
  try {
    const adminApp = getApps().length
      ? getApp()
      : initializeApp({ projectId: config.projectId });
    const adminAuth = getAuth(adminApp);
    const verifyIdToken: VerifyIdTokenFn = (token: string) => adminAuth.verifyIdToken(token);
    return { adminApp, verifyIdToken };
  } catch (err) {
    console.warn("Failed to initialize Firebase Admin Auth verifier:", err);
    return { adminApp: null, verifyIdToken: null };
  }
}

async function tryBootstrapInitialOwner(params: {
  adminApp: App;
  config: FirebaseAppletConfig;
  identity: VerifiedIdentity;
}): Promise<{ ok: true } | { ok: false; reason: "already_initialized" | "iam_required" }> {
  const { adminApp, config, identity } = params;
  try {
    const db =
      config.firestoreDatabaseId && config.firestoreDatabaseId !== "(default)"
        ? getFirestore(adminApp, config.firestoreDatabaseId)
        : getFirestore(adminApp);

    const workspaceRef = db.doc("workspaces/surasa-primary");
    const memberRef = db.doc(`workspaces/surasa-primary/members/${identity.email}`);

    const result = await db.runTransaction(async (tx) => {
      const wsSnap = await tx.get(workspaceRef);
      const memberSnap = await tx.get(memberRef);

      if (memberSnap.exists) {
        return { ok: true as const };
      }

      if (wsSnap.exists) {
        // Workspace already initialized by another owner; do not auto-add.
        return { ok: false as const, reason: "already_initialized" as const };
      }

      tx.create(workspaceRef, {
        name: "Surasa Lanka Creative Studio",
        ownerCount: 1,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.create(memberRef, {
        email: identity.email,
        displayName: identity.name,
        role: "owner",
        status: "active",
        uid: identity.uid,
        addedByUid: identity.uid,
        addedByEmail: identity.email,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return { ok: true as const };
    });

    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("Server-side owner bootstrap unavailable under current IAM:", msg);
    return { ok: false, reason: "iam_required" };
  }
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  const archiveJson = express.json({ limit: "2mb" });
  const defaultJson = express.json({ limit: "96kb" });
  app.use((req, res, next) => (req.path === "/api/ai/completed-work" ? archiveJson : defaultJson)(req, res, next));

  const firebaseConfigPath = path.resolve(__dirname, "firebase-applet-config.json");
  const firebaseConfig = loadFirebaseAppletConfig(firebaseConfigPath);
  const { adminApp, verifyIdToken } = initAdminFirebase(firebaseConfig);

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
      aiProviders: {
        gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
        openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
      },
      firebaseConfigured: Boolean(firebaseConfig && verifyIdToken),
      ownerEnvConfigured: Boolean(process.env.WORKSPACE_OWNER_EMAIL?.trim()),
    });
  });

  app.post("/api/workspace/session", async (req: Request, res: Response) => {
    const authResult = await authorizeWorkspaceRequest({
      authHeader: req.headers.authorization,
      config: firebaseConfig,
      verifyIdToken,
    });

    if (authResult.ok) {
      res.json({
        authorized: true,
        member: authResult.member,
      });
      return;
    }

    if (
      authResult.code === "ACCESS_DENIED" &&
      authResult.identity &&
      firebaseConfig &&
      adminApp &&
      matchesConfiguredOwnerEmail(authResult.identity.email, process.env.WORKSPACE_OWNER_EMAIL)
    ) {
      const bootstrap = await tryBootstrapInitialOwner({
        adminApp,
        config: firebaseConfig,
        identity: authResult.identity,
      });

      if (bootstrap.ok) {
        res.json({
          authorized: true,
          bootstrapped: true,
          member: {
            email: authResult.identity.email,
            displayName: authResult.identity.name,
            role: "owner",
            status: "active",
          },
        });
        return;
      }

      if (bootstrap.reason === "iam_required") {
        res.status(403).json({
          authorized: false,
          code: "OWNER_BOOTSTRAP_REQUIRES_ACTION",
          email: authResult.identity.email,
          projectId: firebaseConfig.projectId,
          databaseId: firebaseConfig.firestoreDatabaseId,
          message:
            "WORKSPACE_OWNER_EMAIL matched your verified account, but server-side Firestore bootstrap does not have IAM access on this Firebase project.",
        });
        return;
      }
    }

    res.status(authResult.status).json({
      authorized: false,
      code: authResult.code,
      email: authResult.identity?.email,
      projectId: firebaseConfig?.projectId,
      databaseId: firebaseConfig?.firestoreDatabaseId,
      message: authResult.message,
    });
  });

  app.post("/api/completed-work/import-gmail", async (req: Request, res: Response) => {
    const authorized = await authorizeWorkspaceRequest({
      authHeader: req.headers.authorization,
      requiredRoles: ["owner"],
      config: firebaseConfig,
      verifyIdToken,
    });
    if (!authorized.ok) {
      res.status(authorized.status).json({ error: authorized.message });
      return;
    }
    res.set("Cache-Control", "private, no-store");
    const inbox = readGmailInbox(process.env);
    if (!inbox) {
      res.status(503).json({ error: "Set the artwork mailbox and approved sender in the app’s server settings." });
      return;
    }
    const gmail = readGmailArtworkConfig(process.env);
    if (req.body?.action === "connection") {
      res.json({ ...inbox, serverConnected: !!gmail, clientId: process.env.GMAIL_ARTWORK_CLIENT_ID?.trim() || "" });
      return;
    }
    const skipIds: string[] = Array.isArray(req.body?.skipIds)
      ? req.body.skipIds.filter((id: unknown) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,96}$/.test(id)).slice(0, 500) : [];
    const accessToken = typeof req.body?.accessToken === "string" ? req.body.accessToken : "";
    try {
      res.json(gmail ? await readLatestGmailArtwork(gmail, fetch, { skipIds })
        : await readGmailWithToken(inbox, accessToken, fetch, { skipIds }));
    } catch (error) {
      const failure = gmailArtworkFailure(error);
      res.status(failure.status).json({ error: failure.message });
    }
  });

  app.post("/api/ai/completed-work", async (req: Request, res: Response) => {
    const authorized = await authorizeWorkspaceRequest({
      authHeader: req.headers.authorization,
      requiredRoles: ["owner", "editor"],
      config: firebaseConfig,
      verifyIdToken,
    });
    if (!authorized.ok) {
      res.status(authorized.status).json({ error: authorized.message });
      return;
    }
    const input = readArchiveAnalysisInput(req.body);
    if (!input) {
      res.status(400).json({ error: "Provide up to four valid compressed PNG, JPEG or WebP images." });
      return;
    }
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({ error: "Gemini is not configured. You can save this work manually." });
      return;
    }
    try {
      res.json(await analyzeArchive(input, apiKey));
    } catch (error) {
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: "Image analysis is unavailable. Retry or save this work manually." });
    }
  });

  app.post("/api/ai/generate", async (req: Request, res: Response) => {
    const authResult = await authorizeWorkspaceRequest({
      authHeader: req.headers.authorization,
      requiredRoles: ["owner", "editor"],
      config: firebaseConfig,
      verifyIdToken,
    });

    if (!authResult.ok) {
      res.status(authResult.status).json({
        error: authResult.message,
        code: authResult.code,
      });
      return;
    }

    const validated = validateAiRequestPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }
    const data = validated.data;

    const provider = req.body?.provider ?? "gemini";
    if (provider !== "gemini" && provider !== "openai") {
      res.status(400).json({ error: "Select Gemini or OpenAI." });
      return;
    }
    const providerName = provider === "openai" ? "OpenAI" : "Gemini";
    const keyName = provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY";
    const apiKey = process.env[keyName]?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: `${providerName} is not configured. Add ${keyName} in AI Studio Settings > Secrets.`,
        code: `${keyName}_MISSING`,
      });
      return;
    }

    try {
      const isSocialPlan = data.outputType === "monthly_social_plan";
      const isStructuredMode = STRUCTURED_PHASE05_OUTPUT_TYPES.has(data.outputType);
      const instructions = buildAiSystemInstruction(data.language, data.outputType);
      const prompt = buildAiUserPrompt(data);
      const openAiFormat = isSocialPlan
        ? { type: "json_schema", name: "surasa_monthly_social_plan", strict: true, schema: SOCIAL_PLAN_RESPONSE_SCHEMA }
        : isStructuredMode ? OPENAI_STRUCTURED_FORMAT : undefined;
      const rawText = provider === "openai"
        ? await generateOpenAiText({ apiKey, instructions, prompt, format: openAiFormat })
        : (await new GoogleGenAI({
            apiKey,
            httpOptions: { headers: { "User-Agent": "aistudio-build" } },
          }).models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              systemInstruction: instructions,
              ...(isSocialPlan ? {
                responseMimeType: "application/json",
                responseJsonSchema: SOCIAL_PLAN_RESPONSE_SCHEMA,
              } : isStructuredMode ? {
                responseMimeType: "application/json",
                responseSchema: PHASE05_RESPONSE_SCHEMA,
              } : {}),
            },
          })).text?.trim();
      if (!rawText) {
        res.status(502).json({
          error:
            `${providerName} returned an empty draft. Try adding more detail to the project brief or direction.`,
        });
        return;
      }

      if (isSocialPlan) {
        let posts: ReturnType<typeof parseContentPlan> = [];
        try {
          const parsed = JSON.parse(rawText) as { posts?: unknown };
          posts = parseContentPlan(parsed?.posts, data.targetMonth);
        } catch {
          // An invalid structured response cannot be applied to a calendar.
        }
        if (!posts.length) {
          res.status(502).json({ error: `${providerName} did not return usable posts for the selected month.` });
          return;
        }
        res.json({ socialPosts: posts, advisory: true });
        return;
      }

      let output = rawText;
      let proposedTasks: unknown[] = [];
      let qaFindings: unknown[] = [];

      if (isStructuredMode) {
        try {
          const parsed = JSON.parse(rawText) as {
            summaryMarkdown?: unknown;
            proposedTasks?: unknown;
            qaFindings?: unknown;
          };
          if (typeof parsed.summaryMarkdown === "string" && parsed.summaryMarkdown.trim()) {
            output = parsed.summaryMarkdown.trim();
          }
          if (Array.isArray(parsed.proposedTasks)) {
            proposedTasks = parsed.proposedTasks.slice(0, 12);
          }
          if (Array.isArray(parsed.qaFindings)) {
            qaFindings = parsed.qaFindings.slice(0, 12);
          }
        } catch {
          // Fallback safely to raw Markdown string if Gemini wrapped text unexpectedly
          output = rawText;
        }
      }

      res.json({
        output,
        proposedTasks,
        qaFindings,
        advisory: true,
        provider,
        language: data.language,
        outputType: data.outputType,
        generatedBy: authResult.member.email,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      if (provider === "openai") {
        if (error instanceof OpenAiRequestError) {
          res.status(error.status).json({ error: error.message });
        } else if (error instanceof Error && error.name === "TimeoutError") {
          res.status(504).json({ error: "OpenAI generation timed out. Try again later." });
        } else {
          res.status(502).json({ error: "Unable to reach OpenAI. Try again or select Gemini." });
        }
        return;
      }
      const mapped = mapGeminiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const isProduction = process.env.NODE_ENV === "production";
  const distDir = path.resolve(__dirname, "dist");

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Surasa Creative OS server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Surasa Creative OS server:", err);
  process.exit(1);
});

