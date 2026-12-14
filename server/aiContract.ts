import { Type, type Schema } from "@google/genai";
import { CAMPAIGNS, FORMATS, PLATFORMS, isMonth } from "../src/social/content.ts";

export const ALLOWED_DELIVERABLE_TYPES = new Set([
  "Packaging",
  "Social",
  "Video",
  "Print",
]);

export const STRUCTURED_PHASE05_OUTPUT_TYPES = new Set([
  "creative_director",
  "campaign_planner",
  "brief_generator",
  "weekly_planner",
  "preflight_qa",
]);

export const ALLOWED_OUTPUT_TYPES = new Set([
  "creative_brief",
  "social_caption",
  "monthly_social_plan",
  "shot_list",
  ...STRUCTURED_PHASE05_OUTPUT_TYPES,
]);

export const ALLOWED_LANGUAGES = new Set(["English", "Sinhala"]);

export interface ValidatedAiRequest {
  projectName: string;
  campaignBrand: string;
  deliverableType: string;
  brief: string;
  outputType: string;
  language: string;
  additionalNotes: string;
  creativeContext: string;
  productionSpecSummary: string;
  openTasksSummary: string;
  colomboToday: string;
  targetMonth: string;
}

export function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export function validateAiRequestPayload(
  rawBody: unknown
): { ok: true; data: ValidatedAiRequest } | { ok: false; error: string } {
  const body = (rawBody && typeof rawBody === "object" ? rawBody : {}) as Record<
    string,
    unknown
  >;

  const projectName = cleanText(body.projectName, 160);
  const campaignBrand = cleanText(body.campaignBrand, 160);
  const deliverableType = cleanText(body.deliverableType, 40);
  const brief = cleanText(body.brief, 8000);
  const outputType = cleanText(body.outputType, 40);
  const language = cleanText(body.language, 40);
  const additionalNotes = cleanText(body.additionalNotes, 1500);
  const creativeContext = cleanText(body.creativeContext, 3000);
  const productionSpecSummary = cleanText(body.productionSpecSummary, 1500);
  const openTasksSummary = cleanText(body.openTasksSummary, 2500);
  const targetMonth = cleanText(body.targetMonth, 7);
  const rawToday = cleanText(body.colomboToday, 10);
  const colomboToday = /^\d{4}-\d{2}-\d{2}$/.test(rawToday) ? rawToday : "";

  if (!projectName) {
    return { ok: false, error: "Please select a project with a valid name." };
  }
  if (!ALLOWED_DELIVERABLE_TYPES.has(deliverableType)) {
    return {
      ok: false,
      error: "Deliverable type must be Packaging, Social, Video, or Print.",
    };
  }
  if (!ALLOWED_OUTPUT_TYPES.has(outputType)) {
    return {
      ok: false,
      error:
        "Unsupported outputType. Use creative_brief, social_caption, shot_list, creative_director, campaign_planner, brief_generator, weekly_planner, or preflight_qa.",
    };
  }
  if (outputType === "monthly_social_plan" && (!isMonth(targetMonth) || deliverableType !== "Social" || !campaignBrand || !brief)) {
    return { ok: false, error: "Provide a valid planning month, brand and monthly objectives." };
  }
  if (!ALLOWED_LANGUAGES.has(language)) {
    return { ok: false, error: "Language must be English or Sinhala." };
  }

  return {
    ok: true,
    data: {
      projectName,
      campaignBrand,
      deliverableType,
      brief,
      outputType,
      language,
      additionalNotes,
      creativeContext,
      productionSpecSummary,
      openTasksSummary,
      colomboToday,
      targetMonth,
    },
  };
}

export function buildAiSystemInstruction(language: string, outputType: string): string {
  const languageDirective =
    language === "Sinhala"
      ? "Write the output in natural, polished Sri Lankan Sinhala (Sinhala Unicode script) suitable for an in-house creative team and consumers in Sri Lanka. Keep standard production format labels clear."
      : "Write the output in concise, editorial English tailored for an in-house design and marketing production team in Sri Lanka.";

  let formatDirective = "";
  switch (outputType) {
    case "creative_brief":
      formatDirective =
        "Produce a structured Creative Brief with clear headings: Objective, Target Audience, Core Message, Visual & Tone Direction, Deliverable Specifications, and Mandatory Copy Placeholders.";
      break;
    case "monthly_social_plan":
      formatDirective =
        "Draft a realistic, varied monthly social calendar with up to 24 posts. Follow the campaign dates, platforms, formats and post count in the brief. Include a clear creative hook and rationale for each idea. Publish dates must fall in the target month. Artwork dates may fall in the prior month when necessary, and must be on or before publication. Leave adequate time for review, and plan forward from Colombo today when the month is current. Preserve the exact English enum values required by the response schema even for Sinhala output.";
      break;
    case "social_caption":
      formatDirective =
        "Produce 3 distinct social media caption options (Short Hook, Story-Led, and Launch CTA) ready for Instagram/Facebook/TikTok, with restrained, relevant hashtags.";
      break;
    case "shot_list":
      formatDirective =
        "Produce a practical production Shot List table/list with Shot #, Framing/Angle, Subject & Action, Lighting/Props, and Duration/Format.";
      break;
    case "creative_director":
      formatDirective =
        "Act as Creative Director: critique the current brief/deliverables, sharpen the brand positioning and visual craft direction, flag gaps, and propose concrete follow-up action tasks in proposedTasks.";
      break;
    case "campaign_planner":
      formatDirective =
        "Act as Campaign Planner: map channel rollout across Sri Lankan retail, digital, social, and events without assuming automated ad-account publishing, and populate proposedTasks with sequenced deliverables and milestones (dueDateOffsetDays from Colombo today).";
      break;
    case "brief_generator":
      formatDirective =
        "Act as Brief Generator: synthesize project metadata, linked deliverables, and print specs into a production-ready brief in summaryMarkdown plus key setup tasks in proposedTasks.";
      break;
    case "weekly_planner":
      formatDirective =
        "Act as Weekly Studio Planner using the provided Asia/Colombo date and active tasks: prioritize bottlenecks, balance daily work across the week, and propose missing milestone tasks in proposedTasks.";
      break;
    case "preflight_qa":
      formatDirective =
        "Act as Advisory Design & Print Preflight QA Reviewer: review the brief, specs, bleed/CMYK/substrate notes, and food-label compliance placeholders. Populate qaFindings with severity ('warning' | 'info' | 'pass'), check, and detail, plus a concise summaryMarkdown. Clearly treat findings as advisory pending human QA.";
      break;
    default:
      formatDirective = "Produce concise, production-ready Markdown.";
  }

  return [
    "You are a senior creative producer working inside Surasa Lanka (Pvt) Ltd's in-house design and marketing studio.",
    languageDirective,
    formatDirective,
    "CRITICAL COMPLIANCE RULE: Never invent, guess, or fabricate factual product ingredients, nutritional values, allergen statements, certifications, batch numbers, or legal/regulatory claims. Whenever packaging or campaign copy touches those areas, insert explicit bracketed placeholders such as [Approved Ingredient List], [Verified Nutrition Panel], or [Regulatory Copy Pending QA].",
    "Keep output clean, grounded in the provided workspace context, and free of introductory pleasantries.",
  ].join(" ");
}

export function buildAiUserPrompt(data: ValidatedAiRequest): string {
  if (data.outputType === "monthly_social_plan") {
    return [
      `Target month: ${data.targetMonth}`,
      `Colombo today: ${data.colomboToday}`,
      `Brand: ${data.campaignBrand}`,
      `Monthly objectives and audience:\n${data.brief}`,
      `Campaigns, channels and key dates:\n${data.creativeContext}`,
    ].join("\n\n");
  }
  return [
    `Project Name: ${data.projectName}`,
    `Campaign / Brand: ${data.campaignBrand || "Surasa Lanka House Brand"}`,
    `Deliverable Type: ${data.deliverableType}`,
    data.colomboToday ? `Current Asia/Colombo Date: ${data.colomboToday}` : "",
    `Existing Project Brief:\n${data.brief || "No existing brief provided yet."}`,
    data.creativeContext ? `Linked Creative Deliverables:\n${data.creativeContext}` : "",
    data.productionSpecSummary ? `Packaging & Print Production Spec:\n${data.productionSpecSummary}` : "",
    data.openTasksSummary ? `Active Workspace Tasks for Project:\n${data.openTasksSummary}` : "",
    data.additionalNotes ? `Additional Creative Direction:\n${data.additionalNotes}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const PHASE05_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summaryMarkdown: {
      type: Type.STRING,
      description: "Clean Markdown draft or advisory analysis ready for team review.",
    },
    proposedTasks: {
      type: Type.ARRAY,
      description: "Optional proposed operational tasks for user review before creation.",
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ["High", "Medium", "Low"] },
          category: {
            type: Type.STRING,
            enum: [
              "Graphic Design",
              "Advertising & Promotions",
              "Social & Paid Media",
              "Video",
              "Events",
            ],
          },
          dueDateOffsetDays: { type: Type.INTEGER },
        },
        required: ["title", "description", "priority"],
      },
    },
    qaFindings: {
      type: Type.ARRAY,
      description: "Advisory QA checks and potential preflight/compliance risks.",
      items: {
        type: Type.OBJECT,
        properties: {
          severity: { type: Type.STRING, enum: ["warning", "info", "pass"] },
          check: { type: Type.STRING },
          detail: { type: Type.STRING },
        },
        required: ["severity", "check", "detail"],
      },
    },
  },
  required: ["summaryMarkdown"],
};


export const SOCIAL_PLAN_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["posts"],
  properties: {
    posts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "campaign", "format", "platform", "artworkDue", "publishDate", "direction", "rationale"],
        properties: {
          title: { type: "string", description: "Concise title, up to 160 characters" },
          campaign: { type: "string", enum: [...CAMPAIGNS] },
          format: { type: "string", enum: [...FORMATS] },
          platform: { type: "string", enum: [...PLATFORMS] },
          artworkDue: { type: "string", description: "Artwork deadline as YYYY-MM-DD" },
          publishDate: { type: "string", description: "Publication date as YYYY-MM-DD within the target month" },
          direction: { type: "string", description: "Short creative concept and hook" },
          rationale: { type: "string", description: "Why the idea supports the campaign, up to 800 characters" },
        },
      },
    },
  },
};
