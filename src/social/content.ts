import { addDaysToDateStr, getColomboWeekDates, isValidDateOnly } from "../utils/colomboTime.ts";

export const CAMPAIGNS = ["Awareness", "Product Launch", "Paid Ads", "Always-on", "Other"] as const;
export const FORMATS = ["Static post", "Carousel", "Reel", "Story", "Video"] as const;
export const PLATFORMS = ["Facebook", "Instagram", "Facebook + Instagram", "TikTok", "YouTube", "LinkedIn", "Other"] as const;
export const POST_STATUSES = ["Planned", "In design", "Ready to publish", "Published"] as const;

export interface ContentIdea {
  title: string;
  campaign: (typeof CAMPAIGNS)[number];
  format: (typeof FORMATS)[number];
  platform: (typeof PLATFORMS)[number];
  artworkDue: string;
  publishDate: string;
  direction: string;
  rationale: string;
}

export interface SocialPostInput extends ContentIdea {
  brand: string;
  status: (typeof POST_STATUSES)[number];
  deliverableId: string;
}

export interface SocialPost extends SocialPostInput {
  id: string;
  version: number;
}

export interface MonthlyBriefInput {
  brand: string;
  objectives: string;
  campaigns: string;
  language: "English" | "Sinhala";
}

export interface MonthlyBrief extends MonthlyBriefInput {
  version: number;
}

function oneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return options.some((option) => option === value);
}

function validText(value: unknown, max: number, required = false): value is string {
  return typeof value === "string" && value.length <= max && (!required || !!value.trim());
}

export function isMonth(value: string) {
  return isValidDateOnly(value + "-01");
}

export function isContentIdea(value: unknown): value is ContentIdea {
  if (!value || typeof value !== "object") return false;
  const idea = value as Record<string, unknown>;
  return validText(idea.title, 160, true)
    && oneOf(CAMPAIGNS, idea.campaign) && oneOf(FORMATS, idea.format) && oneOf(PLATFORMS, idea.platform)
    && typeof idea.artworkDue === "string" && isValidDateOnly(idea.artworkDue)
    && typeof idea.publishDate === "string" && isValidDateOnly(idea.publishDate)
    && idea.artworkDue <= idea.publishDate
    && validText(idea.direction, 3000) && validText(idea.rationale, 800);
}

export function isSocialPost(post: SocialPostInput): boolean {
  return isContentIdea(post) && validText(post.brand, 160, true)
    && oneOf(POST_STATUSES, post.status) && /^(?:[A-Za-z0-9_-]{1,128})?$/.test(post.deliverableId);
}

export function isMonthlyBrief(value: MonthlyBriefInput): boolean {
  return validText(value.brand, 160, true) && validText(value.objectives, 3000, true)
    && validText(value.campaigns, 3000) && oneOf(["English", "Sinhala"], value.language);
}

export function parseContentPlan(value: unknown, month: string): ContentIdea[] {
  if (!Array.isArray(value) || !isMonth(month)) return [];
  const unique = new Set<string>();
  return value.filter((idea): idea is ContentIdea => {
    if (!isContentIdea(idea) || !idea.publishDate.startsWith(month + "-")) return false;
    const key = [idea.title.trim().toLowerCase(), idea.platform, idea.publishDate].join("|");
    if (unique.has(key)) return false;
    unique.add(key);
    return true;
  }).slice(0, 24);
}

export function shiftMonth(month: string, offset: number): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function monthTitle(month: string) {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(month + "-01T00:00:00Z"));
}

export function calendarDates(month: string): string[] {
  const start = getColomboWeekDates(month + "-01")[0];
  const end = shiftMonth(month, 1) + "-01";
  const dates: string[] = [];
  for (let date = start; date < end || dates.length % 7 !== 0; date = addDaysToDateStr(date, 1)) {
    dates.push(date);
  }
  return dates;
}

export function productionTaskId(postId: string, step: string) {
  return `social_${postId}_${step}`;
}
