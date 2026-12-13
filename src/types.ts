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

export interface RosterEntry {
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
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

export const TASK_STATUSES = ["Todo", "In Progress", "Blocked", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface WorkspaceTask {
  id: string;
  title: string;
  description: string;
  projectId: string;
  projectName: string;
  assigneeEmail: string;
  assigneeName: string;
  dueDate: string; // YYYY-MM-DD or ""
  scheduledDate: string; // YYYY-MM-DD or ""
  priority: Priority;
  status: TaskStatus;
  archived: boolean;
  version: number;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export const INBOX_TRIAGE_STATUSES = [
  "New",
  "Triaged",
  "Needs Info",
  "Converted",
  "Declined",
] as const;
export type InboxTriageStatus = (typeof INBOX_TRIAGE_STATUSES)[number];

export interface InboxRequest {
  id: string;
  title: string;
  requesterName: string;
  campaignBrand: string;
  deliverableType: DeliverableType;
  summary: string;
  requestedDueDate: string; // YYYY-MM-DD
  priority: Priority;
  triageStatus: InboxTriageStatus;
  triageNote: string;
  convertedProjectId: string;
  version: number;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export const ACTIVITY_EVENT_TYPES = [
  "task_created",
  "task_updated",
  "task_completed",
  "task_reopened",
  "task_archived",
  "task_rescheduled",
  "inbox_created",
  "inbox_triaged",
  "inbox_converted",
  "project_created",
  "project_updated",
  "project_stage_changed",
  "review_recorded",
] as const;
export type ActivityEventType = (typeof ACTIVITY_EVENT_TYPES)[number];

export interface ActivityEvent {
  id: string;
  eventType: ActivityEventType;
  entityType: "task" | "project" | "inbox";
  entityId: string;
  entityTitle: string;
  projectId: string;
  summary: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  createdAt: string;
}

export type NotificationType = "assignment" | "reassignment" | "due_soon" | "overdue";

export interface WorkspaceNotification {
  id: string;
  recipientEmail: string;
  type: NotificationType;
  dedupeKey: string;
  title: string;
  message: string;
  targetType: "task" | "project";
  targetId: string;
  projectId: string;
  read: boolean;
  actorUid: string;
  actorName: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkspaceView =
  | "dashboard"
  | "tasks"
  | "planner"
  | "inbox"
  | "projects"
  | "project_detail"
  | "activity"
  | "ai_studio"
  | "settings";

export type AIOutputType = "creative_brief" | "social_caption" | "shot_list";
export type AILanguage = "English" | "Sinhala";

export interface AuthenticatedSession {
  uid: string;
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
}
