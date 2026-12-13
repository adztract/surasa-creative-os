import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import {
  OperationType,
  StaleEditError,
  db,
  handleFirestoreError,
  toSafeFirestoreError,
} from "../firebase";
import type {
  ActivityEventType,
  CreativeDeliverable,
  CreativeDeliverableStatus,
  CreativeDiscipline,
  DeliverableVersion,
  LabelCopyStatus,
  Priority,
  ProductionColorMode,
  ProductionSpec,
  ProofFileRecord,
  ProofMimeType,
  VersionDecisionType,
  VersionReview,
  VersionSourceKind,
  WorkspaceId,
} from "../types";
import { isValidDateOnly } from "../utils/colomboTime";
import {
  MAX_FIRESTORE_PROOF_BASE64_CHARS,
  validateProofFileMeta,
} from "../utils/preflightQa";
import { normalizeSafeHttpUrl } from "../utils/url";
import { compressAndValidateImageFile } from "../utils/imageCompressor";
import type { ActorIdentity } from "./workspaceDb";

const EMAIL_PATTERN = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export interface CreativeDeliverableInput {
  projectId: string;
  projectName: string;
  category: CreativeDiscipline;
  workflowPreset: string;
  title: string;
  brief: string;
  ownerEmail: string;
  ownerName: string;
  targetDate: string;
  milestoneDate: string;
  priority: Priority;
  status: CreativeDeliverableStatus;
}

export interface ProductionSpecInput {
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
}

export interface PreparedProofPayload {
  fileName: string;
  mimeType: ProofMimeType;
  sizeBytes: number;
  contentBase64: string;
}

export interface DeliverableVersionInput {
  projectId: string;
  projectName: string;
  deliverableId: string;
  deliverableTitle: string;
  specId: string;
  versionTag: string;
  externalUrl: string;
  submissionNote: string;
  specSummarySnapshot: string;
  proof?: PreparedProofPayload | null;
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

export async function readAndValidateProofFile(
  file: File
): Promise<PreparedProofPayload> {
  const mime = file.type.trim().toLowerCase();
  if (["image/png", "image/jpeg", "image/webp"].includes(mime)) {
    const compressed = await compressAndValidateImageFile(file);
    return {
      fileName: compressed.fileName,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      contentBase64: compressed.contentBase64,
    };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const check = validateProofFileMeta({
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: bytes.byteLength,
    headerBytes: bytes.slice(0, 16),
  });
  if (!check.ok) {
    throw new Error(check.error);
  }

  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const contentBase64 = btoa(binary);
  if (contentBase64.length > MAX_FIRESTORE_PROOF_BASE64_CHARS) {
    throw new Error(
      "Encoded proof exceeds Firestore document limit. Submit a Versioned HTTPS Link instead."
    );
  }

  return {
    fileName: check.safeFileName,
    mimeType: check.mimeType,
    sizeBytes: bytes.byteLength,
    contentBase64,
  };
}

export function base64ToSafeBlob(
  contentBase64: string,
  mimeType: ProofMimeType
): Blob {
  const clean = contentBase64.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function triggerSafeProofDownload(record: ProofFileRecord): void {
  const check = validateProofFileMeta({
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
  });
  if (!check.ok) {
    throw new Error(check.error);
  }
  const blob = base64ToSafeBlob(record.contentBase64, check.mimeType);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = check.safeFileName;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
}

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------
export function subscribeToCreativeDeliverables(
  workspaceId: WorkspaceId,
  onDeliverables: (items: CreativeDeliverable[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/creativeDeliverables`;
  const q = query(
    collection(db, "workspaces", workspaceId, "creativeDeliverables"),
    orderBy("updatedAt", "desc"),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CreativeDeliverable[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          projectId: String(d.projectId ?? ""),
          projectName: String(d.projectName ?? ""),
          category: d.category as CreativeDiscipline,
          workflowPreset: String(d.workflowPreset ?? "static_design"),
          title: String(d.title ?? ""),
          brief: String(d.brief ?? ""),
          ownerEmail: String(d.ownerEmail ?? ""),
          ownerName: String(d.ownerName ?? ""),
          targetDate: String(d.targetDate ?? ""),
          milestoneDate: String(d.milestoneDate ?? ""),
          priority: (d.priority as Priority) || "Medium",
          status: (d.status as CreativeDeliverableStatus) || "Briefing",
          version: typeof d.version === "number" ? d.version : 1,
          createdByUid: String(d.createdByUid ?? ""),
          createdByName: String(d.createdByName ?? ""),
          updatedByUid: String(d.updatedByUid ?? ""),
          updatedByName: String(d.updatedByName ?? ""),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      onDeliverables(list);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via callback
      }
    }
  );
}

export function subscribeToProductionSpecs(
  workspaceId: WorkspaceId,
  onSpecs: (items: ProductionSpec[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/productionSpecs`;
  const q = query(
    collection(db, "workspaces", workspaceId, "productionSpecs"),
    orderBy("updatedAt", "desc"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ProductionSpec[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          projectId: String(d.projectId ?? ""),
          projectName: String(d.projectName ?? ""),
          deliverableId: String(d.deliverableId ?? ""),
          deliverableTitle: String(d.deliverableTitle ?? ""),
          dimensions: String(d.dimensions ?? ""),
          bleed: String(d.bleed ?? ""),
          colorMode: (d.colorMode as ProductionColorMode) || "CMYK",
          substrateFinish: String(d.substrateFinish ?? ""),
          vendorNotes: String(d.vendorNotes ?? ""),
          labelCopyStatus: (d.labelCopyStatus as LabelCopyStatus) || "Placeholder Only",
          labelPlaceholdersNote: String(d.labelPlaceholdersNote ?? ""),
          bleedVerified: Boolean(d.bleedVerified),
          cmykVerified: Boolean(d.cmykVerified),
          fontsOutlined: Boolean(d.fontsOutlined),
          barcodeQuietZone: Boolean(d.barcodeQuietZone),
          foodLabelPlaceholdersOnly:
            d.foodLabelPlaceholdersOnly === undefined ? true : Boolean(d.foodLabelPlaceholdersOnly),
          version: typeof d.version === "number" ? d.version : 1,
          createdByUid: String(d.createdByUid ?? ""),
          createdByName: String(d.createdByName ?? ""),
          updatedByUid: String(d.updatedByUid ?? ""),
          updatedByName: String(d.updatedByName ?? ""),
          createdAt: toIsoString(d.createdAt),
          updatedAt: toIsoString(d.updatedAt),
        };
      });
      onSpecs(list);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via callback
      }
    }
  );
}

export function subscribeToDeliverableVersions(
  workspaceId: WorkspaceId,
  onVersions: (items: DeliverableVersion[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/deliverableVersions`;
  const q = query(
    collection(db, "workspaces", workspaceId, "deliverableVersions"),
    orderBy("createdAt", "desc"),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: DeliverableVersion[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          projectId: String(d.projectId ?? ""),
          projectName: String(d.projectName ?? ""),
          deliverableId: String(d.deliverableId ?? ""),
          deliverableTitle: String(d.deliverableTitle ?? ""),
          specId: String(d.specId ?? ""),
          versionTag: String(d.versionTag ?? "v1.0"),
          sourceKind: (d.sourceKind as VersionSourceKind) || "https_link",
          externalUrl: String(d.externalUrl ?? ""),
          proofFileId: String(d.proofFileId ?? ""),
          proofFileName: String(d.proofFileName ?? ""),
          proofMimeType: (d.proofMimeType as ProofMimeType | "") || "",
          proofSizeBytes: typeof d.proofSizeBytes === "number" ? d.proofSizeBytes : 0,
          submissionNote: String(d.submissionNote ?? ""),
          specSummarySnapshot: String(d.specSummarySnapshot ?? ""),
          submittedByUid: String(d.submittedByUid ?? ""),
          submittedByName: String(d.submittedByName ?? ""),
          submittedByEmail: String(d.submittedByEmail ?? ""),
          createdAt: toIsoString(d.createdAt),
        };
      });
      onVersions(list);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via callback
      }
    }
  );
}

export function subscribeToVersionReviews(
  workspaceId: WorkspaceId,
  onReviews: (items: VersionReview[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `workspaces/${workspaceId}/versionReviews`;
  const q = query(
    collection(db, "workspaces", workspaceId, "versionReviews"),
    orderBy("createdAt", "desc"),
    limit(250)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: VersionReview[] = snapshot.docs.map((dSnap) => {
        const d = dSnap.data();
        return {
          id: dSnap.id,
          versionId: String(d.versionId ?? ""),
          projectId: String(d.projectId ?? ""),
          deliverableId: String(d.deliverableId ?? ""),
          versionTag: String(d.versionTag ?? ""),
          decision: d.decision as VersionDecisionType,
          note: String(d.note ?? ""),
          reviewerUid: String(d.reviewerUid ?? ""),
          reviewerName: String(d.reviewerName ?? ""),
          reviewerEmail: String(d.reviewerEmail ?? ""),
          createdAt: toIsoString(d.createdAt),
        };
      });
      onReviews(list);
    },
    (err) => {
      onError(toSafeFirestoreError(err, OperationType.LIST));
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        // Surfaced via callback
      }
    }
  );
}

export async function fetchProofFile(
  workspaceId: WorkspaceId,
  proofFileId: string
): Promise<ProofFileRecord> {
  if (!SAFE_ID_PATTERN.test(proofFileId)) {
    throw new Error("Invalid proof file ID.");
  }
  const path = `workspaces/${workspaceId}/proofFiles/${proofFileId}`;
  try {
    const snap = await getDoc(doc(db, "workspaces", workspaceId, "proofFiles", proofFileId));
    if (!snap.exists()) {
      throw new Error("Private proof payload could not be found.");
    }
    const d = snap.data();
    return {
      id: snap.id,
      projectId: String(d.projectId ?? ""),
      deliverableId: String(d.deliverableId ?? ""),
      fileName: String(d.fileName ?? "proof"),
      mimeType: d.mimeType as ProofMimeType,
      sizeBytes: typeof d.sizeBytes === "number" ? d.sizeBytes : 0,
      contentBase64: String(d.contentBase64 ?? ""),
      uploadedByUid: String(d.uploadedByUid ?? ""),
      uploadedByName: String(d.uploadedByName ?? ""),
      createdAt: toIsoString(d.createdAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ---------------------------------------------------------------------------
// Phase 03: Creative Deliverables Mutations
// ---------------------------------------------------------------------------
function validateDeliverableInput(input: CreativeDeliverableInput): void {
  if (!SAFE_ID_PATTERN.test(input.projectId.trim())) {
    throw new Error("Select a linked project for this creative deliverable.");
  }
  if (!clampStr(input.title, 160)) {
    throw new Error("Deliverable title is required.");
  }
  const email = input.ownerEmail.trim().toLowerCase();
  if (email && !EMAIL_PATTERN.test(email)) {
    throw new Error("Deliverable owner must be a valid teammate email or unassigned.");
  }
  if (input.targetDate.trim() && !isValidDateOnly(input.targetDate.trim())) {
    throw new Error("Target date must use YYYY-MM-DD format.");
  }
  if (input.milestoneDate.trim() && !isValidDateOnly(input.milestoneDate.trim())) {
    throw new Error("Milestone date must use YYYY-MM-DD format.");
  }
}

export async function createCreativeDeliverable(
  workspaceId: WorkspaceId,
  input: CreativeDeliverableInput,
  actor: ActorIdentity
): Promise<string> {
  validateDeliverableInput(input);
  const deliverableId = makeSafeId("deliv");
  const path = `workspaces/${workspaceId}/creativeDeliverables/${deliverableId}`;
  const ref = doc(db, "workspaces", workspaceId, "creativeDeliverables", deliverableId);

  const title = clampStr(input.title, 160);
  const projectId = clampStr(input.projectId, 128);
  const projectName = clampStr(input.projectName, 160) || "Project";
  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  const ownerName = ownerEmail ? clampStr(input.ownerName || ownerEmail, 120) : "";

  try {
    const batch = writeBatch(db);
    batch.set(ref, {
      projectId,
      projectName,
      category: input.category,
      workflowPreset: clampStr(input.workflowPreset, 80) || "static_design",
      title,
      brief: clampStr(input.brief, 12000),
      ownerEmail,
      ownerName,
      targetDate: input.targetDate.trim(),
      milestoneDate: input.milestoneDate.trim(),
      priority: input.priority,
      status: input.status,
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
      eventType: "deliverable_created" satisfies ActivityEventType,
      entityType: "deliverable",
      entityId: deliverableId,
      entityTitle: title,
      projectId,
      summary: clampStr(
        `Created ${input.category} deliverable "${title}" on ${projectName}`,
        500
      ),
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorEmail: actor.email,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return deliverableId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCreativeDeliverable(
  workspaceId: WorkspaceId,
  deliverableId: string,
  expectedVersion: number,
  input: CreativeDeliverableInput,
  actor: ActorIdentity
): Promise<void> {
  validateDeliverableInput(input);
  const path = `workspaces/${workspaceId}/creativeDeliverables/${deliverableId}`;
  const ref = doc(db, "workspaces", workspaceId, "creativeDeliverables", deliverableId);

  const title = clampStr(input.title, 160);
  const projectId = clampStr(input.projectId, 128);
  const projectName = clampStr(input.projectName, 160) || "Project";
  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  const ownerName = ownerEmail ? clampStr(input.ownerName || ownerEmail, 120) : "";

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error("Creative deliverable no longer exists.");
      }
      const prev = snap.data();
      const latestVersion = typeof prev.version === "number" ? prev.version : 1;
      if (latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(prev.updatedByName ?? "another teammate")
        );
      }

      tx.update(ref, {
        projectId,
        projectName,
        category: input.category,
        workflowPreset: clampStr(input.workflowPreset, 80) || "static_design",
        title,
        brief: clampStr(input.brief, 12000),
        ownerEmail,
        ownerName,
        targetDate: input.targetDate.trim(),
        milestoneDate: input.milestoneDate.trim(),
        priority: input.priority,
        status: input.status,
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "deliverable_updated" satisfies ActivityEventType,
        entityType: "deliverable",
        entityId: deliverableId,
        entityTitle: title,
        projectId,
        summary: clampStr(
          `Updated deliverable "${title}" (${input.status}) on ${projectName}`,
          500
        ),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCreativeDeliverable(
  workspaceId: WorkspaceId,
  deliverableId: string
): Promise<void> {
  const path = `workspaces/${workspaceId}/creativeDeliverables/${deliverableId}`;
  try {
    await deleteDoc(doc(db, "workspaces", workspaceId, "creativeDeliverables", deliverableId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateCreativeDeliverableBrief(
  workspaceId: WorkspaceId,
  deliverableId: string,
  newBrief: string,
  actor: ActorIdentity
): Promise<void> {
  const path = `workspaces/${workspaceId}/creativeDeliverables/${deliverableId}`;
  const ref = doc(db, "workspaces", workspaceId, "creativeDeliverables", deliverableId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error("Creative deliverable no longer exists.");
      }
      const prev = snap.data();
      const latestVersion = typeof prev.version === "number" ? prev.version : 1;
      const title = clampStr(String(prev.title ?? "Deliverable"), 160) || "Deliverable";
      const projectId = String(prev.projectId ?? "");

      tx.update(ref, {
        brief: clampStr(newBrief, 12000),
        version: latestVersion + 1,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "deliverable_updated" satisfies ActivityEventType,
        entityType: "deliverable",
        entityId: deliverableId,
        entityTitle: title,
        projectId,
        summary: clampStr(`Updated deliverable brief via AI Studio for "${title}"`, 500),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Phase 04: Packaging & Print Production Specs, Immutable Versions & Queue
// ---------------------------------------------------------------------------
export async function saveProductionSpec(
  workspaceId: WorkspaceId,
  specId: string | null,
  expectedVersion: number | null,
  input: ProductionSpecInput,
  actor: ActorIdentity
): Promise<ProductionSpec> {
  if (!SAFE_ID_PATTERN.test(input.projectId.trim())) {
    throw new Error("Select a linked project for this production spec.");
  }
  if (input.deliverableId.trim() && !SAFE_ID_PATTERN.test(input.deliverableId.trim())) {
    throw new Error("Invalid linked deliverable ID.");
  }

  const targetSpecId = specId || makeSafeId("spec");
  const path = `workspaces/${workspaceId}/productionSpecs/${targetSpecId}`;
  const ref = doc(db, "workspaces", workspaceId, "productionSpecs", targetSpecId);

  const projectId = clampStr(input.projectId, 128);
  const projectName = clampStr(input.projectName, 160) || "Project";
  const deliverableId = clampStr(input.deliverableId, 128);
  const deliverableTitle = deliverableId ? clampStr(input.deliverableTitle, 160) : "";

  const sanitizedSpecFields = {
    projectId,
    projectName,
    deliverableId,
    deliverableTitle,
    dimensions: clampStr(input.dimensions, 160),
    bleed: clampStr(input.bleed, 80),
    colorMode: input.colorMode,
    substrateFinish: clampStr(input.substrateFinish, 240),
    vendorNotes: clampStr(input.vendorNotes, 4000),
    labelCopyStatus: input.labelCopyStatus,
    labelPlaceholdersNote: clampStr(input.labelPlaceholdersNote, 2000),
    bleedVerified: Boolean(input.bleedVerified),
    cmykVerified: Boolean(input.cmykVerified),
    fontsOutlined: Boolean(input.fontsOutlined),
    barcodeQuietZone: Boolean(input.barcodeQuietZone),
    foodLabelPlaceholdersOnly: Boolean(input.foodLabelPlaceholdersOnly),
  };

  try {
    const savedSpec = await runTransaction(db, async (tx): Promise<ProductionSpec> => {
      const snap = await tx.get(ref);
      const nowIso = new Date().toISOString();
      if (!snap.exists()) {
        tx.set(ref, {
          ...sanitizedSpecFields,
          version: 1,
          createdByUid: actor.uid,
          createdByName: actor.displayName,
          updatedByUid: actor.uid,
          updatedByName: actor.displayName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
        tx.set(actRef, {
          eventType: "production_spec_updated" satisfies ActivityEventType,
          entityType: "production_spec",
          entityId: targetSpecId,
          entityTitle: projectName,
          projectId,
          summary: clampStr(
            `Saved preflight & print spec for ${deliverableTitle || projectName} (${input.colorMode}, ${sanitizedSpecFields.dimensions || "dimensions pending"})`,
            500
          ),
          actorUid: actor.uid,
          actorName: actor.displayName,
          actorEmail: actor.email,
          createdAt: serverTimestamp(),
        });

        return {
          id: targetSpecId,
          ...sanitizedSpecFields,
          version: 1,
          createdByUid: actor.uid,
          createdByName: actor.displayName,
          updatedByUid: actor.uid,
          updatedByName: actor.displayName,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      }

      const prev = snap.data();
      const latestVersion = typeof prev.version === "number" ? prev.version : 1;
      if (expectedVersion !== null && latestVersion !== expectedVersion) {
        throw new StaleEditError(
          latestVersion,
          String(prev.updatedByName ?? "another teammate")
        );
      }
      const nextVersion = latestVersion + 1;
      tx.update(ref, {
        ...sanitizedSpecFields,
        version: nextVersion,
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        updatedAt: serverTimestamp(),
      });

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "production_spec_updated" satisfies ActivityEventType,
        entityType: "production_spec",
        entityId: targetSpecId,
        entityTitle: projectName,
        projectId,
        summary: clampStr(
          `Saved preflight & print spec for ${deliverableTitle || projectName} (${input.colorMode}, ${sanitizedSpecFields.dimensions || "dimensions pending"})`,
          500
        ),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });

      return {
        id: targetSpecId,
        ...sanitizedSpecFields,
        version: nextVersion,
        createdByUid: String(prev.createdByUid ?? actor.uid),
        createdByName: String(prev.createdByName ?? actor.displayName),
        updatedByUid: actor.uid,
        updatedByName: actor.displayName,
        createdAt: toIsoString(prev.createdAt),
        updatedAt: nowIso,
      };
    });

    return savedSpec;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitDeliverableVersion(
  workspaceId: WorkspaceId,
  input: DeliverableVersionInput,
  actor: ActorIdentity
): Promise<string> {
  if (!SAFE_ID_PATTERN.test(input.projectId.trim())) {
    throw new Error("Select a linked project before submitting a version.");
  }
  const deliverableTitle = clampStr(input.deliverableTitle, 160);
  if (!deliverableTitle) {
    throw new Error("Deliverable or proof package title is required.");
  }
  const versionTag = clampStr(input.versionTag, 40);
  if (!versionTag) {
    throw new Error("Version label (e.g. v1.0) is required.");
  }

  const rawUrl = input.externalUrl.trim();
  const safeUrl = rawUrl ? normalizeSafeHttpUrl(rawUrl) : null;
  if (rawUrl && !safeUrl) {
    throw new Error("External link must begin with http:// or https://.");
  }
  if (!safeUrl && !input.proof) {
    throw new Error(
      "Provide a Versioned HTTPS Link or attach a bounded PNG/JPEG/WEBP/PDF proof (<= 300 KB)."
    );
  }

  const sourceKind: VersionSourceKind =
    safeUrl && input.proof ? "both" : safeUrl ? "https_link" : "firestore_proof";

  const versionId = makeSafeId("ver");
  const versionPath = `workspaces/${workspaceId}/deliverableVersions/${versionId}`;
  const versionRef = doc(db, "workspaces", workspaceId, "deliverableVersions", versionId);

  const projectId = clampStr(input.projectId, 128);
  const projectName = clampStr(input.projectName, 160) || "Project";
  const deliverableId = clampStr(input.deliverableId, 128);
  const specId = clampStr(input.specId, 128);

  let proofFileId = "";
  let proofFileName = "";
  let proofMimeType: ProofMimeType | "" = "";
  let proofSizeBytes = 0;

  try {
    await runTransaction(db, async (tx) => {
      let deliverableData: Record<string, unknown> | null = null;
      const deliverableRef = deliverableId
        ? doc(db, "workspaces", workspaceId, "creativeDeliverables", deliverableId)
        : null;
      if (deliverableRef) {
        const delivSnap = await tx.get(deliverableRef);
        if (delivSnap.exists()) {
          deliverableData = delivSnap.data();
        }
      }

      if (input.proof) {
        proofFileId = makeSafeId("prf");
        proofFileName = clampStr(input.proof.fileName, 180);
        proofMimeType = input.proof.mimeType;
        proofSizeBytes = input.proof.sizeBytes;
        const proofRef = doc(db, "workspaces", workspaceId, "proofFiles", proofFileId);
        tx.set(proofRef, {
          projectId,
          deliverableId,
          fileName: proofFileName,
          mimeType: proofMimeType,
          sizeBytes: proofSizeBytes,
          contentBase64: input.proof.contentBase64,
          uploadedByUid: actor.uid,
          uploadedByName: actor.displayName,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(versionRef, {
        projectId,
        projectName,
        deliverableId,
        deliverableTitle,
        specId,
        versionTag,
        sourceKind,
        externalUrl: safeUrl ?? "",
        proofFileId,
        proofFileName,
        proofMimeType,
        proofSizeBytes,
        submissionNote: clampStr(input.submissionNote, 2000),
        specSummarySnapshot: clampStr(input.specSummarySnapshot, 600),
        submittedByUid: actor.uid,
        submittedByName: actor.displayName,
        submittedByEmail: actor.email,
        createdAt: serverTimestamp(),
      });

      if (deliverableRef && deliverableData) {
        const latestVer =
          typeof deliverableData.version === "number" ? deliverableData.version : 1;
        tx.update(deliverableRef, {
          status: "Ready for Review" satisfies CreativeDeliverableStatus,
          version: latestVer + 1,
          updatedByUid: actor.uid,
          updatedByName: actor.displayName,
          updatedAt: serverTimestamp(),
        });
      }

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "version_submitted" satisfies ActivityEventType,
        entityType: "version",
        entityId: versionId,
        entityTitle: `${deliverableTitle} (${versionTag})`,
        projectId,
        summary: clampStr(
          `Submitted ${versionTag} of "${deliverableTitle}" for internal approval`,
          500
        ),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });

    return versionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, versionPath);
  }
}

export async function recordVersionReview(
  workspaceId: WorkspaceId,
  version: DeliverableVersion,
  decision: VersionDecisionType,
  note: string,
  actor: ActorIdentity
): Promise<string> {
  const cleanNote = clampStr(
    note || (decision === "Approve" ? `Approved ${version.versionTag}.` : ""),
    4000
  );
  if (decision === "Request Changes" && !cleanNote) {
    throw new Error("Add feedback notes explaining the requested changes.");
  }

  const reviewId = makeSafeId("vrev");
  const path = `workspaces/${workspaceId}/versionReviews/${reviewId}`;
  const revRef = doc(db, "workspaces", workspaceId, "versionReviews", reviewId);

  try {
    await runTransaction(db, async (tx) => {
      let deliverableData: Record<string, unknown> | null = null;
      const deliverableRef = version.deliverableId
        ? doc(db, "workspaces", workspaceId, "creativeDeliverables", version.deliverableId)
        : null;
      if (deliverableRef) {
        const dSnap = await tx.get(deliverableRef);
        if (dSnap.exists()) {
          deliverableData = dSnap.data();
        }
      }

      tx.set(revRef, {
        versionId: version.id,
        projectId: version.projectId,
        deliverableId: version.deliverableId,
        versionTag: version.versionTag,
        decision,
        note: cleanNote,
        reviewerUid: actor.uid,
        reviewerName: actor.displayName,
        reviewerEmail: actor.email,
        createdAt: serverTimestamp(),
      });

      if (deliverableRef && deliverableData) {
        const latestVer =
          typeof deliverableData.version === "number" ? deliverableData.version : 1;
        const nextStatus: CreativeDeliverableStatus =
          decision === "Approve" ? "Approved" : "Changes Requested";
        tx.update(deliverableRef, {
          status: nextStatus,
          version: latestVer + 1,
          updatedByUid: actor.uid,
          updatedByName: actor.displayName,
          updatedAt: serverTimestamp(),
        });
      }

      const actRef = doc(db, "workspaces", workspaceId, "activityEvents", makeSafeId("act"));
      tx.set(actRef, {
        eventType: "version_review_recorded" satisfies ActivityEventType,
        entityType: "version",
        entityId: version.id,
        entityTitle: `${version.deliverableTitle} (${version.versionTag})`,
        projectId: version.projectId,
        summary: clampStr(
          `${decision} recorded on ${version.deliverableTitle} ${version.versionTag}`,
          500
        ),
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
    });

    return reviewId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
