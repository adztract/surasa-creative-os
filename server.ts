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
} from "./server/authGuard.js";
import {
  PHASE05_RESPONSE_SCHEMA,
  STRUCTURED_PHASE05_OUTPUT_TYPES,
  buildAiSystemInstruction,
  buildAiUserPrompt,
  validateAiRequestPayload,
} from "./server/aiContract.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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
  app.use(express.json({ limit: "96kb" }));

  const firebaseConfigPath = path.resolve(__dirname, "firebase-applet-config.json");
  const firebaseConfig = loadFirebaseAppletConfig(firebaseConfigPath);
  const { adminApp, verifyIdToken } = initAdminFirebase(firebaseConfig);

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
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

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI generation.",
        code: "GEMINI_API_KEY_MISSING",
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const isStructuredMode = STRUCTURED_PHASE05_OUTPUT_TYPES.has(data.outputType);
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: buildAiUserPrompt(data),
        config: {
          systemInstruction: buildAiSystemInstruction(data.language, data.outputType),
          ...(isStructuredMode
            ? {
                responseMimeType: "application/json",
                responseSchema: PHASE05_RESPONSE_SCHEMA,
              }
            : {}),
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({
          error:
            "Gemini returned an empty response. Try adding a little more detail to the project brief or direction.",
        });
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
        language: data.language,
        outputType: data.outputType,
        generatedBy: authResult.member.email,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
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
    app.get("/{*splat}", (_req: Request, res: Response) => {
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
