import { collection, doc, onSnapshot, runTransaction, serverTimestamp } from "firebase/firestore";
import { db, StaleEditError } from "../firebase";
import { projectFromDocument, writeProjectImageAsset, type ActorIdentity } from "../services/workspaceDb";
import type { PreparedProofPayload } from "../services/creativeProductionDb";
import { DELIVERABLE_TYPES, type DeliverableType, type Project, type WorkspaceId } from "../types";
import { getColomboTodayDateStr, isValidDateOnly } from "../utils/colomboTime";
import { COMPLETION_SOURCES, MAX_FINAL_IMAGES, type CompletionDetails } from "./model";

export interface CatalogProject {
  project: Project;
  completion: CompletionDetails | null;
}

export function subscribeToArchiveCatalog(workspace: WorkspaceId, receive: (items: CatalogProject[]) => void, fail: (error: Error) => void) {
  return onSnapshot(collection(db, "workspaces", workspace, "projects"), (snapshot) => {
    receive(snapshot.docs.map((row) => {
      const data = row.data();
      return {
        project: projectFromDocument(row.id, data),
        completion: typeof data.completedOn === "string" ? {
          completedOn: data.completedOn,
          source: data.completionSource,
          notes: data.completionNotes,
          resources: String(data.completionResources ?? "").split("\n").filter(Boolean),
        } : null,
      };
    }).sort((left, right) => right.project.updatedAt.localeCompare(left.project.updatedAt)));
  }, fail);
}

export interface FinalWorkInput extends CompletionDetails {
  name: string;
  brand: string;
  category: DeliverableType;
  existing: Project | null;
  images: PreparedProofPayload[];
}

export async function saveFinalWork(workspace: WorkspaceId, operationId: string, input: FinalWorkInput, actor: ActorIdentity) {
  const { existing, images, completedOn, source, category } = input;
  if (!isValidDateOnly(completedOn) || completedOn > getColomboTodayDateStr() || !COMPLETION_SOURCES.includes(source)
    || !DELIVERABLE_TYPES.includes(category) || images.length < 1 || images.length > MAX_FINAL_IMAGES
    || (!existing && (!input.name.trim() || !input.brand.trim()))) {
    throw new Error("Check the project name, brand, completion date and final images.");
  }

  const projectId = existing?.id ?? `final-${operationId}`;
  const projectRef = doc(db, "workspaces", workspace, "projects", projectId);
  const activityRef = doc(db, "workspaces", workspace, "activityEvents", `final-${operationId}`);
  return runTransaction(db, async (transaction) => {
    const activity = await transaction.get(activityRef);
    if (activity.exists()) return String(activity.data().projectId);
    const latest = await transaction.get(projectRef);
    const latestNotes = String(latest.data()?.completionNotes ?? "");
    const completion = {
      stage: "Delivered",
      completedOn,
      completionSource: source,
      completionNotes: [...new Set([input.notes.trim(), latestNotes].filter(Boolean))].join("\n\n").slice(0, 8000),
      completionResources: input.resources.join("\n").trim().slice(0, 1200),
      updatedByUid: actor.uid,
      updatedByName: actor.displayName,
      updatedAt: serverTimestamp(),
    };
    const projectName = (existing?.name ?? input.name).trim().slice(0, 160);
    if (existing) {
      if (!latest.exists()) throw new Error("This project was removed. Choose another project or create a new one.");
      const version = Number(latest.data().version ?? 1);
      if (version !== existing.version) throw new StaleEditError(version, String(latest.data().updatedByName ?? "a teammate"));
      transaction.update(projectRef, { ...completion, version: version + 1 });
    } else {
      if (latest.exists()) throw new Error("This completed work already exists.");
      transaction.set(projectRef, {
        ...completion, version: 1, name: projectName, campaignBrand: input.brand.trim().slice(0, 160),
        deliverableType: category, brief: completion.completionNotes, dueDate: completedOn, priority: "Medium",
        isSample: false, createdByUid: actor.uid, createdByName: actor.displayName, createdAt: serverTimestamp(),
      });
    }

    images.forEach((proof, index) => {
      const id = `final-${operationId}-${index + 1}`;
      writeProjectImageAsset(transaction, workspace, projectId, id, id, proof.fileName.slice(0, 160), "Final", proof, actor);
    });

    transaction.set(activityRef, {
      eventType: existing ? "project_updated" : "project_created",
      entityType: "project", entityId: projectId, entityTitle: projectName, projectId,
      summary: `Logged completed work: ${projectName}`,
      actorUid: actor.uid, actorName: actor.displayName, actorEmail: actor.email, createdAt: serverTimestamp(),
    });
    return projectId;
  });
}
