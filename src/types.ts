export const PROJECT_STAGES = [
  "Brief",
  "In Design",
  "In Review",
  "Changes Requested",
  "Approved",
  "Delivered",
] as const;

export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const DELIVERABLE_TYPES = [
  "Packaging",
  "Social",
  "Video",
  "Print",
] as const;

export type DeliverableType = (typeof DELIVERABLE_TYPES)[number];

export const PRIORITIES = ["High", "Medium", "Low"] as const;

export type Priority = (typeof PRIORITIES)[number];

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
}

export interface AssetLink {
  id: string;
  label: string;
  url: string;
  version: string;
  addedAt: string;
}

export type ReviewActionType = "Comment" | "Approve" | "Request Changes";

export interface ReviewEntry {
  id: string;
  action: ReviewActionType;
  author: string;
  note: string;
  timestamp: string;
}

export interface Project {
  id: string;
  name: string;
  campaignBrand: string;
  deliverableType: DeliverableType;
  brief: string;
  dueDate: string; // YYYY-MM-DD
  priority: Priority;
  stage: ProjectStage;
  isSample?: boolean;
  checklist: ChecklistItem[];
  assetLinks: AssetLink[];
  reviews: ReviewEntry[];
  updatedAt: string;
}

export type WorkspaceView = "dashboard" | "projects" | "project_detail" | "ai_studio" | "settings";

export type AIOutputType = "creative_brief" | "social_caption" | "shot_list";
export type AILanguage = "English" | "Sinhala";
