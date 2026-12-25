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

export const PROJECT_TYPES = [
  "Product Range & Packaging Design",
  "Campaign & Promotion",
  "Social Media & Paid Ads",
  "Video & Motion Production",
  "Event Creative Production",
  "General Graphic Design",
] as const;

export type ProjectType = (typeof PROJECT_TYPES)[number];

export interface ProjectDetails {
  scopeType: "full_range" | "category" | "selected_products" | "single_variant" | "single_project";
  selectedVariantIds: string[];
  deliverables: string[];
  objective: string;
  targetAudience: string;
  creativeDirection: string;
  informationNeeded: string[];
  productFacts: Record<string, Record<string, string>>;
  packaging: Record<string, string>;
  catalogue: Record<string, string>;
  creativeFields: Record<string, string>;
}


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
  proofFileId?: string;
  mimeType?: string;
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
  projectType?: ProjectType;
  projectDetails?: ProjectDetails;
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
  "project_deleted",
  "review_recorded",
  "deliverable_created",
  "deliverable_updated",
  "production_spec_updated",
  "version_submitted",
  "version_review_recorded",
] as const;
export type ActivityEventType = (typeof ACTIVITY_EVENT_TYPES)[number];

export interface ActivityEvent {
  id: string;
  eventType: ActivityEventType;
  entityType: "task" | "project" | "inbox" | "deliverable" | "production_spec" | "version";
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

export const CREATIVE_DISCIPLINES = [
  "Graphic Design",
  "Advertising & Promotions",
  "Social & Paid Media",
  "Video",
  "Events",
] as const;
export type CreativeDiscipline = (typeof CREATIVE_DISCIPLINES)[number];

export const CREATIVE_DELIVERABLE_STATUSES = [
  "Briefing",
  "In Production",
  "Ready for Review",
  "Changes Requested",
  "Approved",
  "Archived",
] as const;
export type CreativeDeliverableStatus = (typeof CREATIVE_DELIVERABLE_STATUSES)[number];

export interface CreativeDeliverable {
  id: string;
  projectId: string;
  projectName: string;
  category: CreativeDiscipline;
  workflowPreset: string;
  title: string;
  brief: string;
  ownerEmail: string;
  ownerName: string;
  targetDate: string; // YYYY-MM-DD or ""
  milestoneDate: string; // YYYY-MM-DD or ""
  priority: Priority;
  status: CreativeDeliverableStatus;
  version: number;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export const PRODUCTION_COLOR_MODES = [
  "CMYK",
  "CMYK + Spot",
  "Spot / Pantone",
  "RGB",
] as const;
export type ProductionColorMode = (typeof PRODUCTION_COLOR_MODES)[number];

export const LABEL_COPY_STATUSES = [
  "Placeholder Only",
  "Approved Copy Attached",
  "N/A (Non-Food)",
] as const;
export type LabelCopyStatus = (typeof LABEL_COPY_STATUSES)[number];

export interface ProductionSpec {
  id: string;
  projectId: string;
  projectName: string;
  deliverableId: string;
  deliverableTitle: string;
  dimensions: string;
  bleed: string;
  colorMode: ProductionColorMode;
  substrateFinish: string;
  vendorNotes: string;
  labelCopyStatus: LabelCopyStatus;
  labelPlaceholdersNote: string;
  bleedVerified: boolean;
  cmykVerified: boolean;
  fontsOutlined: boolean;
  barcodeQuietZone: boolean;
  foodLabelPlaceholdersOnly: boolean;
  version: number;
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export const PROOF_ALLOWED_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const;
export type ProofMimeType = (typeof PROOF_ALLOWED_MIME_TYPES)[number];

export type VersionSourceKind = "https_link" | "firestore_proof" | "both";

export interface DeliverableVersion {
  id: string;
  projectId: string;
  projectName: string;
  deliverableId: string;
  deliverableTitle: string;
  specId: string;
  versionTag: string;
  sourceKind: VersionSourceKind;
  externalUrl: string;
  proofFileId: string;
  proofFileName: string;
  proofMimeType: ProofMimeType | "";
  proofSizeBytes: number;
  submissionNote: string;
  specSummarySnapshot: string;
  submittedByUid: string;
  submittedByName: string;
  submittedByEmail: string;
  createdAt: string;
}

export type VersionDecisionType = "Approve" | "Request Changes";

export interface VersionReview {
  id: string;
  versionId: string;
  projectId: string;
  deliverableId: string;
  versionTag: string;
  decision: VersionDecisionType;
  note: string;
  reviewerUid: string;
  reviewerName: string;
  reviewerEmail: string;
  createdAt: string;
}

export interface ProofFileRecord {
  id: string;
  projectId: string;
  deliverableId: string;
  fileName: string;
  mimeType: ProofMimeType;
  sizeBytes: number;
  contentBase64: string;
  uploadedByUid: string;
  uploadedByName: string;
  createdAt: string;
}

export type WorkspaceView =
  | "dashboard"
  | "tasks"
  | "planner"
  | "social_content"
  | "inbox"
  | "projects"
  | "completed_work"
  | "project_detail"
  | "creative_work"
  | "production"
  | "activity"
  | "ai_studio"
  | "settings";

export type AIOutputType =
  | "creative_brief"
  | "social_caption"
  | "shot_list"
  | "creative_director"
  | "campaign_planner"
  | "brief_generator"
  | "weekly_planner"
  | "preflight_qa";

export type AILanguage = "English" | "Sinhala";

export interface AIProposedTask {
  title: string;
  description: string;
  priority: Priority;
  category?: CreativeDiscipline;
  dueDateOffsetDays?: number;
}

export interface AIQaFinding {
  severity: "warning" | "info" | "pass";
  check: string;
  detail: string;
}

export interface AuthenticatedSession {
  uid: string;
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
}

