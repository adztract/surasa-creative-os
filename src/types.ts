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

export const WORKSPACE_IDS = ["surasa-primary", "surasa-demo"] as const;
export type WorkspaceId = (typeof WORKSPACE_IDS)[number];

export const MEMBER_ROLES = ["owner", "editor", "viewer"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const MEMBER_STATUSES = ["active", "revoked"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export interface WorkspaceMember {
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
  uid: string;
  addedByUid: string;
  addedByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
  order?: number;
  createdByUid?: string;
  updatedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AssetLink {
  id: string;
  label: string;
  url: string;
  version: string;
  addedAt: string;
  createdByUid?: string;
  createdByName?: string;
}

export type ReviewActionType = "Comment" | "Approve" | "Request Changes";

export interface ReviewEntry {
  id: string;
  action: ReviewActionType;
  author: string;
  authorUid?: string;
  authorEmail?: string;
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
  version?: number;
  createdByUid?: string;
  createdByName?: string;
  updatedByUid?: string;
  updatedByName?: string;
  createdAt?: string;
  updatedAt: string;
  checklist: ChecklistItem[];
  assetLinks: AssetLink[];
  reviews: ReviewEntry[];
}

export type WorkspaceView = "dashboard" | "projects" | "project_detail" | "ai_studio" | "settings";

export type AIOutputType = "creative_brief" | "social_caption" | "shot_list";
export type AILanguage = "English" | "Sinhala";

export interface AuthenticatedSession {
  uid: string;
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
}
