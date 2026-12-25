import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  Eye,
  Pencil,
  Plus,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { StaleEditError } from "../firebase";
import type { TaskFormInput } from "../services/operationsDb";
import { subscribeToProjectSubcollections } from "../services/workspaceDb";
import {
  base64ToSafeBlob,
  fetchProofFile,
  triggerSafeProofDownload,
  type PreparedProofPayload,
} from "../services/creativeProductionDb";
import { compressAndValidateImageFile } from "../utils/imageCompressor";
import {
  PROJECT_STAGES,
  TASK_STATUSES,
  type AssetLink,
  type AuthenticatedSession,
  type ChecklistItem,
  type CreativeDeliverable,
  type DeliverableVersion,
  type ProductionSpec,
  type Project,
  type ProjectStage,
  type ProofFileRecord,
  type ReviewActionType,
  type ReviewEntry,
  type RosterEntry,
  type TaskStatus,
  type WorkspaceId,
  type WorkspaceTask,
} from "../types";
import { getColomboTodayDateStr } from "../utils/colomboTime";
import { downloadMarkdownFile, projectToMarkdown } from "../utils/markdown";
import { rankWorkspaceTasks } from "../utils/priorityEngine";
import { normalizeSafeHttpUrl } from "../utils/url";
import { PriorityLabel, StageLabel, TaskStatusLabel, formatTimestamp } from "./StageText";
import { TaskFormModal } from "./TaskFormModal";
import { allProductVariants } from "../data/productCatalog";

interface ProjectDetailViewProps {
  project: Project;
  allProjects: Project[];
  projectTasks: WorkspaceTask[];
  projectDeliverables: CreativeDeliverable[];
  projectSpecs: ProductionSpec[];
  projectVersions: DeliverableVersion[];
  roster: RosterEntry[];
  workspaceId: WorkspaceId;
  session: AuthenticatedSession;
  canEdit: boolean;
  canDeleteProject: boolean;
  externalStaleError?: string;
  onClearExternalStaleError?: () => void;
  onBackToProjects: () => void;
  onOpenCreativeWork: () => void;
  onOpenProduction: (projectId: string, mode?: "review" | "submit" | "tools") => void;
  onEditProject: () => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onChangeStage: (projectId: string, expectedVersion: number, nextStage: ProjectStage) => Promise<void>;
  onToggleChecklistItem: (projectId: string, itemId: string, completed: boolean) => Promise<void>;
  onAddChecklistItem: (projectId: string, label: string, order: number) => Promise<void>;
  onRemoveChecklistItem: (projectId: string, itemId: string) => Promise<void>;
  onAddAssetLink: (
    projectId: string,
    input: {
      label: string;
      url?: string;
      version: string;
      proof?: PreparedProofPayload | null;
    }
  ) => Promise<void>;
  onRemoveAssetLink: (projectId: string, assetId: string) => Promise<void>;
  onRecordReview: (
    projectId: string,
    expectedVersion: number,
    input: { action: ReviewActionType; note: string }
  ) => Promise<void>;
  onCreateTask: (input: TaskFormInput) => Promise<void>;
  onUpdateTask: (taskId: string, expectedVersion: number, input: TaskFormInput) => Promise<void>;
  onToggleTaskComplete: (task: WorkspaceTask) => Promise<void>;
  onArchiveTask: (task: WorkspaceTask, archived: boolean) => Promise<void>;
}

export function ProjectDetailView({
  project,
  allProjects,
  projectTasks,
  projectDeliverables,
  projectSpecs,
  projectVersions,
  roster,
  workspaceId,
  session,
  canEdit,
  canDeleteProject,
  externalStaleError,
  onClearExternalStaleError,
  onBackToProjects,
  onOpenCreativeWork,
  onOpenProduction,
  onEditProject,
  onDeleteProject,
  onChangeStage,
  onToggleChecklistItem,
  onAddChecklistItem,
  onRemoveChecklistItem,
  onAddAssetLink,
  onRemoveAssetLink,
  onRecordReview,
  onCreateTask,
  onUpdateTask,
  onToggleTaskComplete,
  onArchiveTask,
}: ProjectDetailViewProps) {
  const [checklist, setChecklist] = useState<ChecklistItem[]>(project.checklist);
  const [assetLinks, setAssetLinks] = useState<AssetLink[]>(project.assetLinks);
  const [reviews, setReviews] = useState<ReviewEntry[]>(project.reviews);

  const [newChecklistLabel, setNewChecklistLabel] = useState("");
  const [assetLabel, setAssetLabel] = useState("");
  const [assetVersion, setAssetVersion] = useState("v1.0");
  const [assetUrl, setAssetUrl] = useState("");
  const [assetError, setAssetError] = useState("");
  const [preparedAssetProof, setPreparedAssetProof] = useState<PreparedProofPayload | null>(null);
  const [compressingAsset, setCompressingAsset] = useState(false);
  const [assetProofPreviewUrl, setAssetProofPreviewUrl] = useState<string | null>(null);
  const [assetOriginalSize, setAssetOriginalSize] = useState<number | null>(null);
  const [assetPreviewProof, setAssetPreviewProof] = useState<{
    record: ProofFileRecord;
    objectUrl: string;
  } | null>(null);

  useEffect(() => {
    if (preparedAssetProof) {
      try {
        const blob = base64ToSafeBlob(preparedAssetProof.contentBase64, preparedAssetProof.mimeType);
        const url = URL.createObjectURL(blob);
        setAssetProofPreviewUrl(url);
        return () => {
          URL.revokeObjectURL(url);
        };
      } catch {
        setAssetProofPreviewUrl(null);
      }
    } else {
      setAssetProofPreviewUrl(null);
    }
  }, [preparedAssetProof]);

  const handleProcessAssetFile = async (file: File | null) => {
    if (!file) {
      setPreparedAssetProof(null);
      setAssetOriginalSize(null);
      return;
    }
    setAssetError("");
    setAssetOriginalSize(file.size);
    setCompressingAsset(true);
    try {
      const compressed = await compressAndValidateImageFile(file);
      setPreparedAssetProof(compressed);
      if (!assetLabel.trim()) {
        const cleanName = file.name.replace(/\.[^/.]+$/, "").trim();
        setAssetLabel(cleanName);
      }
    } catch (err) {
      setAssetError(err instanceof Error ? err.message : "Failed to compress and validate image.");
      setPreparedAssetProof(null);
      setAssetOriginalSize(null);
    } finally {
      setCompressingAsset(false);
    }
  };

  const [reviewNote, setReviewNote] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [staleConflictMsg, setStaleConflictMsg] = useState("");
  const [opErrorMsg, setOpErrorMsg] = useState("");

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkspaceTask | null>(null);
  const [showArchivedTasks, setShowArchivedTasks] = useState(false);

  const [exportFeedback, setExportFeedback] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    return () => {
      if (assetPreviewProof?.objectUrl) {
        URL.revokeObjectURL(assetPreviewProof.objectUrl);
      }
    };
  }, [assetPreviewProof]);

  const handleAssetFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleProcessAssetFile(file);
    }
    e.target.value = "";
  };

  const handleOpenAssetProofPreview = async (proofFileId: string) => {
    if (!proofFileId) return;
    setOpErrorMsg("");
    try {
      const record = await fetchProofFile(workspaceId, proofFileId);
      const blob = base64ToSafeBlob(record.contentBase64, record.mimeType);
      const objectUrl = URL.createObjectURL(blob);
      setAssetPreviewProof({ record, objectUrl });
    } catch (err) {
      setOpErrorMsg(err instanceof Error ? err.message : "Unable to load attached image proof.");
    }
  };

  useEffect(() => {
    const unsubscribe = subscribeToProjectSubcollections(workspaceId, project.id, {
      onChecklist: setChecklist,
      onAssets: setAssetLinks,
      onReviews: setReviews,
      onError: (err) => {
        const msg = err instanceof Error ? err.message : "Failed to sync project details.";
        setOpErrorMsg(msg);
      },
    });
    return unsubscribe;
  }, [workspaceId, project.id]);

  const todayColombo = getColomboTodayDateStr();
  const visibleProjectTasks = rankWorkspaceTasks(
    projectTasks.filter((t) => (showArchivedTasks ? true : !t.archived)),
    todayColombo
  );

  const completedCount = checklist.filter((item) => item.completed).length;
  const projectDetails = project.projectDetails;
  const selectedProductVariants = allProductVariants.filter((item) =>
    projectDetails?.selectedVariantIds.includes(item.id)
  );
  const informationLabels: Record<string, string> = {
    ingredients: "Ingredients", allergens: "Allergen declaration", nutrition: "Nutrition facts",
    manufacturer: "Manufacturer details", barcode: "Barcode / GTIN", mrp: "MRP / pricing",
    storage: "Storage & handling", shelf_life: "Shelf life / date coding",
    preparation: "Preparation instructions", pack_dimensions: "Pack / label dimensions",
    pack_photos: "Pack photos", claims: "Approved product claims",
  };

  const handleActionError = (err: unknown, fallback: string) => {
    if (err instanceof StaleEditError) {
      setStaleConflictMsg(err.message);
      return;
    }
    setOpErrorMsg(err instanceof Error ? err.message : fallback);
  };

  const handleStageChange = async (newStage: ProjectStage) => {
    if (!canEdit || actionBusy) return;
    setStaleConflictMsg("");
    setOpErrorMsg("");
    setActionBusy(true);
    try {
      await onChangeStage(project.id, project.version ?? 1, newStage);
    } catch (err) {
      handleActionError(err, "Unable to update project stage.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleItem = async (item: ChecklistItem) => {
    if (!canEdit) return;
    setOpErrorMsg("");
    try {
      await onToggleChecklistItem(project.id, item.id, !item.completed);
    } catch (err) {
      handleActionError(err, "Unable to toggle checklist item.");
    }
  };

  const handleAddChecklist = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || actionBusy) return;
    const label = newChecklistLabel.trim();
    if (!label) return;
    setOpErrorMsg("");
    setActionBusy(true);
    try {
      const nextOrder =
        checklist.length > 0
          ? Math.max(...checklist.map((c) => c.order ?? 0)) + 1
          : 0;
      await onAddChecklistItem(project.id, label, nextOrder);
      setNewChecklistLabel("");
    } catch (err) {
      handleActionError(err, "Unable to add checklist item.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRemoveChecklist = async (itemId: string) => {
    if (!canEdit) return;
    setOpErrorMsg("");
    try {
      await onRemoveChecklistItem(project.id, itemId);
    } catch (err) {
      handleActionError(err, "Unable to remove checklist item.");
    }
  };

  const handleAddAsset = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || actionBusy) return;
    setAssetError("");
    setOpErrorMsg("");

    const label = assetLabel.trim();
    const version = assetVersion.trim() || "v1.0";
    const rawUrl = assetUrl.trim();
    const safeUrl = rawUrl ? normalizeSafeHttpUrl(rawUrl) : null;

    if (!label) {
      setAssetError("Enter an asset label before adding.");
      return;
    }
    if (!preparedAssetProof && !safeUrl) {
      setAssetError("Enter a valid http:// or https:// URL or upload a local compressed image asset.");
      return;
    }

    setActionBusy(true);
    try {
      await onAddAssetLink(project.id, {
        label,
        url: safeUrl ?? "",
        version,
        proof: preparedAssetProof,
      });
      setAssetLabel("");
      setAssetUrl("");
      setAssetVersion("v1.0");
      setPreparedAssetProof(null);
      setAssetOriginalSize(null);
      setAssetProofPreviewUrl(null);
    } catch (err) {
      handleActionError(err, "Unable to add asset link.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRemoveAsset = async (assetId: string) => {
    if (!canEdit) return;
    setOpErrorMsg("");
    try {
      await onRemoveAssetLink(project.id, assetId);
    } catch (err) {
      handleActionError(err, "Unable to remove asset link.");
    }
  };

  const handlePostReview = async (action: ReviewActionType) => {
    if (!canEdit || actionBusy) return;
    setReviewError("");
    setStaleConflictMsg("");
    setOpErrorMsg("");

    const note = reviewNote.trim();
    if ((action === "Comment" || action === "Request Changes") && !note) {
      setReviewError(
        action === "Request Changes"
          ? "Add a short note explaining the requested changes."
          : "Enter a review comment before posting."
      );
      return;
    }

    setActionBusy(true);
    try {
      await onRecordReview(project.id, project.version ?? 1, { action, note });
      setReviewNote("");
    } catch (err) {
      handleActionError(err, "Unable to record review.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleExportMarkdown = () => {
    const md = projectToMarkdown({
      ...project,
      checklist,
      assetLinks,
      reviews,
    });
    downloadMarkdownFile(project.name, md);
    setExportFeedback(true);
    window.setTimeout(() => setExportFeedback(false), 2000);
  };

  const handleConfirmDelete = async () => {
    if (!canDeleteProject || actionBusy) return;
    setActionBusy(true);
    try {
      await onDeleteProject(project.id);
    } catch (err) {
      handleActionError(err, "Unable to delete project.");
      setActionBusy(false);
    }
  };

  const activeStaleMessage = staleConflictMsg || externalStaleError || "";

  return (
    <div className="space-y-6">
      {activeStaleMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Concurrent edit detected (stale version)</p>
              <p className="mt-0.5 text-amber-900">{activeStaleMessage}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setStaleConflictMsg("");
              onClearExternalStaleError?.();
            }}
            className="rounded border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
          >
            Acknowledge Latest (v{project.version ?? 1})
          </button>
        </div>
      )}

      {opErrorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          {opErrorMsg}
        </div>
      )}

      {/* Top Bar: Back Link & Primary Project Actions */}
      <div className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToProjects}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Projects</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
            >
              {exportFeedback ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{exportFeedback ? "Exported .md" : "Export Markdown"}</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={onEditProject}
                className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit Project</span>
              </button>
            )}

            {canDeleteProject && (
              <>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-600 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1">
                    <span className="text-xs font-medium text-red-800">Delete project?</span>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleConfirmDelete}
                      className="rounded bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-red-700"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{project.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span>{project.campaignBrand}</span>
              <span aria-hidden="true">·</span>
              <span>{project.projectType ?? project.deliverableType}</span>
              <span aria-hidden="true">·</span>
              <PriorityLabel priority={project.priority} />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Due {project.dueDate}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                v{project.version ?? 1}
              </span>
              {project.updatedByName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500">
                    Updated by {project.updatedByName} ({formatTimestamp(project.updatedAt)})
                  </span>
                </>
              )}
              {project.isSample && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500">Sample Record</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <StageLabel stage={project.stage} />
            {canEdit && (
              <>
                <label htmlFor="detail-stage-select" className="sr-only">
                  Change project stage
                </label>
                <select
                  id="detail-stage-select"
                  value={project.stage}
                  disabled={actionBusy}
                  onChange={(e) => handleStageChange(e.target.value as ProjectStage)}
                  className="rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                >
                  {PROJECT_STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
      </div>

      <section aria-label="Artwork approvals" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Artwork approvals</h2>
          <p className="mt-1 text-sm text-slate-600">
            {projectVersions.length ? `${projectVersions.length} submitted ${projectVersions.length === 1 ? "version" : "versions"}` : "No artwork submitted for review yet."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {projectVersions.length > 0 && (
            <button type="button" onClick={() => onOpenProduction(project.id, "review")}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
              <Eye className="h-4 w-4" aria-hidden="true" /> Review artwork
            </button>
          )}
          {canEdit && (
            <button type="button" onClick={() => onOpenProduction(project.id, "submit")}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
              <Upload className="h-4 w-4" aria-hidden="true" /> Submit work
            </button>
          )}
        </div>
      </section>

      {/* Main Two-Column Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Brief, Checklist, Asset Links */}
        <div className="space-y-6 lg:col-span-7">
          {/* Brief */}
          <section
            aria-labelledby="brief-heading"
            className="rounded-lg border border-[#E5E1D8] bg-white p-5"
          >
            <h2 id="brief-heading" className="text-sm font-semibold text-slate-900">
              Creative Brief
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {project.brief ||
                "No creative brief recorded yet. Use Edit Project or AI Studio to draft one."}
            </p>
          </section>

          {projectDetails && (
            <section aria-labelledby="project-requirements-heading" className="rounded-lg border border-[#E5E1D8] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 id="project-requirements-heading" className="text-sm font-semibold text-slate-900">Project type & requirements</h2>
                  <p className="mt-1 text-xs text-slate-500">{project.projectType ?? "General creative project"} · {projectDetails.scopeType.replace(/_/g, " ")}</p>
                </div>
                {selectedProductVariants.length > 0 && <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-[10px] font-semibold text-indigo-900">{selectedProductVariants.length} pack variants</span>}
              </div>
              {projectDetails.objective && <div className="mt-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Objective</p><p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">{projectDetails.objective}</p></div>}
              {projectDetails.targetAudience && <div className="mt-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Target audience</p><p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">{projectDetails.targetAudience}</p></div>}
              {projectDetails.creativeDirection && <div className="mt-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Creative direction</p><p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">{projectDetails.creativeDirection}</p></div>}
              {selectedProductVariants.length > 0 && <div className="mt-4"><h3 className="text-xs font-semibold text-slate-800">Selected products & pack variants</h3><div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">{selectedProductVariants.map(item => <div key={item.id} className="rounded-md border border-[#E9E5DD] bg-[#FCFBF9] px-2.5 py-2"><p className="text-[11px] font-medium text-slate-800">{item.productName}</p><p className="text-[10px] text-slate-500">{item.label} · {item.category}</p>{item.packPhotoPending && <p className="mt-1 text-[9px] text-amber-700">Pack photo pending in catalogue reference</p>}</div>)}</div></div>}
              {projectDetails.deliverables.length > 0 && <div className="mt-4"><h3 className="text-xs font-semibold text-slate-800">Required deliverables</h3><div className="mt-2 flex flex-wrap gap-1.5">{projectDetails.deliverables.map(item => <span key={item} className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] text-slate-700">{item.replace(/_/g, " ")}</span>)}</div></div>}
              {projectDetails.informationNeeded.length > 0 && selectedProductVariants.length > 0 && <div className="mt-4"><h3 className="text-xs font-semibold text-slate-800">Product information verification</h3><div className="mt-2 space-y-2">{selectedProductVariants.map(item => { const facts = projectDetails.productFacts[item.id] ?? {}; const supplied = projectDetails.informationNeeded.filter(key => Boolean(facts[key]?.trim())).length; return <div key={item.id} className="rounded-md border border-[#E9E5DD] bg-[#FCFBF9] p-2.5"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-800">{item.productName} · {item.label}</span><span className={supplied === projectDetails.informationNeeded.length ? "text-[9px] font-medium text-emerald-700" : "text-[9px] font-medium text-amber-700"}>{supplied}/{projectDetails.informationNeeded.length} supplied</span></div><div className="mt-2 flex flex-wrap gap-1">{projectDetails.informationNeeded.map(key => <span key={key} className={facts[key]?.trim() ? "rounded-full bg-amber-50 px-2 py-0.5 text-[8px] text-amber-800" : "rounded-full bg-red-50 px-2 py-0.5 text-[8px] text-red-700"}>{informationLabels[key] ?? key.replace(/_/g, " ")}: {facts[key]?.trim() ? "verify" : "missing"}</span>)}</div></div>; })}</div></div>}
              {Object.values(projectDetails.catalogue).some(Boolean) && <div className="mt-4"><h3 className="text-xs font-semibold text-slate-800">Catalogue specifications</h3><div className="mt-1 grid grid-cols-2 gap-2">{Object.entries(projectDetails.catalogue).filter(([,value]) => Boolean(value)).map(([key,value]) => <div key={key}><p className="text-[9px] uppercase text-slate-400">{key.replace(/([A-Z])/g, " $1")}</p><p className="text-[10px] text-slate-700">{value}</p></div>)}</div></div>}
            </section>
          )}

          {/* Deliverable & Preflight Checklist */}
          <section
            aria-labelledby="checklist-heading"
            className="rounded-lg border border-[#E5E1D8] bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <h2 id="checklist-heading" className="text-lg font-semibold text-slate-900">
                Project checklist
              </h2>
              <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-indigo-900">
                {completedCount} of {checklist.length} done
              </span>
            </div>

            <progress className="mt-3 h-2 w-full" aria-label="Checklist completion"
              value={completedCount} max={Math.max(checklist.length, 1)} />
            <ul className="mt-4 space-y-2">
              {checklist.length === 0 ? (
                <li className="py-4 text-xs text-slate-500">
                  No checklist steps added yet.
                </li>
              ) : (
                checklist.map((item) => (
                  <li key={item.id} className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2.5 ${item.completed ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
                    <label
                      className={`flex flex-1 items-start gap-3 text-sm ${
                        canEdit ? "cursor-pointer" : "cursor-default"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.completed}
                        disabled={!canEdit}
                        onChange={() => handleToggleItem(item)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 disabled:opacity-70"
                      />
                      <span
                        className={item.completed ? "text-emerald-900" : "font-medium text-slate-900"}
                      >
                        {item.label}
                      </span>
                      {item.completed && <span className="ml-auto shrink-0 text-xs font-semibold text-emerald-800">Done</span>}
                    </label>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveChecklist(item.id)}
                        aria-label={`Remove checklist item: ${item.label}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))
              )}
            </ul>

            {canEdit && (
              <form
                onSubmit={handleAddChecklist}
                className="mt-4 flex gap-2 border-t border-[#EFECE4] pt-4"
              >
                <label htmlFor="new-checklist-item" className="sr-only">
                  Add checklist item
                </label>
                <input
                  id="new-checklist-item"
                  type="text"
                  value={newChecklistLabel}
                  onChange={(e) => setNewChecklistLabel(e.target.value)}
                  placeholder="Add artwork or preflight check..."
                  className="flex-1 rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
                />
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </form>
            )}
          </section>

          {/* Per-Project Operational Tasks */}
          <section
            aria-labelledby="project-tasks-heading"
            className="rounded-lg border border-[#E5E1D8] bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="project-tasks-heading" className="text-sm font-semibold text-slate-900">
                  Project Tasks ({visibleProjectTasks.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Assigned deliverables ranked by Smart Priority
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showArchivedTasks}
                    onChange={(e) => setShowArchivedTasks(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  <span>Archived</span>
                </label>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTask(null);
                      setTaskModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Task</span>
                  </button>
                )}
              </div>
            </div>

            {visibleProjectTasks.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500">
                No tasks linked to this project yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#EFECE4]">
                {visibleProjectTasks.map(({ task, rankReason }) => {
                  const isDone = task.status === "Done";
                  return (
                    <li key={task.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          disabled={!canEdit || actionBusy}
                          onClick={async () => {
                            try {
                              await onToggleTaskComplete(task);
                            } catch (err) {
                              handleActionError(err, "Unable to update task.");
                            }
                          }}
                          aria-label={isDone ? `Reopen ${task.title}` : `Complete ${task.title}`}
                          className="mt-0.5 shrink-0 text-slate-500 hover:text-indigo-700 disabled:opacity-60"
                        >
                          {isDone ? (
                            <CheckSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                          ) : (
                            <Square className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium ${
                              isDone ? "text-slate-400 line-through" : "text-slate-900"
                            }`}
                          >
                            {task.title}
                            {task.archived ? " [Archived]" : ""}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">{rankReason}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                            <PriorityLabel priority={task.priority} />
                            <span className="text-slate-300">·</span>
                            <TaskStatusLabel status={task.status} />
                            <span className="text-slate-300">·</span>
                            <span>{task.assigneeName || "Unassigned"}</span>
                            {task.dueDate && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="font-mono">Due {task.dueDate}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            disabled={actionBusy}
                            onChange={async (e) => {
                              try {
                                await onUpdateTask(task.id, task.version, {
                                  title: task.title,
                                  description: task.description,
                                  projectId: task.projectId,
                                  projectName: task.projectName,
                                  assigneeEmail: task.assigneeEmail,
                                  assigneeName: task.assigneeName,
                                  dueDate: task.dueDate,
                                  scheduledDate: task.scheduledDate,
                                  priority: task.priority,
                                  status: e.target.value as TaskStatus,
                                  archived: task.archived,
                                });
                              } catch (err) {
                                handleActionError(err, "Unable to update task status.");
                              }
                            }}
                            className="rounded border border-[#D6D2C9] bg-white px-2 py-1 text-xs text-slate-800"
                          >
                            {TASK_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingTask(task);
                              setTaskModalOpen(true);
                            }}
                            aria-label={`Edit task ${task.title}`}
                            className="rounded border border-[#D6D2C9] bg-white p-1 text-slate-500 hover:text-indigo-700"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={async () => {
                              try {
                                await onArchiveTask(task, !task.archived);
                              } catch (err) {
                                handleActionError(err, "Unable to archive task.");
                              }
                            }}
                            aria-label={task.archived ? `Restore ${task.title}` : `Archive ${task.title}`}
                            className="rounded border border-[#D6D2C9] bg-white p-1 text-slate-500 hover:text-slate-900"
                          >
                            {task.archived ? (
                              <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Linked Creative Deliverables & Production Preflight Summary */}
          <section
            aria-labelledby="linked-creative-heading"
            className="rounded-lg border border-[#E5E1D8] bg-white p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="linked-creative-heading" className="text-sm font-semibold text-slate-900">
                Creative Deliverables & Print Preflight
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenCreativeWork}
                  className="text-xs font-medium text-indigo-700 hover:underline"
                >
                  Open Creative Work ({projectDeliverables.length})
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => onOpenProduction(project.id)}
                  className="text-xs font-medium text-indigo-700 hover:underline"
                >
                  Print & Approvals ({projectVersions.length} versions)
                </button>
              </div>
            </div>

            {projectDeliverables.length === 0 ? (
              <p className="text-xs text-slate-500">
                No discipline deliverables attached yet. Use Creative Work to add Graphic Design, Ad, Social, Video, or Event deliverables.
              </p>
            ) : (
              <ul className="divide-y divide-[#EFECE4]">
                {projectDeliverables.map((deliv) => (
                  <li key={deliv.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-medium text-slate-900">{deliv.title}</span>
                      <span className="ml-2 text-slate-500">
                        {deliv.category} · {deliv.ownerName || "Unassigned"}
                      </span>
                    </div>
                    <span className="font-mono text-slate-600">{deliv.status}</span>
                  </li>
                ))}
              </ul>
            )}

            {projectSpecs.length > 0 && (
              <div className="rounded-md border border-[#EFECE4] bg-[#FAF8F5] px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold">Latest Print Spec: </span>
                {projectSpecs[0].dimensions || "Dimensions pending"} · Bleed:{" "}
                {projectSpecs[0].bleed || "none"} · {projectSpecs[0].colorMode} · Label:{" "}
                {projectSpecs[0].labelCopyStatus}
              </div>
            )}
          </section>

          {/* Asset Reference Links */}
          <section
            aria-labelledby="assets-heading"
            className="rounded-lg border border-[#E5E1D8] bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <h2 id="assets-heading" className="text-sm font-semibold text-slate-900">
                Asset Reference Links
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {assetLinks.length} links
              </span>
            </div>

            <ul className="mt-4 divide-y divide-[#EFECE4]">
              {assetLinks.length === 0 ? (
                <li className="py-4 text-xs text-slate-500">
                  No asset links attached yet.
                </li>
              ) : (
                assetLinks.map((asset) => {
                  const safeHref = asset.proofFileId ? "" : normalizeSafeHttpUrl(asset.url);
                  return (
                    <li key={asset.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {asset.proofFileId ? (
                            <button
                              type="button"
                              onClick={() => handleOpenAssetProofPreview(asset.proofFileId!)}
                              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:underline truncate focus-visible:outline-2 focus-visible:outline-indigo-600"
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">{asset.label}</span>
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">Image Proof</span>
                            </button>
                          ) : safeHref ? (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:underline truncate focus-visible:outline-2 focus-visible:outline-indigo-600"
                            >
                              <span className="truncate">{asset.label}</span>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-sm font-medium text-slate-500 truncate">
                              {asset.label} (invalid URL)
                            </span>
                          )}
                          <span className="font-mono text-xs text-slate-500 shrink-0">
                            {asset.version}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-xs text-slate-400">
                          {asset.proofFileId ? `Compressed Image Proof (${asset.mimeType || "image"})` : asset.url}
                        </p>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAsset(asset.id)}
                          aria-label={`Remove link ${asset.label}`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })
              )}
            </ul>

            {canEdit && (
              <form
                onSubmit={handleAddAsset}
                className="mt-4 space-y-3 border-t border-[#EFECE4] pt-4"
              >
                {assetError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {assetError}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="asset-label-input" className="sr-only">
                      Asset Label
                    </label>
                    <input
                      id="asset-label-input"
                      type="text"
                      value={assetLabel}
                      onChange={(e) => setAssetLabel(e.target.value)}
                      placeholder="Asset label (e.g. Print Mechanical)"
                      className="w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>
                  <div>
                    <label htmlFor="asset-version-input" className="sr-only">
                      Version
                    </label>
                    <input
                      id="asset-version-input"
                      type="text"
                      value={assetVersion}
                      onChange={(e) => setAssetVersion(e.target.value)}
                      placeholder="Version (v1.0)"
                      className="w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
                    />
                  </div>
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Drag and drop or paste asset image here"
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const file = e.dataTransfer.files?.[0];
                    if (file) await handleProcessAssetFile(file);
                  }}
                  onPaste={async (e) => {
                    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
                    if (file) await handleProcessAssetFile(file);
                  }}
                  className="rounded-md border-2 border-dashed border-[#D6D2C9] bg-[#FAF8F5] p-3 text-center focus:outline-none focus:ring-2 focus:ring-indigo-600"
                >
                  <div className="flex items-center justify-between">
                    <span className="block text-xs font-medium text-slate-700">
                      Local Image Asset (Drop, Paste, or Choose PNG, JPEG, WEBP · Max 1 MiB)
                    </span>
                    {preparedAssetProof && (
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="asset-file-replace"
                          className="cursor-pointer text-xs font-medium text-indigo-700 hover:underline"
                        >
                          Replace
                          <input
                            id="asset-file-replace"
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleAssetFileSelect}
                            disabled={compressingAsset}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleProcessAssetFile(null)}
                          className="text-xs font-medium text-red-600 hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>

                  {preparedAssetProof ? (
                    <div className="mt-2.5 space-y-2">
                      {assetProofPreviewUrl && (
                        <div className="flex justify-center bg-slate-950/5 p-2 rounded">
                          <img
                            src={assetProofPreviewUrl}
                            alt={preparedAssetProof.fileName}
                            className="max-h-32 rounded object-contain shadow-xs"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                      <div className="text-left font-mono text-[11px] text-emerald-800 space-y-0.5">
                        <p>File: {preparedAssetProof.fileName} ({preparedAssetProof.mimeType})</p>
                        {assetOriginalSize && (
                          <p className="text-slate-500">
                            Original: {Math.round(assetOriginalSize / 1024)} KB → Stored: {Math.ceil(preparedAssetProof.sizeBytes / 1024)} KB
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-slate-500">
                      Drop image here, press Ctrl+V to paste, or browse below.
                    </div>
                  )}

                  {!preparedAssetProof && (
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        id="asset-url-input"
                        type="url"
                        value={assetUrl}
                        onChange={(e) => setAssetUrl(e.target.value)}
                        placeholder="Or enter https:// URL..."
                        className="flex-1 rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                      />
                      <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{compressingAsset ? "Compressing..." : "Choose Image"}</span>
                        <input
                          id="asset-file-input"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleAssetFileSelect}
                          disabled={compressingAsset}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={actionBusy || compressingAsset}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add Asset Link</span>
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>

        {/* Right Column: Review Comments & Approve / Request Changes */}
        <div className="lg:col-span-5">
          <section
            aria-labelledby="review-heading"
            className="rounded-lg border border-[#E5E1D8] bg-white p-5"
          >
            <h2 id="review-heading" className="text-sm font-semibold text-slate-900">
              Review & Sign-Off
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Approve or request changes with verified reviewer identity and server timestamps.
            </p>

            {canEdit ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-md border border-[#EFECE4] bg-[#FAF8F5] px-3 py-2 text-xs text-slate-700">
                  <span className="text-slate-500">Verified Reviewer: </span>
                  <span className="font-medium text-slate-900">{session.displayName}</span>{" "}
                  <span className="font-mono text-[11px] text-slate-500">({session.email})</span>
                </div>

                <div>
                  <label
                    htmlFor="review-note-textarea"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Review Note
                  </label>
                  <textarea
                    id="review-note-textarea"
                    rows={3}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Record artwork feedback, print spec checks, or approval notes..."
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
                  />
                </div>

                {reviewError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {reviewError}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handlePostReview("Approve")}
                    className="rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-emerald-700 whitespace-nowrap"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handlePostReview("Request Changes")}
                    className="rounded-md bg-amber-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-amber-700 whitespace-nowrap"
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handlePostReview("Comment")}
                    className="rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
                  >
                    Post Comment
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-3 rounded-md border border-[#EFECE4] bg-[#FAF8F5] px-3 py-2.5 text-xs text-slate-600">
                Read-only view ({session.role} role{workspaceId === "surasa-demo" ? " in Demo Sandbox" : ""}). Contact a workspace owner for editor access to post reviews or edit deliverables.
              </p>
            )}

            <div className="mt-6 border-t border-[#EFECE4] pt-4">
              <h3 className="text-xs font-semibold text-slate-700">
                Review History ({reviews.length})
              </h3>
              <ul className="mt-3 divide-y divide-[#EFECE4]">
                {reviews.length === 0 ? (
                  <li className="py-3 text-xs text-slate-500">No reviews recorded yet.</li>
                ) : (
                  reviews.map((entry) => (
                    <li key={entry.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            entry.action === "Approve"
                              ? "text-emerald-800"
                              : entry.action === "Request Changes"
                                ? "text-amber-800"
                                : "text-slate-900"
                          }`}
                        >
                          {entry.action}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {formatTimestamp(entry.timestamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {entry.author}
                        {entry.authorEmail ? ` (${entry.authorEmail})` : ""}
                      </p>
                      {entry.note && (
                        <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                          {entry.note}
                        </p>
                      )}
                    </li>
                  ))
                )}
              </ul>
            </div>
          </section>
        </div>
      </div>

      <TaskFormModal
        open={taskModalOpen}
        initialTask={editingTask}
        defaultProjectId={project.id}
        projects={allProjects}
        roster={roster}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onSubmit={async (values) => {
          setStaleConflictMsg("");
          setOpErrorMsg("");
          if (editingTask) {
            try {
              await onUpdateTask(editingTask.id, editingTask.version, values);
            } catch (err) {
              handleActionError(err, "Unable to update task.");
              throw err;
            }
          } else {
            await onCreateTask(values);
          }
        }}
      />

      {assetPreviewProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {assetPreviewProof.record.fileName}
                </h3>
                <p className="text-xs text-slate-500">
                  {assetPreviewProof.record.mimeType} · {Math.round(assetPreviewProof.record.sizeBytes / 1024)} KB · Uploaded by {assetPreviewProof.record.uploadedByName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssetPreviewProof(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 flex justify-center bg-slate-950/5 p-4 rounded-lg">
              <img
                src={assetPreviewProof.objectUrl}
                alt={assetPreviewProof.record.fileName}
                className="max-h-[60vh] max-w-full rounded object-contain shadow-md"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => triggerSafeProofDownload(assetPreviewProof.record)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download Image
              </button>
              <button
                type="button"
                onClick={() => setAssetPreviewProof(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
