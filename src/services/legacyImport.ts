import {
  DELIVERABLE_TYPES,
  PRIORITIES,
  PROJECT_STAGES,
  type AssetLink,
  type ChecklistItem,
  type DeliverableType,
  type Priority,
  type Project,
  type ProjectStage,
  type ReviewActionType,
  type ReviewEntry,
} from "../types";
import { normalizeSafeHttpUrl } from "../utils/url";

const LEGACY_STORAGE_KEY = "surasa_creative_os_projects_v1";

const VALID_STAGES = new Set<string>(PROJECT_STAGES);
const VALID_TYPES = new Set<string>(DELIVERABLE_TYPES);
const VALID_PRIORITIES = new Set<string>(PRIORITIES);
const VALID_REVIEW_ACTIONS = new Set<ReviewActionType>(["Comment", "Approve", "Request Changes"]);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface ValidatedImportResult {
  projects: Project[];
  errors: string[];
}

export type CollisionAction = "skip" | "overwrite";

export interface ImportPreviewItem {
  project: Project;
  status: "new" | "id_collision" | "title_collision";
  existingProject?: Project;
  action: CollisionAction;
}

export function sanitizeFirestoreId(raw: unknown, fallbackPrefix: string, index: number): string {
  if (typeof raw === "string") {
    const cleaned = raw
      .trim()
      .replace(/[^a-zA-Z0-9_\-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 120);
    if (cleaned.length >= 1) {
      return cleaned;
    }
  }
  return `${fallbackPrefix}-${index + 1}`;
}

export function readLegacyBrowserBackupRaw(): string | null {
  try {
    return window.localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function validateLegacyImportJson(rawJson: string): ValidatedImportResult {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      projects: [],
      errors: ["Invalid JSON file. Upload an array export produced by Surasa Creative OS."],
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      projects: [],
      errors: ["Backup JSON must be a top-level array of project objects."],
    };
  }

  if (parsed.length === 0) {
    return {
      projects: [],
      errors: ["Backup JSON contains 0 project records."],
    };
  }

  if (parsed.length > 100) {
    return {
      projects: [],
      errors: ["Import batch is limited to 100 projects at a time."],
    };
  }

  const projects: Project[] = [];
  const seenIds = new Set<string>();

  parsed.forEach((entry, idx) => {
    const label = `Record #${idx + 1}`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`${label}: expected a project object.`);
      return;
    }

    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 160) : "";
    const campaignBrand =
      typeof obj.campaignBrand === "string" ? obj.campaignBrand.trim().slice(0, 160) : "";
    const deliverableType =
      typeof obj.deliverableType === "string" && VALID_TYPES.has(obj.deliverableType)
        ? (obj.deliverableType as DeliverableType)
        : null;
    const stage =
      typeof obj.stage === "string" && VALID_STAGES.has(obj.stage)
        ? (obj.stage as ProjectStage)
        : null;
    const priority =
      typeof obj.priority === "string" && VALID_PRIORITIES.has(obj.priority)
        ? (obj.priority as Priority)
        : null;
    const dueDate =
      typeof obj.dueDate === "string" && DATE_PATTERN.test(obj.dueDate.trim())
        ? obj.dueDate.trim()
        : "";
    const brief = typeof obj.brief === "string" ? obj.brief.trim().slice(0, 20000) : "";

    if (!name) {
      errors.push(`${label}: missing valid project name.`);
      return;
    }
    if (!campaignBrand) {
      errors.push(`${label} (${name}): missing valid campaign/brand.`);
      return;
    }
    if (!deliverableType) {
      errors.push(`${label} (${name}): invalid deliverableType.`);
      return;
    }
    if (!stage) {
      errors.push(`${label} (${name}): invalid stage.`);
      return;
    }
    if (!priority) {
      errors.push(`${label} (${name}): invalid priority.`);
      return;
    }
    if (!dueDate) {
      errors.push(`${label} (${name}): dueDate must be YYYY-MM-DD.`);
      return;
    }

    let id = sanitizeFirestoreId(obj.id, "legacy-proj", idx);
    if (seenIds.has(id)) {
      errors.push(`${label} (${name}): duplicate project ID "${id}" inside the import file.`);
      return;
    }
    seenIds.add(id);

    const checklist: ChecklistItem[] = [];
    if (Array.isArray(obj.checklist)) {
      obj.checklist.slice(0, 100).forEach((rawItem, cIdx) => {
        if (!rawItem || typeof rawItem !== "object") return;
        const itemObj = rawItem as Record<string, unknown>;
        const itemLabel =
          typeof itemObj.label === "string" ? itemObj.label.trim().slice(0, 300) : "";
        if (!itemLabel) {
          errors.push(`${label} (${name}): checklist item #${cIdx + 1} has empty label.`);
          return;
        }
        checklist.push({
          id: sanitizeFirestoreId(itemObj.id, `chk-${id}`, cIdx),
          label: itemLabel,
          completed: Boolean(itemObj.completed),
          order: cIdx,
        });
      });
    }

    const assetLinks: AssetLink[] = [];
    if (Array.isArray(obj.assetLinks)) {
      obj.assetLinks.slice(0, 50).forEach((rawAsset, aIdx) => {
        if (!rawAsset || typeof rawAsset !== "object") return;
        const assetObj = rawAsset as Record<string, unknown>;
        const assetLabel =
          typeof assetObj.label === "string" ? assetObj.label.trim().slice(0, 160) : "";
        const rawUrl = typeof assetObj.url === "string" ? assetObj.url : "";
        const safeUrl = normalizeSafeHttpUrl(rawUrl);
        if (!assetLabel || !safeUrl || safeUrl.length > 1000) {
          errors.push(
            `${label} (${name}): asset link #${aIdx + 1} rejected (must have label and safe http(s) URL).`
          );
          return;
        }
        const version =
          typeof assetObj.version === "string" && assetObj.version.trim()
            ? assetObj.version.trim().slice(0, 40)
            : "v1.0";
        assetLinks.push({
          id: sanitizeFirestoreId(assetObj.id, `asset-${id}`, aIdx),
          label: assetLabel,
          url: safeUrl,
          version,
          addedAt:
            typeof assetObj.addedAt === "string" ? assetObj.addedAt : new Date().toISOString(),
        });
      });
    }

    const reviews: ReviewEntry[] = [];
    if (Array.isArray(obj.reviews)) {
      obj.reviews.slice(0, 100).forEach((rawRev, rIdx) => {
        if (!rawRev || typeof rawRev !== "object") return;
        const revObj = rawRev as Record<string, unknown>;
        const action =
          typeof revObj.action === "string" &&
          VALID_REVIEW_ACTIONS.has(revObj.action as ReviewActionType)
            ? (revObj.action as ReviewActionType)
            : "Comment";
        const author =
          typeof revObj.author === "string" && revObj.author.trim()
            ? revObj.author.trim().slice(0, 120)
            : "Legacy Reviewer";
        const note = typeof revObj.note === "string" ? revObj.note.trim().slice(0, 4000) : "";
        const timestamp =
          typeof revObj.timestamp === "string" ? revObj.timestamp : new Date().toISOString();
        reviews.push({
          id: sanitizeFirestoreId(revObj.id, `rev-${id}`, rIdx),
          action,
          author,
          note,
          timestamp,
        });
      });
    }

    projects.push({
      id,
      name,
      campaignBrand,
      deliverableType,
      brief,
      dueDate,
      priority,
      stage,
      isSample: Boolean(obj.isSample),
      version: 1,
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
      checklist,
      assetLinks,
      reviews,
    });
  });

  return { projects, errors };
}

export function buildImportPreview(
  validatedProjects: Project[],
  existingProjects: Project[]
): ImportPreviewItem[] {
  const byId = new Map<string, Project>();
  const byTitleKey = new Map<string, Project>();
  for (const existing of existingProjects) {
    byId.set(existing.id, existing);
    byTitleKey.set(
      `${existing.name.trim().toLowerCase()}::${existing.campaignBrand.trim().toLowerCase()}`,
      existing
    );
  }

  return validatedProjects.map((project) => {
    const idMatch = byId.get(project.id);
    if (idMatch) {
      return {
        project,
        status: "id_collision",
        existingProject: idMatch,
        action: "skip",
      };
    }

    const titleKey = `${project.name.trim().toLowerCase()}::${project.campaignBrand
      .trim()
      .toLowerCase()}`;
    const titleMatch = byTitleKey.get(titleKey);
    if (titleMatch) {
      return {
        project,
        status: "title_collision",
        existingProject: titleMatch,
        action: "skip",
      };
    }

    return {
      project,
      status: "new",
      action: "overwrite", // create new record
    };
  });
}
