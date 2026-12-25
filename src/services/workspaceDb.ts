import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Unsubscribe,
} from "firebase/firestore";
import { SEED_PROJECTS } from "../data/seedProjects";
import {
  OperationType,
  StaleEditError,
  auth,
  db,
  handleFirestoreError,
  toSafeFirestoreError,
} from "../firebase";
import type {
  ActivityEventType,
  AssetLink,
  AuthenticatedSession,
  ChecklistItem,
  MemberRole,
  Project,
  ProjectDetails,
  ProjectStage,
  ProjectType,
  ReviewActionType,
  ReviewEntry,
  RosterEntry,
  WorkspaceId,
  WorkspaceMember,
} from "../types";
import { normalizeSafeHttpUrl } from "../utils/url";
import type { ImportPreviewItem } from "./legacyImport";
import type { PreparedProofPayload } from "./creativeProductionDb";

export interface ActorIdentity {
  uid: string;
  email: string;
  displayName: string;
}

export interface ProjectMetadataInput {
  name: string;
  campaignBrand: string;
  deliverableType: Project["deliverableType"];
  projectType?: ProjectType;
  projectDetails?: ProjectDetails;
  brief: string;
  dueDate: string;
  priority: Project["priority"];
  stage: ProjectStage;
}

const EMAIL_PATTERN = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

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

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, "-");
}

function clampStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function actorFromSession(session: AuthenticatedSession): ActorIdentity {
  return {
    uid: session.uid,
    email: session.email.trim().toLowerCase(),
    displayName: clampStr(session.displayName || session.email, 120) || session.email,
  };
}

export async function bindMemberUidIfEmpty(actor: ActorIdentity): Promise<void> {
  const path = `workspaces/surasa-primary/members/${actor.email}`;
  const memberRef = doc(db, "workspaces", "surasa-primary", "members", actor.email);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(memberRef);
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.status !== "active") return;
      if (typeof data.uid === "string" && data.uid.length > 0) return;
      tx.update(memberRef, {
        uid: actor.uid,
        displayName: clampStr(actor.displayName || (data.displayName as string) || actor.email, 120),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    // Non-fatal if already bound; surface only unexpected permission issues
    console.warn("Could not bind member UID:", path, error);
  }
}

export function subscribeToOwnMembership(
  email: string,
  onMember: (member: WorkspaceMember | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const normalized = email.trim().toLowerCase();
  const path = `workspaces/surasa-primary/members/${normalized}`;
  const ref = doc(db, "workspaces", "surasa-primary", "members", normalized);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onMember(null);
        return;
      }
      const d = snap.data();
      onMember({
        email: String(d.email ?? normalized),
        displayName: String(d.displayName ?? normalized),
        role: d.role as MemberRole,
        status: d.status as WorkspaceMember["status"],
        uid: String(d.uid ?? ""),
        addedByUid: String(d.addedByUid ?? ""),
        addedByEmail: String(d.addedByEmail ?? ""),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      });
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch {
        // Error surfaced to caller via onError callback without crashing snapshot thread
      }
    }
  );
}

export function subscribeToWorkspaceMembers(
  onMembers: (members: WorkspaceMember[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = "workspaces/surasa-primary/members";
  const q = query(collection(db, "workspaces", "surasa-primary", "members"), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WorkspaceMember[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          email: String(d.email ?? docSnap.id),
          displayName: String(d.displayName ?? docSnap.id),
          role: d.role as MemberRole,
          status: d.status as WorkspaceMember["status"],
          uid: String(d.uid ?? ""),
          addedByUid: String(d.addedByUid ?? ""),
          addedByEmail: String(d.addedByEmail ?? ""),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      list.sort((a, b) => {
        const roleOrder: Record<MemberRole, number> = { owner: 0, editor: 1, viewer: 2 };
        if (a.status !== b.status) return a.status === "active" ? -1 : 1;
        if (roleOrder[a.role] !== roleOrder[b.role]) return roleOrder[a.role] - roleOrder[b.role];
        return a.email.localeCompare(b.email);
      });
      onMembers(list);
    },
    (error) => {
      onError(error);
    }
  );
}

export async function upsertWorkspaceMember(
  input: { email: string; displayName: string; role: MemberRole },
  actor: ActorIdentity
): Promise<void> {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length < 5 || email.length > 254) {
    throw new Error("Enter a valid verified Google email address.");
  }
  const displayName = clampStr(input.displayName || email.split("@")[0] || email, 120) || email;
  const path = `workspaces/surasa-primary/members/${email}`;
  const wsRef = doc(db, "workspaces", "surasa-primary");
  const memberRef = doc(db, "workspaces", "surasa-primary", "members", email);
  const rosterRef = doc(db, "workspaces", "surasa-primary", "roster", email);

  try {
    await runTransaction(db, async (tx) => {
      const wsSnap = await tx.get(wsRef);
      if (!wsSnap.exists()) {
        throw new Error("Primary workspace root document is not initialized.");
      }
      const wsData = wsSnap.data();
      const currentOwnerCount = typeof wsData.ownerCount === "number" ? wsData.ownerCount : 1;

      const existingSnap = await tx.get(memberRef);
      const rosterSnap = await tx.get(rosterRef);

      if (!existingSnap.exists()) {
        const nextOwnerCount =
          input.role === "owner" ? currentOwnerCount + 1 : currentOwnerCount;
        if (input.role === "owner") {
          tx.update(wsRef, {
            ownerCount: nextOwnerCount,
            updatedAt: serverTimestamp(),
          });
        }
        tx.set(memberRef, {
          email,
          displayName,
          role: input.role,
          status: "active",
          uid: "",
          addedByUid: actor.uid,
          addedByEmail: actor.email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (!rosterSnap.exists()) {
          tx.set(rosterRef, {
            email,
            displayName,
            role: input.role,
            status: "active",
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.update(rosterRef, {
            displayName,
            role: input.role,
            status: "active",
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }

      const prev = existingSnap.data();
      const wasActiveOwner = prev.role === "owner" && prev.status === "active";
      const willBeActiveOwner = input.role === "owner";

      if (wasActiveOwner && !willBeActiveOwner) {
        if (currentOwnerCount <= 1) {
          throw new Error(
            "Cannot demote the sole active owner. Add or promote another owner first."
          );
        }
        tx.update(wsRef, {
          ownerCount: currentOwnerCount - 1,
          updatedAt: serverTimestamp(),
        });
      } else if (!wasActiveOwner && willBeActiveOwner) {
        tx.update(wsRef, {
          ownerCount: currentOwnerCount + 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(memberRef, {
        displayName,
        role: input.role,
        status: "active",
        addedByUid: actor.uid,
        addedByEmail: actor.email,
        updatedAt: serverTimestamp(),
      });

      if (!rosterSnap.exists()) {
        tx.set(rosterRef, {
          email,
          displayName,
          role: input.role,
          status: "active",
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(rosterRef, {
          displayName,
          role: input.role,
          status: "active",
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("sole active owner")) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokeWorkspaceMember(
  targetEmail: string,
  actor: ActorIdentity
): Promise<void> {
  const email = targetEmail.trim().toLowerCase();
  const path = `workspaces/surasa-primary/members/${email}`;
  const wsRef = doc(db, "workspaces", "surasa-primary");
  const memberRef = doc(db, "workspaces", "surasa-primary", "members", email);
  const rosterRef = doc(db, "workspaces", "surasa-primary", "roster", email);

  try {
    await runTransaction(db, async (tx) => {
      const wsSnap = await tx.get(wsRef);
      const memberSnap = await tx.get(memberRef);
      const rosterSnap = await tx.get(rosterRef);
      if (!wsSnap.exists() || !memberSnap.exists()) {
        throw new Error("Member record not found.");
      }

      const currentOwnerCount =
        typeof wsSnap.data().ownerCount === "number" ? wsSnap.data().ownerCount : 1;
      const member = memberSnap.data();
      const wasActiveOwner = member.role === "owner" && member.status === "active";

      if (wasActiveOwner) {
        if (currentOwnerCount <= 1) {
          throw new Error(
            "Cannot revoke the sole active owner. Promote another active owner first."
          );
        }
        tx.update(wsRef, {
          ownerCount: currentOwnerCount - 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(memberRef, {
        status: "revoked",
        addedByUid: actor.uid,
        addedByEmail: actor.email,
        updatedAt: serverTimestamp(),
      });

      if (rosterSnap.exists()) {
        tx.update(rosterRef, {
          status: "revoked",
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("sole active owner")) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeWorkspaceMember(targetEmail: string): Promise<void> {
  const email = targetEmail.trim().toLowerCase();
  const path = `workspaces/surasa-primary/members/${email}`;
  const wsRef = doc(db, "workspaces", "surasa-primary");
  const memberRef = doc(db, "workspaces", "surasa-primary", "members", email);
  const rosterRef = doc(db, "workspaces", "surasa-primary", "roster", email);

  try {
    await runTransaction(db, async (tx) => {
      const wsSnap = await tx.get(wsRef);
      const memberSnap = await tx.get(memberRef);
      const rosterSnap = await tx.get(rosterRef);
      if (!wsSnap.exists() || !memberSnap.exists()) return;

      const currentOwnerCount =
        typeof wsSnap.data().ownerCount === "number" ? wsSnap.data().ownerCount : 1;
      const member = memberSnap.data();
      const wasActiveOwner = member.role === "owner" && member.status === "active";

      if (wasActiveOwner) {
        if (currentOwnerCount <= 1) {
          throw new Error(
            "Cannot remove the sole active owner. Promote another active owner first."
          );
        }
        tx.update(wsRef, {
          ownerCount: currentOwnerCount - 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.delete(memberRef);
      if (rosterSnap.exists()) {
        tx.delete(rosterRef);
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("sole active owner")) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncPrimaryRosterFromMembers(
  members: WorkspaceMember[],
  existingRoster: RosterEntry[]
): Promise<void> {
  const rosterMap = new Map(existingRoster.map((r) => [r.email, r]));
  const batch = writeBatch(db);
  let changes = 0;

  for (const m of members) {
    const displayName = clampStr(m.displayName || m.email.split("@")[0] || m.email, 120) || m.email;
    const prev = rosterMap.get(m.email);
    if (
      !prev ||
      prev.displayName !== displayName ||
      prev.role !== m.role ||
      prev.status !== m.status
    ) {
      const ref = doc(db, "workspaces", "surasa-primary", "roster", m.email);
      if (!prev) {
        batch.set(ref, {
          email: m.email,
          displayName,
          role: m.role,
          status: m.status,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(ref, {
          displayName,
          role: m.role,
          status: m.status,
          updatedAt: serverTimestamp(),
        });
      }
      changes += 1;
    }
  }

  if (changes > 0) {
    try {
      await batch.commit();
    } catch (error) {
      console.warn("Could not sync roster directory:", error);
    }
  }
}

export function projectFromDocument(id: string, d: DocumentData): Project {
  return {
    id,
    name: String(d.name ?? ""),
    campaignBrand: String(d.campaignBrand ?? ""),
    deliverableType: d.deliverableType as Project["deliverableType"],
    projectType: typeof d.projectType === "string" ? d.projectType as ProjectType : undefined,
    projectDetails: d.projectDetails && typeof d.projectDetails === "object" ? d.projectDetails as ProjectDetails : undefined,
    brief: String(d.brief ?? ""),
    dueDate: String(d.dueDate ?? ""),
    priority: d.priority as Project["priority"],
    stage: d.stage as ProjectStage,
    isSample: Boolean(d.isSample),
    version: typeof d.version === "number" ? d.version : 1,
    createdByUid: String(d.createdByUid ?? ""),
    createdByName: String(d.createdByName ?? ""),
    updatedByUid: String(d.updatedByUid ?? ""),
    updatedByName: String(d.updatedByName ?? ""),
    createdAt: toIsoString(d.createdAt),
    updatedAt: toIsoString(d.updatedAt),
    checklist: [],
    assetLinks: [],
    reviews: [],
  };
}

export function subscribeToWorkspaceProjects(
  workspaceId: WorkspaceId,
  onProjects: (projects: Project[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/projects`;
  const projectsQuery = query(
    collection(db, "workspaces", workspaceId, "projects"),
    orderBy("updatedAt", "desc"),
    limit(100)
  );

  let cancelled = false;

  const unsubscribe = onSnapshot(
    projectsQuery,
    async (snapshot) => {
      try {
        const baseProjects = snapshot.docs.map((row) => projectFromDocument(row.id, row.data()));

        const checklistLists = await Promise.all(
          baseProjects.map(async (proj) => {
            const cSnap = await getDocs(
              query(
                collection(
                  db,
                  "workspaces",
                  workspaceId,
                  "projects",
                  proj.id,
                  "checklistItems"
                ),
                orderBy("order", "asc"),
                limit(100)
              )
            );
            return cSnap.docs.map((itemDoc) => {
              const idata = itemDoc.data();
              return {
                id: itemDoc.id,
                label: String(idata.label ?? ""),
                completed: Boolean(idata.completed),
                order: typeof idata.order === "number" ? idata.order : 0,
                createdByUid: String(idata.createdByUid ?? ""),
                updatedByUid: String(idata.updatedByUid ?? ""),
                createdAt: toIsoString(idata.createdAt),
                updatedAt: toIsoString(idata.updatedAt),
              } satisfies ChecklistItem;
            });
          })
        );

        if (cancelled) return;

        const merged = baseProjects.map((proj, index) => ({
          ...proj,
          checklist: checklistLists[index] ?? [],
        }));
        onProjects(merged);
      } catch (err) {
        if (!cancelled) onError(toSafeFirestoreError(err, OperationType.LIST));
      }
    },
    (error) => {
      if (!cancelled) onError(toSafeFirestoreError(error, OperationType.LIST));
    }
  );

  return () => {
    cancelled = true;
    unsubscribe();
  };
}

export function subscribeToProjectSubcollections(
  workspaceId: WorkspaceId,
  projectId: string,
  callbacks: {
    onChecklist: (items: ChecklistItem[]) => void;
    onAssets: (assets: AssetLink[]) => void;
    onReviews: (reviews: ReviewEntry[]) => void;
    onError: (err: unknown) => void;
  }
): Unsubscribe {
  const checklistQuery = query(
    collection(db, "workspaces", workspaceId, "projects", projectId, "checklistItems"),
    orderBy("order", "asc"),
    limit(100)
  );
  const assetsQuery = query(
    collection(db, "workspaces", workspaceId, "projects", projectId, "assetLinks"),
    orderBy("createdAt", "desc"),
    limit(100)
  );
  const reviewsQuery = query(
    collection(db, "workspaces", workspaceId, "projects", projectId, "reviews"),
    orderBy("createdAt", "desc"),
    limit(100)
  );

  const unsubChecklist = onSnapshot(
    checklistQuery,
    (snap) => {
      const items: ChecklistItem[] = snap.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          label: String(d.label ?? ""),
          completed: Boolean(d.completed),
          order: typeof d.order === "number" ? d.order : 0,
          createdByUid: String(d.createdByUid ?? ""),
          updatedByUid: String(d.updatedByUid ?? ""),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      callbacks.onChecklist(items);
    },
    (err) => callbacks.onError(toSafeFirestoreError(err, OperationType.LIST))
  );

  const unsubAssets = onSnapshot(
    assetsQuery,
    (snap) => {
      const assets: AssetLink[] = snap.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          label: String(d.label ?? ""),
          url: String(d.url ?? ""),
          version: String(d.version ?? "v1.0"),
          addedAt: toIsoString(d.createdAt),
          createdByUid: String(d.createdByUid ?? ""),
          createdByName: String(d.createdByName ?? ""),
          proofFileId: String(d.proofFileId ?? ""),
          mimeType: String(d.mimeType ?? ""),
        };
      });
      callbacks.onAssets(assets);
    },
    (err) => callbacks.onError(toSafeFirestoreError(err, OperationType.LIST))
  );

  const unsubReviews = onSnapshot(
    reviewsQuery,
    (snap) => {
      const reviews: ReviewEntry[] = snap.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          action: d.action as ReviewActionType,
          author: String(d.authorName ?? d.authorEmail ?? "Workspace Reviewer"),
          authorUid: String(d.authorUid ?? ""),
          authorEmail: String(d.authorEmail ?? ""),
          note: String(d.note ?? ""),
          timestamp: toIsoString(d.createdAt),
        };
      });
      callbacks.onReviews(reviews);
    },
    (err) => callbacks.onError(toSafeFirestoreError(err, OperationType.LIST))
  );

  return () => {
    unsubChecklist();
    unsubAssets();
    unsubReviews();
  };
}

export async function createSharedProject(
  workspaceId: WorkspaceId,
  values: ProjectMetadataInput,
  actor: ActorIdentity
): Promise<string> {
  const projectId = makeSafeId("proj");
  const projectPath = `workspaces/${workspaceId}/projects/${projectId}`;
  const projectRef = doc(db, "workspaces", workspaceId, "projects", projectId);

  const resolvedProjectType = values.projectType ??
    (values.deliverableType === "Packaging" ? "Product Range & Packaging Design" :
      values.deliverableType === "Social" ? "Social Media & Paid Ads" :
      values.deliverableType === "Video" ? "Video & Motion Production" : "General Graphic Design");
  const projectDetails = values.projectDetails ?? {
    scopeType: "single_project" as const,
    selectedVariantIds: [],
    deliverables: [],
    objective: "",
    targetAudience: "",
    creativeDirection: "",
    informationNeeded: [],
    productFacts: {},
    packaging: {},
    catalogue: {},
    creativeFields: {},
  };
  const defaultLabels =
    resolvedProjectType === "Product Range & Packaging Design"
      ? [
          "Confirm selected product names and pack variants against current product packs",
          "Collect missing product facts and record the approved source for verification",
          "Confirm product photos, pack dimensions, dielines and packaging constraints",
          ...projectDetails.deliverables.map((item) => `Produce selected deliverable: ${item.replace(/_/g, " ")}`),
          "Run internal creative QA and prepare the selected outputs for management review",
        ]
      : [
          `Confirm the ${resolvedProjectType.toLowerCase()} brief, audience and required formats`,
          ...projectDetails.deliverables.map((item) => `Produce selected deliverable: ${item.replace(/_/g, " ")}`),
          "Internal design QA and final export check",
        ];

  try {
    const batch = writeBatch(db);
    batch.set(projectRef, {
      name: clampStr(values.name, 160),
      campaignBrand: clampStr(values.campaignBrand, 160),
      deliverableType: values.deliverableType,
      projectType: resolvedProjectType,
      projectDetails,
      brief: clampStr(values.brief, 20000),
      dueDate: values.dueDate.trim(),
      priority: values.priority,
      stage: values.stage,
      isSample: false,
      version: 1,
      createdByUid: actor.uid,
      createdByName: actor.displayName,
      updatedByUid: actor.uid,
      updatedByName: actor.displayName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    defaultLabels.forEach((label, index) => {
      const itemId = makeSafeId(`chk-${index + 1}`);
      const itemRef = doc(
        db,
        "workspaces",
        workspaceId,
        "projects",
        projectId,
        "checklistItems",
        itemId
      );
      batch.set(itemRef, {
        label: clampStr(label, 300),
        completed: false,
        order: index,
        createdByUid: actor.uid,
        updatedByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const actId = makeSafeId("act");
    const actRef = doc(db, "workspaces", workspaceId, "activityEvents", actId);
    batch.set(actRef, {
      eventType: "project_created" satisfies ActivityEventType,
      entityType: "project",
      entityId: projectId,
      entityTitle: clampStr(values.name, 160),
      projectId,
      summary: clampStr(
        `Created project "${values.name}" (${values.deliverableType}) due ${values.dueDate}`,
        500
      ),
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorEmail: actor.email,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return projectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, projectPath);
  }
}

export async function updateSharedProjectMetadata(
  workspaceId: WorkspaceId,
  projectId: string,
  expectedVersion: number,
  values: ProjectMetadataInput,
  actor: ActorIdentity
): Promise<void> {
  const projectPath = `workspaces/${workspaceId}/projects/${projectId}`;
  const projectRef = doc(db, "workspaces", workspaceId, "projects", projectId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(projectRef);
      if (!snap.exists()) {
        throw new Error("Project no longer exists.");
      }
      const data = snap.data();
      const latestVersion = typeof data.version === "number" ? data.version : 1;
      if (latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(data.updatedByName ?? "another teammate")
        );
      }

      tx.update(projectRef, {
        name: clampStr(values.name, 160),
        campaignBrand: clampStr(values.campaignBrand, 160),
        deliverableType: values.deliverableType,
        projectType: values.projectType ?? (
          values.deliverableType === "Packaging" ? "Product Range & Packaging Design" :
          values.deliverableType === "Social" ? "Social Media & Paid Ads" :
          values.deliverableType === "Video" ? "Video & Motion Production" : "General Graphic Design"
        ),
        projectDetails: values.projectDetails ?? {
          scopeType: "single_project",
          selectedVariantIds: [],
          deliverables: [],
          objective: "",
          targetAudience: "",
          creativeDirection: "",
          informationNeeded: [],
          productFacts: {},
          packaging: {},
          catalogue: {},
          creativeFields: {},
        },
        brief: clampStr(values.brief, 20000),
        dueDate: values.dueDate.trim(),
        priority: values.priority,
        stage: values.stage,
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "project_updated" satisfies ActivityEventType,
        entityType: "project",
        entityId: projectId,
        entityTitle: clampStr(values.name, 160),
        projectId,
        summary: clampStr(
          `Updated project details (stage: ${values.stage}, due: ${values.dueDate.trim()})`,
          500
        ),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, projectPath);
  }
}

export async function updateSharedProjectStage(
  workspaceId: WorkspaceId,
  projectId: string,
  expectedVersion: number,
  nextStage: ProjectStage,
  actor: ActorIdentity
): Promise<void> {
  const projectPath = `workspaces/${workspaceId}/projects/${projectId}`;
  const projectRef = doc(db, "workspaces", workspaceId, "projects", projectId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(projectRef);
      if (!snap.exists()) {
        throw new Error("Project no longer exists.");
      }
      const data = snap.data();
      const latestVersion = typeof data.version === "number" ? data.version : 1;
      if (latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(data.updatedByName ?? "another teammate")
        );
      }

      tx.update(projectRef, {
        stage: nextStage,
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "project_stage_changed" satisfies ActivityEventType,
        entityType: "project",
        entityId: projectId,
        entityTitle: clampStr(String(data.name ?? "Project"), 160) || "Project",
        projectId,
        summary: clampStr(`Moved project stage to ${nextStage}`, 500),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, projectPath);
  }
}

export async function appendToSharedProjectBrief(
  workspaceId: WorkspaceId,
  projectId: string,
  addition: string,
  actor: ActorIdentity
): Promise<void> {
  const projectPath = `workspaces/${workspaceId}/projects/${projectId}`;
  const projectRef = doc(db, "workspaces", workspaceId, "projects", projectId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(projectRef);
      if (!snap.exists()) {
        throw new Error("Project no longer exists.");
      }
      const data = snap.data();
      const latestBrief = typeof data.brief === "string" ? data.brief.trim() : "";
      const latestVersion = typeof data.version === "number" ? data.version : 1;
      const separator = latestBrief ? "\n\n---\n\n" : "";
      const nextBrief = clampStr(`${latestBrief}${separator}${addition.trim()}`, 20000);

      tx.update(projectRef, {
        brief: nextBrief,
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, projectPath);
  }
}

export async function replaceSharedProjectBrief(
  workspaceId: WorkspaceId,
  projectId: string,
  newBrief: string,
  actor: ActorIdentity
): Promise<void> {
  const projectPath = `workspaces/${workspaceId}/projects/${projectId}`;
  const projectRef = doc(db, "workspaces", workspaceId, "projects", projectId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(projectRef);
      if (!snap.exists()) {
        throw new Error("Project no longer exists.");
      }
      const data = snap.data();
      const latestVersion = typeof data.version === "number" ? data.version : 1;

      tx.update(projectRef, {
        brief: clampStr(newBrief, 20000),
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, projectPath);
  }
}

async function deleteBatchedCollectionQuery(
  buildQuery: () => ReturnType<typeof query>
): Promise<void> {
  while (true) {
    const snap = await getDocs(buildQuery());
    if (snap.empty) break;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (snap.size < 200) break;
  }
}

export async function deleteSharedProject(
  workspaceId: WorkspaceId,
  projectId: string,
  actor?: ActorIdentity
): Promise<void> {
  const projectPath = `workspaces/${workspaceId}/projects/${projectId}`;
  const projectRef = doc(db, "workspaces", workspaceId, "projects", projectId);

  const effectiveActor: ActorIdentity | null =
    actor ??
    (auth.currentUser?.uid && auth.currentUser?.email
      ? {
          uid: auth.currentUser.uid,
          email: auth.currentUser.email.trim().toLowerCase(),
          displayName:
            clampStr(
              auth.currentUser.displayName || auth.currentUser.email,
              120
            ) || auth.currentUser.email,
        }
      : null);

  try {
    const projectSnap = await getDoc(projectRef);
    if (!projectSnap.exists()) {
      return;
    }
    const projectName = String(projectSnap.data().name ?? "Project");

    // 1. Preserve operational tasks by cleanly unlinking them from the deleted project
    if (effectiveActor) {
      while (true) {
        const taskSnap = await getDocs(
          query(
            collection(db, "workspaces", workspaceId, "tasks"),
            where("projectId", "==", projectId),
            limit(200)
          )
        );
        if (taskSnap.empty) break;
        const unlinkBatch = writeBatch(db);
        taskSnap.docs.forEach((taskDoc) => {
          const prev = taskDoc.data();
          const prevVersion = typeof prev.version === "number" ? prev.version : 1;
          unlinkBatch.update(taskDoc.ref, {
            projectId: "",
            projectName: "",
            version: prevVersion + 1,
            updatedByUid: effectiveActor.uid,
            updatedByName: effectiveActor.displayName,
            updatedAt: serverTimestamp(),
          });
        });
        await unlinkBatch.commit();
        if (taskSnap.size < 200) break;
      }
    }

    // 2. Delete mutable child subcollections and project-bound Phase 03/04 records
    await deleteBatchedCollectionQuery(() =>
      query(
        collection(db, "workspaces", workspaceId, "projects", projectId, "checklistItems"),
        limit(200)
      )
    );
    await deleteBatchedCollectionQuery(() =>
      query(
        collection(db, "workspaces", workspaceId, "projects", projectId, "assetLinks"),
        limit(200)
      )
    );
    await deleteBatchedCollectionQuery(() =>
      query(
        collection(db, "workspaces", workspaceId, "creativeDeliverables"),
        where("projectId", "==", projectId),
        limit(200)
      )
    );
    await deleteBatchedCollectionQuery(() =>
      query(
        collection(db, "workspaces", workspaceId, "productionSpecs"),
        where("projectId", "==", projectId),
        limit(200)
      )
    );

    // 3. Atomically delete immutable review/version/proof records together with the parent project
    //    so Firestore rules (!existsAfter(project)) remain satisfied and partial orphan deletes cannot occur.
    const [reviewsSnap, versionsSnap, versionReviewsSnap, proofFilesSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, "workspaces", workspaceId, "projects", projectId, "reviews"),
          limit(400)
        )
      ),
      getDocs(
        query(
          collection(db, "workspaces", workspaceId, "deliverableVersions"),
          where("projectId", "==", projectId),
          limit(400)
        )
      ),
      getDocs(
        query(
          collection(db, "workspaces", workspaceId, "versionReviews"),
          where("projectId", "==", projectId),
          limit(400)
        )
      ),
      getDocs(
        query(
          collection(db, "workspaces", workspaceId, "proofFiles"),
          where("projectId", "==", projectId),
          limit(400)
        )
      ),
    ]);

    const totalAtomicDeletes =
      reviewsSnap.size +
      versionsSnap.size +
      versionReviewsSnap.size +
      proofFilesSnap.size +
      1 +
      (effectiveActor ? 1 : 0);

    if (totalAtomicDeletes > 450) {
      throw new Error(
        "This project has too many immutable review or proof records to delete in one atomic batch."
      );
    }

    const finalBatch = writeBatch(db);
    reviewsSnap.docs.forEach((d) => finalBatch.delete(d.ref));
    versionsSnap.docs.forEach((d) => finalBatch.delete(d.ref));
    versionReviewsSnap.docs.forEach((d) => finalBatch.delete(d.ref));
    proofFilesSnap.docs.forEach((d) => finalBatch.delete(d.ref));
    finalBatch.delete(projectRef);

    if (effectiveActor) {
      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      finalBatch.set(actRef, {
        eventType: "project_deleted" satisfies ActivityEventType,
        entityType: "project",
        entityId: projectId,
        entityTitle: clampStr(projectName, 160) || "Project",
        projectId: "",
        summary: clampStr(
          `Owner deleted project "${projectName}" (preserved operational tasks)`,
          500
        ),
        actorUid: effectiveActor.uid,
        actorName: effectiveActor.displayName,
        actorEmail: effectiveActor.email,
        createdAt: serverTimestamp(),
      });
    }

    await finalBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, projectPath);
  }
}

export async function toggleSharedChecklistItem(
  workspaceId: WorkspaceId,
  projectId: string,
  itemId: string,
  nextCompleted: boolean,
  actor: ActorIdentity
): Promise<void> {
  const path = `workspaces/${workspaceId}/projects/${projectId}/checklistItems/${itemId}`;
  const ref = doc(db, "workspaces", workspaceId, "projects", projectId, "checklistItems", itemId);
  try {
    await updateDoc(ref, {
      completed: nextCompleted,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addSharedChecklistItem(
  workspaceId: WorkspaceId,
  projectId: string,
  label: string,
  order: number,
  actor: ActorIdentity
): Promise<void> {
  const trimmed = clampStr(label, 300);
  if (!trimmed) return;
  const itemId = makeSafeId("chk");
  const path = `workspaces/${workspaceId}/projects/${projectId}/checklistItems/${itemId}`;
  const ref = doc(db, "workspaces", workspaceId, "projects", projectId, "checklistItems", itemId);
  try {
    await setDoc(ref, {
      label: trimmed,
      completed: false,
      order: Math.max(0, Math.min(10000, Math.floor(order))),
      createdByUid: actor.uid,
      updatedByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeSharedChecklistItem(
  workspaceId: WorkspaceId,
  projectId: string,
  itemId: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/projects/${projectId}/checklistItems/${itemId}`;
  try {
    await deleteDoc(
      doc(db, "workspaces", workspaceId, "projects", projectId, "checklistItems", itemId)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function writeProjectImageAsset(
  writer: { set: (ref: DocumentReference, data: DocumentData) => unknown },
  workspaceId: WorkspaceId,
  projectId: string,
  assetId: string,
  proofFileId: string,
  label: string,
  version: string,
  proof: PreparedProofPayload,
  actor: ActorIdentity
) {
  writer.set(doc(db, "workspaces", workspaceId, "proofFiles", proofFileId), {
    projectId, deliverableId: "", fileName: clampStr(proof.fileName, 180),
    mimeType: proof.mimeType, sizeBytes: proof.sizeBytes, contentBase64: proof.contentBase64,
    uploadedByUid: actor.uid, uploadedByName: actor.displayName, createdAt: serverTimestamp(),
  });
  writer.set(doc(db, "workspaces", workspaceId, "projects", projectId, "assetLinks", assetId), {
    label, url: "https://surasa.local/proof", version, proofFileId, mimeType: proof.mimeType,
    createdByUid: actor.uid, createdByName: actor.displayName, createdAt: serverTimestamp(),
  });
}

export async function addSharedAssetLink(
  workspaceId: WorkspaceId,
  projectId: string,
  input: {
    label: string;
    url?: string;
    version: string;
    proof?: PreparedProofPayload | null;
  },
  actor: ActorIdentity
): Promise<void> {
  const label = clampStr(input.label, 160);
  const version = clampStr(input.version || "v1.0", 40) || "v1.0";
  if (!label) {
    throw new Error("Asset label is required.");
  }

  const safeUrl = input.proof ? null : normalizeSafeHttpUrl(input.url ?? "");
  if (!input.proof && !safeUrl) {
    throw new Error("Provide a valid http:// or https:// URL or upload a compressed image asset.");
  }

  const assetId = makeSafeId("asset");
  const path = `workspaces/${workspaceId}/projects/${projectId}/assetLinks/${assetId}`;
  try {
    const batch = writeBatch(db);
    if (input.proof) {
      writeProjectImageAsset(batch, workspaceId, projectId, assetId, makeSafeId("prf"), label, version, input.proof, actor);
    } else {
      batch.set(doc(db, "workspaces", workspaceId, "projects", projectId, "assetLinks", assetId), {
        label, url: safeUrl, version, createdByUid: actor.uid,
        createdByName: actor.displayName, createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeSharedAssetLink(
  workspaceId: WorkspaceId,
  projectId: string,
  assetId: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/projects/${projectId}/assetLinks/${assetId}`;
  try {
    await deleteDoc(
      doc(db, "workspaces", workspaceId, "projects", projectId, "assetLinks", assetId)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordSharedReview(
  workspaceId: WorkspaceId,
  projectId: string,
  expectedVersion: number,
  input: { action: ReviewActionType; note: string },
  actor: ActorIdentity
): Promise<void> {
  const reviewId = makeSafeId("rev");
  const reviewPath = `workspaces/${workspaceId}/projects/${projectId}/reviews/${reviewId}`;
  const projectRef = doc(db, "workspaces", workspaceId, "projects", projectId);
  const reviewRef = doc(db, "workspaces", workspaceId, "projects", projectId, "reviews", reviewId);
  const noteText = clampStr(
    input.note || (input.action === "Approve" ? "Approved for next production step." : ""),
    4000
  );

  try {
    if (input.action === "Comment") {
      const batch = writeBatch(db);
      batch.set(reviewRef, {
        action: "Comment",
        authorUid: actor.uid,
        authorName: actor.displayName,
        authorEmail: actor.email,
        note: noteText,
        createdAt: serverTimestamp(),
      });
      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      batch.set(actRef, {
        eventType: "review_recorded" satisfies ActivityEventType,
        entityType: "project",
        entityId: projectId,
        entityTitle: "Project Review",
        projectId,
        summary: clampStr(`Comment posted on project review`, 500),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }

    const nextStage: ProjectStage =
      input.action === "Approve" ? "Approved" : "Changes Requested";

    await runTransaction(db, async (tx) => {
      const projSnap = await tx.get(projectRef);
      if (!projSnap.exists()) {
        throw new Error("Project no longer exists.");
      }
      const data = projSnap.data();
      const latestVersion = typeof data.version === "number" ? data.version : 1;
      if (latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(data.updatedByName ?? "another teammate")
        );
      }

      tx.update(projectRef, {
        stage: nextStage,
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      tx.set(reviewRef, {
        action: input.action,
        authorUid: actor.uid,
        authorName: actor.displayName,
        authorEmail: actor.email,
        note: noteText,
        createdAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "review_recorded" satisfies ActivityEventType,
        entityType: "project",
        entityId: projectId,
        entityTitle: clampStr(String(data.name ?? "Project"), 160) || "Project",
        projectId,
        summary: clampStr(
          `${input.action} recorded — stage moved to ${nextStage}`,
          500
        ),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reviewPath);
  }
}

export async function importProjectsToWorkspace(
  workspaceId: WorkspaceId,
  previewItems: ImportPreviewItem[],
  actor: ActorIdentity
): Promise<{ created: number; updated: number; skipped: number }> {
  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of previewItems) {
    if (item.action === "skip") {
      skipped += 1;
      continue;
    }

    const project = item.project;
    const projectRef = doc(db, "workspaces", workspaceId, "projects", project.id);
    const projectPath = `workspaces/${workspaceId}/projects/${project.id}`;

    try {
      const outcome = await runTransaction(db, async (tx) => {
        const snap = await tx.get(projectRef);
        if (snap.exists() && item.status === "new") {
          // Concurrent import created it first — do not duplicate or overwrite
          return "skipped" as const;
        }

        if (!snap.exists()) {
          tx.set(projectRef, {
            name: clampStr(project.name, 160),
            campaignBrand: clampStr(project.campaignBrand, 160),
            deliverableType: project.deliverableType,
            projectType: project.projectType ?? (
              project.deliverableType === "Packaging" ? "Product Range & Packaging Design" :
              project.deliverableType === "Social" ? "Social Media & Paid Ads" :
              project.deliverableType === "Video" ? "Video & Motion Production" : "General Graphic Design"
            ),
            projectDetails: project.projectDetails ?? {
              scopeType: "single_project",
              selectedVariantIds: [],
              deliverables: [],
              objective: "",
              targetAudience: "",
              creativeDirection: "",
              informationNeeded: [],
              productFacts: {},
              packaging: {},
              catalogue: {},
              creativeFields: {},
            },
            brief: clampStr(project.brief, 20000),
            dueDate: project.dueDate,
            priority: project.priority,
            stage: project.stage,
            isSample: Boolean(project.isSample),
            version: 1,
            createdByUid: actor.uid,
            createdByName: actor.displayName,
            updatedByUid: actor.uid,
            updatedByName: actor.displayName,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          project.checklist.forEach((chk, idx) => {
            const cRef = doc(
              db,
              "workspaces",
              workspaceId,
              "projects",
              project.id,
              "checklistItems",
              chk.id
            );
            tx.set(cRef, {
              label: clampStr(chk.label, 300),
              completed: Boolean(chk.completed),
              order: idx,
              createdByUid: actor.uid,
              updatedByUid: actor.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });

          project.assetLinks.forEach((asset) => {
            const safeUrl = normalizeSafeHttpUrl(asset.url);
            if (!safeUrl) return;
            const aRef = doc(
              db,
              "workspaces",
              workspaceId,
              "projects",
              project.id,
              "assetLinks",
              asset.id
            );
            tx.set(aRef, {
              label: clampStr(asset.label, 160),
              url: safeUrl,
              version: clampStr(asset.version || "v1.0", 40),
              createdByUid: actor.uid,
              createdByName: actor.displayName,
              createdAt: serverTimestamp(),
            });
          });

          project.reviews.forEach((rev) => {
            const rRef = doc(
              db,
              "workspaces",
              workspaceId,
              "projects",
              project.id,
              "reviews",
              rev.id
            );
            const matchesStage =
              (rev.action === "Approve" && project.stage === "Approved") ||
              (rev.action === "Request Changes" && project.stage === "Changes Requested") ||
              rev.action === "Comment";
            const safeAction: ReviewActionType = matchesStage ? rev.action : "Comment";
            const notePrefix = matchesStage ? "" : `[Historical ${rev.action}] `;
            tx.set(rRef, {
              action: safeAction,
              authorUid: actor.uid,
              authorName: clampStr(`${rev.author} (Imported)`, 120),
              authorEmail: actor.email,
              note: clampStr(`${notePrefix}${rev.note}`, 4000),
              createdAt: serverTimestamp(),
            });
          });

          return "created" as const;
        }

        // Explicit overwrite of colliding ID
        const existingData = snap.data();
        const nextVersion =
          (typeof existingData.version === "number" ? existingData.version : 1) + 1;
        tx.update(projectRef, {
          name: clampStr(project.name, 160),
          campaignBrand: clampStr(project.campaignBrand, 160),
          deliverableType: project.deliverableType,
          projectType: project.projectType ?? (
            project.deliverableType === "Packaging" ? "Product Range & Packaging Design" :
            project.deliverableType === "Social" ? "Social Media & Paid Ads" :
            project.deliverableType === "Video" ? "Video & Motion Production" : "General Graphic Design"
          ),
          projectDetails: project.projectDetails ?? {
            scopeType: "single_project",
            selectedVariantIds: [],
            deliverables: [],
            objective: "",
            targetAudience: "",
            creativeDirection: "",
            informationNeeded: [],
            productFacts: {},
            packaging: {},
            catalogue: {},
            creativeFields: {},
          },
          brief: clampStr(project.brief, 20000),
          dueDate: project.dueDate,
          priority: project.priority,
          stage: project.stage,
          version: nextVersion,
          updatedByUid: actor.uid,
          updatedByName: actor.displayName,
          updatedAt: serverTimestamp(),
        });
        return "updated" as const;
      });

      if (outcome === "created") created += 1;
      else if (outcome === "updated") updated += 1;
      else skipped += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, projectPath);
    }
  }

  return { created, updated, skipped };
}

export async function seedIsolatedDemoWorkspace(actor: ActorIdentity): Promise<void> {
  const demoWsRef = doc(db, "workspaces", "surasa-demo");
  const demoPath = "workspaces/surasa-demo";

  try {
    await runTransaction(db, async (tx) => {
      const wsSnap = await tx.get(demoWsRef);
      if (!wsSnap.exists()) {
        tx.set(demoWsRef, {
          name: "Surasa Demo Sandbox (Isolated)",
          ownerCount: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    // Clear existing demo projects first for clean deterministic reset
    const existingDemoProjects = await getDocs(
      query(collection(db, "workspaces", "surasa-demo", "projects"), limit(100))
    );
    for (const pDoc of existingDemoProjects.docs) {
      await deleteSharedProject("surasa-demo", pDoc.id, actor);
    }

    const demoPreviewItems: ImportPreviewItem[] = SEED_PROJECTS.map((project) => ({
      project: { ...project, isSample: true },
      status: "new",
      action: "overwrite",
    }));

    await importProjectsToWorkspace("surasa-demo", demoPreviewItems, actor);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, demoPath);
  }
}

