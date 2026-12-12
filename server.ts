import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_DELIVERABLE_TYPES = new Set(["Packaging", "Social", "Video", "Print"]);
const ALLOWED_OUTPUT_TYPES = new Set(["creative_brief", "social_caption", "shot_list"]);
const ALLOWED_LANGUAGES = new Set(["English", "Sinhala"]);

interface GenerateRequestBody {
  projectName?: unknown;
  campaignBrand?: unknown;
  deliverableType?: unknown;
  brief?: unknown;
  outputType?: unknown;
  language?: unknown;
  additionalNotes?: unknown;
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function buildSystemInstruction(language: string, outputType: string): string {
  const languageDirective =
    language === "Sinhala"
      ? "Write the output in natural, polished Sri Lankan Sinhala (Sinhala Unicode script) suitable for an in-house creative team and consumers in Sri Lanka. Keep standard production format labels clear."
      : "Write the output in concise, editorial English tailored for an in-house design and marketing production team in Sri Lanka.";

  const formatDirective =
    outputType === "creative_brief"
      ? "Produce a structured Creative Brief with clear headings: Objective, Target Audience, Core Message, Visual & Tone Direction, Deliverable Specifications, and Mandatory Copy Placeholders."
      : outputType === "social_caption"
        ? "Produce 3 distinct social media caption options (Short Hook, Story-Led, and Launch CTA) ready for Instagram/Facebook/TikTok, with restrained, relevant hashtags."
        : "Produce a practical production Shot List table/list with Shot #, Framing/Angle, Subject & Action, Lighting/Props, and Duration/Format.";

  return [
    "You are a senior creative producer working inside Surasa Lanka (Pvt) Ltd's in-house design and marketing studio.",
    languageDirective,
    formatDirective,
    "CRITICAL COMPLIANCE RULE: Never invent, guess, or fabricate factual product ingredients, nutritional values, allergen statements, certifications, batch numbers, or legal/regulatory claims. Whenever packaging or campaign copy touches those areas, insert explicit bracketed placeholders such as [Approved Ingredient List], [Verified Nutrition Panel], or [Regulatory Copy Pending QA].",
    "Keep formatting clean Markdown without filler commentary or introductory pleasantries.",
  ].join(" ");
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const lower = rawMessage.toLowerCase();

  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403") || lower.includes("401")) {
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

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    });
  });

  app.post("/api/ai/generate", async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as GenerateRequestBody;

    const projectName = cleanText(body.projectName, 160);
    const campaignBrand = cleanText(body.campaignBrand, 160);
    const deliverableType = cleanText(body.deliverableType, 40);
    const brief = cleanText(body.brief, 4000);
    const outputType = cleanText(body.outputType, 40);
    const language = cleanText(body.language, 40);
    const additionalNotes = cleanText(body.additionalNotes, 1000);

    if (!projectName) {
      res.status(400).json({ error: "Please select a project with a valid name." });
      return;
    }
    if (!ALLOWED_DELIVERABLE_TYPES.has(deliverableType)) {
      res.status(400).json({ error: "Deliverable type must be Packaging, Social, Video, or Print." });
      return;
    }
    if (!ALLOWED_OUTPUT_TYPES.has(outputType)) {
      res.status(400).json({ error: "Output type must be creative_brief, social_caption, or shot_list." });
      return;
    }
    if (!ALLOWED_LANGUAGES.has(language)) {
      res.status(400).json({ error: "Language must be English or Sinhala." });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error: "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI generation.",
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

      const userPrompt = [
        `Project Name: ${projectName}`,
        `Campaign / Brand: ${campaignBrand || "Surasa Lanka House Brand"}`,
        `Deliverable Type: ${deliverableType}`,
        `Existing Project Brief:\n${brief || "No existing brief provided yet."}`,
        additionalNotes ? `Additional Creative Direction:\n${additionalNotes}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: userPrompt,
        config: {
          systemInstruction: buildSystemInstruction(language, outputType),
        },
      });

      const output = response.text?.trim();
      if (!output) {
        res.status(502).json({
          error: "Gemini returned an empty response. Try adding a little more detail to the project brief or direction.",
        });
        return;
      }

      res.json({
        output,
        language,
        outputType,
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
