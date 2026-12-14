import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
  type DocumentData,
  type DocumentReference,
} from "firebase/firestore";
import {
  OperationType,
  StaleEditError,
  db,
  handleFirestoreError,
  toSafeFirestoreError,
} from "../firebase";
import type {
  ActivityEvent,
  ActivityEventType,
  DeliverableType,
  InboxRequest,
  InboxTriageStatus,
  NotificationType,
  Priority,
  ProjectStage,
  RosterEntry,
  TaskStatus,
  WorkspaceId,
  WorkspaceNotification,
  WorkspaceTask,
} from "../types";
import { diffCalendarDays, isValidDateOnly } from "../utils/colomboTime";
import type { ActorIdentity, ProjectMetadataInput } from "./workspaceDb";

const EMAIL_PATTERN = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export interface TaskFormInput {
  title: string;
  description: string;
  projectId: string;
  projectName: string;
  assigneeEmail: string;
  assigneeName: string;
  dueDate: string;
  scheduledDate: string;
  priority: Priority;
  status: TaskStatus;
  archived?: boolean;
}

export interface InboxRequestInput {
  title: string;
  requesterName: string;
  campaignBrand: string;
  deliverableType: DeliverableType;
  summary: string;
  requestedDueDate: string;
  priority: Priority;
  triageStatus: InboxTriageStatus;
  triageNote: string;
}

export interface InboxDraftProjectPreview {
  values: ProjectMetadataInput;
  checklistLabels: string[];
}

export interface DueNotificationCandidate {
  id: string;
  dedupeKey: string;
  recipientEmail: string;
  type: "due_soon" | "overdue";
  title: string;
  message: string;
  targetType: "task";
  targetId: string;
  projectId: string;
}

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, "-");
}

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof value === "object" && "toDate" in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === "function") {
      return fn().toISOString();
    }
  }
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

function shortFnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function makeDeterministicConvertedProjectId(requestId: string): string {
  const cleanReq = requestId.replace(/[^a-zA-Z0-9_\-]/g, "-").slice(0, 110);
  return `from-req-${cleanReq}`;
}

export function makeDueNotificationId(
  workspaceId: WorkspaceId,
  taskId: string,
  colomboDate: string,
  kind: "due_soon" | "overdue",
  recipientEmail: string
): string {
  const safeTask = taskId.replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 28) || "task";
  const safeDate = colomboDate.replace(/[^0-9\-]/g, "");
  const kindTag = kind === "overdue" ? "ovd" : "due";
  const scopeHash = shortFnv1aHash(
    `${workspaceId}|${taskId}|${colomboDate}|${kind}|${recipientEmail.trim().toLowerCase()}`
  );
  return `rem-${kindTag}-${safeTask}-${safeDate}-${scopeHash}`.slice(0, 120);
}

export function buildDueNotificationCandidates(
  tasks: WorkspaceTask[],
  todayColombo: string,
  recipientEmail: string,
  workspaceId: WorkspaceId
): DueNotificationCandidate[] {
  const normalized = recipientEmail.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized) || !isValidDateOnly(todayColombo)) {
    return [];
  }

  const candidates: DueNotificationCandidate[] = [];
  for (const task of tasks) {
    if (task.archived || task.status === "Done") continue;
    if (task.assigneeEmail.trim().toLowerCase() !== normalized) continue;
    if (!task.dueDate || !isValidDateOnly(task.dueDate)) continue;

    const delta = diffCalendarDays(task.dueDate, todayColombo);
    if (delta === null) continue;

    if (delta < 0) {
      const id = makeDueNotificationId(workspaceId, task.id, todayColombo, "overdue", normalized);
      const overdueDays = Math.abs(delta);
      candidates.push({
        id,
        dedupeKey: id,
        recipientEmail: normalized,
        type: "overdue",
        title: clampStr(`Overdue task: ${task.title}`, 160),
        message: clampStr(
          `${overdueDays}d overdue (Due ${task.dueDate} Asia/Colombo)${
            task.projectName ? ` · ${task.projectName}` : ""
          }`,
          400
        ),
        targetType: "task",
        targetId: task.id,
        projectId: task.projectId,
      });
    } else if (delta === 0 || delta === 1) {
      const id = makeDueNotificationId(workspaceId, task.id, todayColombo, "due_soon", normalized);
      const windowLabel = delta === 0 ? "Due today" : "Due tomorrow";
      candidates.push({
        id,
        dedupeKey: id,
        recipientEmail: normalized,
        type: "due_soon",
        title: clampStr(`${windowLabel}: ${task.title}`, 160),
        message: clampStr(
          `${windowLabel} (${task.dueDate} Asia/Colombo)${
            task.projectName ? ` · ${task.projectName}` : ""
          }`,
          400
        ),
        targetType: "task",
        targetId: task.id,
        projectId: task.projectId,
      });
    }
  }

  return candidates;
}

export function buildDraftProjectFromInboxRequest(
  req: InboxRequest
): InboxDraftProjectPreview {
  const defaultChecklist =
    req.deliverableType === "Packaging"
      ? [
          "Verify die-line, bleed margins, and barcode quiet zone",
          "Confirm [Approved Ingredient List] & [Verified Nutrition Panel] placeholders",
          "Run print-ready PDF/X-4 preflight check",
        ]
      : [
          "Confirm creative brief & format dimensions",
          "Internal design QA & final export check",
        ];

  const briefSections = [
    req.summary.trim(),
    `Requester: ${req.requesterName}`,
    req.triageNote.trim() ? `Triage Note: ${req.triageNote.trim()}` : "",
  ].filter(Boolean);

  return {
    values: {
      name: req.title,
      campaignBrand: req.campaignBrand,
      deliverableType: req.deliverableType,
      brief: clampStr(briefSections.join("\n\n"), 20000),
      dueDate: req.requestedDueDate,
      priority: req.priority,
      stage: "Brief",
    },
    checklistLabels: defaultChecklist,
  };
}

function validateTaskInput(input: TaskFormInput): void {
  if (!clampStr(input.title, 160)) {
    throw new Error("Task title is required.");
  }
  const email = input.assigneeEmail.trim().toLowerCase();
  if (email && !EMAIL_PATTERN.test(email)) {
    throw new Error("Assignee must be a valid teammate email or unassigned.");
  }
  if (input.dueDate.trim() && !isValidDateOnly(input.dueDate.trim())) {
    throw new Error("Due date must use YYYY-MM-DD format.");
  }
  if (input.scheduledDate.trim() && !isValidDateOnly(input.scheduledDate.trim())) {
    throw new Error("Scheduled date must use YYYY-MM-DD format.");
  }
  if (input.projectId.trim() && !SAFE_ID_PATTERN.test(input.projectId.trim())) {
    throw new Error("Invalid linked project ID.");
  }
}

function validateInboxInput(input: InboxRequestInput): void {
  if (!clampStr(input.title, 160)) {
    throw new Error("Request title is required.");
  }
  if (!clampStr(input.requesterName, 120)) {
    throw new Error("Requester name is required.");
  }
  if (!clampStr(input.campaignBrand, 160)) {
    throw new Error("Campaign or brand name is required.");
  }
  if (!isValidDateOnly(input.requestedDueDate.trim())) {
    throw new Error("Requested due date must be a valid YYYY-MM-DD date.");
  }
}

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------
export function subscribeToPrimaryRoster(
  onRoster: (entries: RosterEntry[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = "workspaces/surasa-primary/roster";
  const q = query(collection(db, "workspaces", "surasa-primary", "roster"), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const entries: RosterEntry[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          email: String(d.email ?? dSnap.id),
          displayName: String(d.displayName ?? dSnap.id),
          role: d.role as RosterEntry["role"],
          status: d.status as RosterEntry["status"],
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      entries.sort((a, b) => a.displayName.localeCompare(b.displayName));
      onRoster(entries);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via onError callback
      }
    }
  );
}

export function subscribeToWorkspaceTasks(
  workspaceId: WorkspaceId,
  onTasks: (tasks: WorkspaceTask[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/tasks`;
  const q = query(
    collection(db, "workspaces", workspaceId, "tasks"),
    orderBy("updatedAt", "desc"),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkspaceTask[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          title: String(d.title ?? ""),
          description: String(d.description ?? ""),
          projectId: String(d.projectId ?? ""),
          projectName: String(d.projectName ?? ""),
          assigneeEmail: String(d.assigneeEmail ?? ""),
          assigneeName: String(d.assigneeName ?? ""),
          dueDate: String(d.dueDate ?? ""),
          scheduledDate: String(d.scheduledDate ?? ""),
          priority: (d.priority as Priority) || "Medium",
          status: (d.status as TaskStatus) || "Todo",
          archived: Boolean(d.archived),
          version: typeof d.version === "number" ? d.version : 1,
          createdByUid: String(d.createdByUid ?? ""),
          createdByName: String(d.createdByName ?? ""),
          updatedByUid: String(d.updatedByUid ?? ""),
          updatedByName: String(d.updatedByName ?? ""),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      onTasks(list);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via onError callback
      }
    }
  );
}

export function subscribeToInboxRequests(
  workspaceId: WorkspaceId,
  onRequests: (requests: InboxRequest[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/inboxRequests`;
  const q = query(
    collection(db, "workspaces", workspaceId, "inboxRequests"),
    orderBy("updatedAt", "desc"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: InboxRequest[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          title: String(d.title ?? ""),
          requesterName: String(d.requesterName ?? ""),
          campaignBrand: String(d.campaignBrand ?? ""),
          deliverableType: d.deliverableType as DeliverableType,
          summary: String(d.summary ?? ""),
          requestedDueDate: String(d.requestedDueDate ?? ""),
          priority: (d.priority as Priority) || "Medium",
          triageStatus: (d.triageStatus as InboxTriageStatus) || "New",
          triageNote: String(d.triageNote ?? ""),
          convertedProjectId: String(d.convertedProjectId ?? ""),
          version: typeof d.version === "number" ? d.version : 1,
          createdByUid: String(d.createdByUid ?? ""),
          createdByName: String(d.createdByName ?? ""),
          updatedByUid: String(d.updatedByUid ?? ""),
          updatedByName: String(d.updatedByName ?? ""),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      onRequests(list);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via onError callback
      }
    }
  );
}

export function subscribeToActivityEvents(
  workspaceId: WorkspaceId,
  onEvents: (events: ActivityEvent[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/activityEvents`;
  const q = query(
    collection(db, "workspaces", workspaceId, "activityEvents"),
    orderBy("createdAt", "desc"),
    limit(120)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const events: ActivityEvent[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          eventType: d.eventType as ActivityEventType,
          entityType: d.entityType as ActivityEvent["entityType"],
          entityId: String(d.entityId ?? ""),
          entityTitle: String(d.entityTitle ?? ""),
          projectId: String(d.projectId ?? ""),
          summary: String(d.summary ?? ""),
          actorUid: String(d.actorUid ?? ""),
          actorName: String(d.actorName ?? ""),
          actorEmail: String(d.actorEmail ?? ""),
          createdAt: toIsoString(d.createdAt),
        };
      });
      onEvents(events);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via onError callback
      }
    }
  );
}

export function subscribeToMyNotifications(
  workspaceId: WorkspaceId,
  recipientEmail: string,
  onNotifications: (items: WorkspaceNotification[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const normalized = recipientEmail.trim().toLowerCase();
  const path = `workspaces/${workspaceId}/notifications`;
  // Single-field equality avoids requiring a Firestore composite index.
  const q = query(
    collection(db, "workspaces", workspaceId, "notifications"),
    where("recipientEmail", "==", normalized),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkspaceNotification[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          recipientEmail: String(d.recipientEmail ?? normalized),
          type: d.type as NotificationType,
          dedupeKey: String(d.dedupeKey ?? dSnap.id),
          title: String(d.title ?? ""),
          message: String(d.message ?? ""),
          targetType: d.targetType as WorkspaceNotification["targetType"],
          targetId: String(d.targetId ?? ""),
          projectId: String(d.projectId ?? ""),
          read: Boolean(d.read),
          actorUid: String(d.actorUid ?? ""),
          actorName: String(d.actorName ?? ""),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onNotifications(list);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via onError callback
      }
    }
  );
}

// ---------------------------------------------------------------------------
// Task Mutations
// ---------------------------------------------------------------------------
export async function createWorkspaceTask(
  workspaceId: WorkspaceId,
  input: TaskFormInput,
  actor: ActorIdentity,
  activeMemberEmails?: Set<string>,
  existingTaskId?: string
): Promise<string> {
  validateTaskInput(input);
  const taskId = existingTaskId ?? makeSafeId("task");
  if (!SAFE_ID_PATTERN.test(taskId) || taskId.length > 128) throw new Error("Invalid task identifier.");
  const taskPath = `workspaces/${workspaceId}/tasks/${taskId}`;
  const taskRef = doc(db, "workspaces", workspaceId, "tasks", taskId);

  const title = clampStr(input.title, 160);
  const description = clampStr(input.description, 4000);
  const projectId = clampStr(input.projectId, 128);
  const projectName = projectId ? clampStr(input.projectName, 160) : "";
  const assigneeEmail = input.assigneeEmail.trim().toLowerCase();
  const assigneeName = assigneeEmail
    ? clampStr(input.assigneeName || assigneeEmail, 120)
    : "";
  const dueDate = input.dueDate.trim();
  const scheduledDate = input.scheduledDate.trim();

  const writeTask = (batch: { set: (ref: DocumentReference, data: DocumentData) => unknown }) => {
    batch.set(taskRef, {
      title,
      description,
      projectId,
      projectName,
      assigneeEmail,
      assigneeName,
      dueDate,
      scheduledDate,
      priority: input.priority,
      status: input.status,
      archived: Boolean(input.archived),
      version: 1,
      createdByUid: actor.uid,
      createdByName: actor.displayName,
      updatedByUid: actor.uid,
      updatedByName: actor.displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
    batch.set(actRef, {
      eventType: "task_created" satisfies ActivityEventType,
      entityType: "task",
      entityId: taskId,
      entityTitle: title,
      projectId,
      summary: clampStr(
        `Created task "${title}"${assigneeName ? ` assigned to ${assigneeName}` : ""}${
          dueDate ? ` (due ${dueDate})` : ""
        }`,
        500
      ),
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorEmail: actor.email,
      createdAt: serverTimestamp(),
    });

    const canNotifyRecipient =
      assigneeEmail &&
      (!activeMemberEmails || activeMemberEmails.has(assigneeEmail) || assigneeEmail === actor.email);

    if (canNotifyRecipient) {
      const notifId = makeSafeId("asg");
      const notifRef = doc(db, "workspaces", workspaceId, "notifications", notifId);
      batch.set(notifRef, {
        recipientEmail: assigneeEmail,
        type: "assignment" satisfies NotificationType,
        dedupeKey: notifId,
        title: clampStr(`Assigned task: ${title}`, 160),
        message: clampStr(
          `${actor.displayName} assigned you "${title}"${
            dueDate ? ` (Due ${dueDate})` : ""
          }`,
          400
        ),
        targetType: "task",
        targetId: taskId,
        projectId,
        read: false,
        actorUid: actor.uid,
        actorName: actor.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  try {
    if (existingTaskId) {
      await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(taskRef);
        if (!existing.exists()) writeTask(transaction);
      });
    } else {
      const batch = writeBatch(db);
      writeTask(batch);
      await batch.commit();
    }
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, taskPath);
  }
}

export async function updateWorkspaceTask(
  workspaceId: WorkspaceId,
  taskId: string,
  expectedVersion: number,
  input: TaskFormInput,
  actor: ActorIdentity,
  activeMemberEmails?: Set<string>
): Promise<void> {
  validateTaskInput(input);
  const taskPath = `workspaces/${workspaceId}/tasks/${taskId}`;
  const taskRef = doc(db, "workspaces", workspaceId, "tasks", taskId);

  const title = clampStr(input.title, 160);
  const description = clampStr(input.description, 4000);
  const projectId = clampStr(input.projectId, 128);
  const projectName = projectId ? clampStr(input.projectName, 160) : "";
  const assigneeEmail = input.assigneeEmail.trim().toLowerCase();
  const assigneeName = assigneeEmail
    ? clampStr(input.assigneeName || assigneeEmail, 120)
    : "";
  const dueDate = input.dueDate.trim();
  const scheduledDate = input.scheduledDate.trim();
  const nextArchived = Boolean(input.archived);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(taskRef);
      if (!snap.exists()) {
        throw new Error("Task no longer exists.");
      }
      const prev = snap.data();
      const latestVersion = typeof prev.version === "number" ? prev.version : 1;
      if (latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(prev.updatedByName ?? "another teammate")
        );
      }

      const prevAssignee = String(prev.assigneeEmail ?? "").toLowerCase();
      const prevStatus = String(prev.status ?? "Todo") as TaskStatus;
      const prevArchived = Boolean(prev.archived);
      const prevScheduled = String(prev.scheduledDate ?? "");

      tx.update(taskRef, {
        title,
        description,
        projectId,
        projectName,
        assigneeEmail,
        assigneeName,
        dueDate,
        scheduledDate,
        priority: input.priority,
        status: input.status,
        archived: nextArchived,
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      let eventType: ActivityEventType = "task_updated";
      let summary = `Updated task "${title}"`;
      if (prevStatus !== "Done" && input.status === "Done") {
        eventType = "task_completed";
        summary = `Completed task "${title}"`;
      } else if (prevStatus === "Done" && input.status !== "Done") {
        eventType = "task_reopened";
        summary = `Reopened task "${title}" (${input.status})`;
      } else if (prevArchived !== nextArchived) {
        eventType = "task_archived";
        summary = `${nextArchived ? "Archived" : "Restored"} task "${title}"`;
      } else if (prevScheduled !== scheduledDate) {
        eventType = "task_rescheduled";
        summary = scheduledDate
          ? `Scheduled "${title}" for ${scheduledDate} (Asia/Colombo)`
          : `Cleared schedule date for "${title}"`;
      } else if (prevAssignee !== assigneeEmail) {
        summary = assigneeName
          ? `Assigned "${title}" to ${assigneeName}`
          : `Unassigned "${title}"`;
      }

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType,
        entityType: "task",
        entityId: taskId,
        entityTitle: title,
        projectId,
        summary: clampStr(summary, 500),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });

      const assigneeChanged = assigneeEmail && assigneeEmail !== prevAssignee;
      const canNotify =
        assigneeChanged &&
        (!activeMemberEmails || activeMemberEmails.has(assigneeEmail) || assigneeEmail === actor.email);

      if (canNotify) {
        const notifType: NotificationType = prevAssignee ? "reassignment" : "assignment";
        const notifId = makeSafeId(prevAssignee ? "reasg" : "asg");
        const notifRef = doc(db, "workspaces", workspaceId, "notifications", notifId);
        tx.set(notifRef, {
          recipientEmail: assigneeEmail,
          type: notifType,
          dedupeKey: notifId,
          title: clampStr(
            `${notifType === "reassignment" ? "Reassigned task" : "Assigned task"}: ${title}`,
            160
          ),
          message: clampStr(
            `${actor.displayName} ${
              notifType === "reassignment" ? "reassigned" : "assigned"
            } "${title}" to you${dueDate ? ` (Due ${dueDate})` : ""}`,
            400
          ),
          targetType: "task",
          targetId: taskId,
          projectId,
          read: false,
          actorUid: actor.uid,
          actorName: actor.displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, taskPath);
  }
}

export async function toggleTaskCompleteOrReopen(
  workspaceId: WorkspaceId,
  task: WorkspaceTask,
  actor: ActorIdentity
): Promise<void> {
  const nextStatus: TaskStatus = task.status === "Done" ? "Todo" : "Done";
  return updateWorkspaceTask(
    workspaceId,
    task.id,
    task.version,
    {
      title: task.title,
      description: task.description,
      projectId: task.projectId,
      projectName: task.projectName,
      assigneeEmail: task.assigneeEmail,
      assigneeName: task.assigneeName,
      dueDate: task.dueDate,
      scheduledDate: task.scheduledDate,
      priority: task.priority,
      status: nextStatus,
      archived: task.archived,
    },
    actor
  );
}

export async function archiveWorkspaceTask(
  workspaceId: WorkspaceId,
  task: WorkspaceTask,
  archived: boolean,
  actor: ActorIdentity
): Promise<void> {
  return updateWorkspaceTask(
    workspaceId,
    task.id,
    task.version,
    {
      title: task.title,
      description: task.description,
      projectId: task.projectId,
      projectName: task.projectName,
      assigneeEmail: task.assigneeEmail,
      assigneeName: task.assigneeName,
      dueDate: task.dueDate,
      scheduledDate: task.scheduledDate,
      priority: task.priority,
      status: task.status,
      archived,
    },
    actor
  );
}

export async function rescheduleWorkspaceTask(
  workspaceId: WorkspaceId,
  task: WorkspaceTask,
  scheduledDate: string,
  actor: ActorIdentity
): Promise<void> {
  return updateWorkspaceTask(
    workspaceId,
    task.id,
    task.version,
    {
      title: task.title,
      description: task.description,
      projectId: task.projectId,
      projectName: task.projectName,
      assigneeEmail: task.assigneeEmail,
      assigneeName: task.assigneeName,
      dueDate: task.dueDate,
      scheduledDate,
      priority: task.priority,
      status: task.status,
      archived: task.archived,
    },
    actor
  );
}

export async function deleteWorkspaceTask(
  workspaceId: WorkspaceId,
  taskId: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, "workspaces", workspaceId, "tasks", taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Work Inbox Mutations & Atomic Idempotent Conversion
// ---------------------------------------------------------------------------
export async function createInboxRequest(
  workspaceId: WorkspaceId,
  input: InboxRequestInput,
  actor: ActorIdentity
): Promise<string> {
  validateInboxInput(input);
  const requestId = makeSafeId("req");
  const reqPath = `workspaces/${workspaceId}/inboxRequests/${requestId}`;
  const reqRef = doc(db, "workspaces", workspaceId, "inboxRequests", requestId);

  const safeStatus: InboxTriageStatus =
    input.triageStatus === "Converted" || input.triageStatus === "Declined"
      ? "New"
      : input.triageStatus;

  const title = clampStr(input.title, 160);
  const requesterName = clampStr(input.requesterName, 120);
  const campaignBrand = clampStr(input.campaignBrand, 160);

  try {
    const batch = writeBatch(db);
    batch.set(reqRef, {
      title,
      requesterName,
      campaignBrand,
      deliverableType: input.deliverableType,
      summary: clampStr(input.summary, 10000),
      requestedDueDate: input.requestedDueDate.trim(),
      priority: input.priority,
      triageStatus: safeStatus,
      triageNote: clampStr(input.triageNote, 2000),
      convertedProjectId: "",
      version: 1,
      createdByUid: actor.uid,
      createdByName: actor.displayName,
      updatedByUid: actor.uid,
      updatedByName: actor.displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
    batch.set(actRef, {
      eventType: "inbox_created" satisfies ActivityEventType,
      entityType: "inbox",
      entityId: requestId,
      entityTitle: title,
      projectId: "",
      summary: clampStr(
        `Logged work request "${title}" for ${campaignBrand} (from ${requesterName})`,
        500
      ),
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorEmail: actor.email,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, reqPath);
  }
}

export async function updateInboxRequest(
  workspaceId: WorkspaceId,
  requestId: string,
  expectedVersion: number,
  input: InboxRequestInput,
  actor: ActorIdentity
): Promise<void> {
  validateInboxInput(input);
  if (input.triageStatus === "Converted") {
    throw new Error("Use Convert to Project preview to convert an inbox request.");
  }

  const reqPath = `workspaces/${workspaceId}/inboxRequests/${requestId}`;
  const reqRef = doc(db, "workspaces", workspaceId, "inboxRequests", requestId);
  const title = clampStr(input.title, 160);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(reqRef);
      if (!snap.exists()) {
        throw new Error("Work request no longer exists.");
      }
      const prev = snap.data();
      if (prev.triageStatus === "Converted" || prev.convertedProjectId) {
        throw new Error("This request has already been converted to a project.");
      }
      const latestVersion = typeof prev.version === "number" ? prev.version : 1;
      if (latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(prev.updatedByName ?? "another teammate")
        );
      }

      tx.update(reqRef, {
        title,
        requesterName: clampStr(input.requesterName, 120),
        campaignBrand: clampStr(input.campaignBrand, 160),
        deliverableType: input.deliverableType,
        summary: clampStr(input.summary, 10000),
        requestedDueDate: input.requestedDueDate.trim(),
        priority: input.priority,
        triageStatus: input.triageStatus,
        triageNote: clampStr(input.triageNote, 2000),
        convertedProjectId: "",
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "inbox_triaged" satisfies ActivityEventType,
        entityType: "inbox",
        entityId: requestId,
        entityTitle: title,
        projectId: "",
        summary: clampStr(`Triaged request "${title}" -> ${input.triageStatus}`, 500),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, reqPath);
  }
}

export async function convertInboxRequestToProject(
  workspaceId: WorkspaceId,
  requestId: string,
  expectedVersion: number,
  draftValues: ProjectMetadataInput,
  checklistLabels: string[],
  actor: ActorIdentity
): Promise<{ projectId: string; alreadyConverted: boolean }> {
  const projectId = makeDeterministicConvertedProjectId(requestId);
  const reqRef = doc(db, "workspaces", workspaceId, "inboxRequests", requestId);
  const projRef = doc(db, "workspaces", workspaceId, "projects", projectId);
  const reqPath = `workspaces/${workspaceId}/inboxRequests/${requestId}`;

  if (!clampStr(draftValues.name, 160) || !clampStr(draftValues.campaignBrand, 160)) {
    throw new Error("Project title and campaign brand are required before conversion.");
  }
  if (!isValidDateOnly(draftValues.dueDate.trim())) {
    throw new Error("Project due date must be YYYY-MM-DD.");
  }

  try {
    return await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      const projSnap = await tx.get(projRef);

      if (!reqSnap.exists()) {
        throw new Error("Work request no longer exists.");
      }

      const reqData = reqSnap.data();
      if (reqData.triageStatus === "Converted" || reqData.convertedProjectId) {
        return {
          projectId: String(reqData.convertedProjectId || projectId),
          alreadyConverted: true,
        };
      }

      const latestVersion = typeof reqData.version === "number" ? reqData.version : 1;
      if (latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(reqData.updatedByName ?? "another teammate")
        );
      }

      if (!projSnap.exists()) {
        tx.set(projRef, {
          name: clampStr(draftValues.name, 160),
          campaignBrand: clampStr(draftValues.campaignBrand, 160),
          deliverableType: draftValues.deliverableType,
          brief: clampStr(draftValues.brief, 20000),
          dueDate: draftValues.dueDate.trim(),
          priority: draftValues.priority,
          stage: draftValues.stage satisfies ProjectStage,
          isSample: false,
          version: 1,
          createdByUid: actor.uid,
          createdByName: actor.displayName,
          updatedByUid: actor.uid,
          updatedByName: actor.displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        checklistLabels
          .map((l) => clampStr(l, 300))
          .filter(Boolean)
          .slice(0, 12)
          .forEach((label, idx) => {
            const cRef = doc(
              db,
              "workspaces",
              workspaceId,
              "projects",
              projectId,
              "checklistItems",
              `chk-conv-${idx + 1}`
            );
            tx.set(cRef, {
              label,
              completed: false,
              order: idx,
              createdByUid: actor.uid,
              updatedByUid: actor.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
      }

      tx.update(reqRef, {
        triageStatus: "Converted" satisfies InboxTriageStatus,
        convertedProjectId: projectId,
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "inbox_converted" satisfies ActivityEventType,
        entityType: "inbox",
        entityId: requestId,
        entityTitle: clampStr(draftValues.name, 160),
        projectId,
        summary: clampStr(
          `Converted work request "${reqData.title}" into project "${draftValues.name}"`,
          500
        ),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });

      return { projectId, alreadyConverted: false };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reqPath);
  }
}

export async function deleteInboxRequest(
  workspaceId: WorkspaceId,
  requestId: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/inboxRequests/${requestId}`;
  try {
    await deleteDoc(doc(db, "workspaces", workspaceId, "inboxRequests", requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// App-Open Due / Overdue Notification Reconciliation & Read State
// ---------------------------------------------------------------------------
export async function reconcileAppOpenDueNotifications(
  workspaceId: WorkspaceId,
  tasks: WorkspaceTask[],
  existingNotifications: WorkspaceNotification[],
  todayColombo: string,
  actor: ActorIdentity
): Promise<number> {
  const candidates = buildDueNotificationCandidates(
    tasks,
    todayColombo,
    actor.email,
    workspaceId
  );
  if (candidates.length === 0) return 0;

  const existingIds = new Set(existingNotifications.map((n) => n.id));
  const pending = candidates.filter((c) => !existingIds.has(c.id));
  if (pending.length === 0) return 0;

  let createdCount = 0;
  for (const candidate of pending) {
    const notifRef = doc(db, "workspaces", workspaceId, "notifications", candidate.id);
    const notifPath = `workspaces/${workspaceId}/notifications/${candidate.id}`;
    try {
      const created = await runTransaction(db, async (tx) => {
        const snap = await tx.get(notifRef);
        if (snap.exists()) return false;
        tx.set(notifRef, {
          recipientEmail: candidate.recipientEmail,
          type: candidate.type,
          dedupeKey: candidate.dedupeKey,
          title: candidate.title,
          message: candidate.message,
          targetType: candidate.targetType,
          targetId: candidate.targetId,
          projectId: candidate.projectId,
          read: false,
          actorUid: actor.uid,
          actorName: actor.displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      });
      if (created) createdCount += 1;
    } catch (error) {
      console.warn("Could not reconcile due notification:", notifPath, error);
    }
  }

  return createdCount;
}

export async function markNotificationRead(
  workspaceId: WorkspaceId,
  notificationId: string,
  read: boolean = true
): Promise<void> {
  const path = `workspaces/${workspaceId}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, "workspaces", workspaceId, "notifications", notificationId), {
      read,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(
  workspaceId: WorkspaceId,
  notifications: WorkspaceNotification[]
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;

  const path = `workspaces/${workspaceId}/notifications`;
  try {
    const batch = writeBatch(db);
    unread.slice(0, 100).forEach((n) => {
      batch.update(doc(db, "workspaces", workspaceId, "notifications", n.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

