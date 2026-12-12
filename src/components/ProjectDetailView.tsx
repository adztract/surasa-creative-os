import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Check,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  PROJECT_STAGES,
  type AssetLink,
  type ChecklistItem,
  type Project,
  type ProjectStage,
  type ReviewActionType,
  type ReviewEntry,
} from "../types";
import { downloadMarkdownFile, projectToMarkdown } from "../utils/markdown";
import { normalizeSafeHttpUrl } from "../utils/url";
import { PriorityLabel, StageLabel, formatTimestamp } from "./StageText";

interface ProjectDetailViewProps {
  project: Project;
  onBackToProjects: () => void;
  onEditProject: () => void;
  onDeleteProject: (projectId: string) => void;
  onUpdateProject: (updated: Project) => void;
}

export function ProjectDetailView({
  project,
  onBackToProjects,
  onEditProject,
  onDeleteProject,
  onUpdateProject,
}: ProjectDetailViewProps) {
  const [newChecklistLabel, setNewChecklistLabel] = useState("");
  const [assetLabel, setAssetLabel] = useState("");
  const [assetVersion, setAssetVersion] = useState("v1.0");
  const [assetUrl, setAssetUrl] = useState("");
  const [assetError, setAssetError] = useState("");

  const [reviewerName, setReviewerName] = useState("Studio Reviewer");
  const [reviewNote, setReviewNote] = useState("");
  const [reviewError, setReviewError] = useState("");

  const [exportFeedback, setExportFeedback] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const completedCount = project.checklist.filter((item) => item.completed).length;

  const handleStageChange = (newStage: ProjectStage) => {
    onUpdateProject({
      ...project,
      stage: newStage,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleChecklistItem = (itemId: string) => {
    const nextChecklist = project.checklist.map((item) =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    onUpdateProject({
      ...project,
      checklist: nextChecklist,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddChecklistItem = (event: FormEvent) => {
    event.preventDefault();
    const label = newChecklistLabel.trim();
    if (!label) return;
    const item: ChecklistItem = {
      id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      completed: false,
    };
    onUpdateProject({
      ...project,
      checklist: [...project.checklist, item],
      updatedAt: new Date().toISOString(),
    });
    setNewChecklistLabel("");
  };

  const handleRemoveChecklistItem = (itemId: string) => {
    onUpdateProject({
      ...project,
      checklist: project.checklist.filter((item) => item.id !== itemId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddAssetLink = (event: FormEvent) => {
    event.preventDefault();
    setAssetError("");

    const label = assetLabel.trim();
    const version = assetVersion.trim() || "v1.0";
    const safeUrl = normalizeSafeHttpUrl(assetUrl);

    if (!label) {
      setAssetError("Enter an asset label before adding.");
      return;
    }
    if (!safeUrl) {
      setAssetError("Enter a valid http:// or https:// URL.");
      return;
    }

    const newLink: AssetLink = {
      id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      url: safeUrl,
      version,
      addedAt: new Date().toISOString(),
    };

    onUpdateProject({
      ...project,
      assetLinks: [newLink, ...project.assetLinks],
      updatedAt: new Date().toISOString(),
    });

    setAssetLabel("");
    setAssetUrl("");
    setAssetVersion("v1.0");
  };

  const handleRemoveAssetLink = (assetId: string) => {
    onUpdateProject({
      ...project,
      assetLinks: project.assetLinks.filter((a) => a.id !== assetId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRecordReview = (action: ReviewActionType) => {
    setReviewError("");
    const author = reviewerName.trim() || "Studio Reviewer";
    const note = reviewNote.trim();

    if ((action === "Comment" || action === "Request Changes") && !note) {
      setReviewError(
        action === "Request Changes"
          ? "Add a short note explaining the requested changes."
          : "Enter a review comment before posting."
      );
      return;
    }

    const entry: ReviewEntry = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      author,
      note: note || (action === "Approve" ? "Approved for next production step." : ""),
      timestamp: new Date().toISOString(),
    };

    let nextStage = project.stage;
    if (action === "Approve") nextStage = "Approved";
    if (action === "Request Changes") nextStage = "Changes Requested";

    onUpdateProject({
      ...project,
      stage: nextStage,
      reviews: [entry, ...project.reviews],
      updatedAt: entry.timestamp,
    });
    setReviewNote("");
  };

  const handleExportMarkdown = () => {
    const md = projectToMarkdown(project);
    downloadMarkdownFile(project.name, md);
    setExportFeedback(true);
    window.setTimeout(() => setExportFeedback(false), 2000);
  };

  return (
    <div className="space-y-6">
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

            <button
              type="button"
              onClick={onEditProject}
              className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit Project</span>
            </button>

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
                  onClick={() => onDeleteProject(project.id)}
                  className="rounded bg-red-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-red-700"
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
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {project.name}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              <span>{project.campaignBrand}</span>
              <span aria-hidden="true">·</span>
              <span>{project.deliverableType}</span>
              <span aria-hidden="true">·</span>
              <PriorityLabel priority={project.priority} />
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Due {project.dueDate}</span>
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
            <label htmlFor="detail-stage-select" className="sr-only">
              Change project stage
            </label>
            <select
              id="detail-stage-select"
              value={project.stage}
              onChange={(e) => handleStageChange(e.target.value as ProjectStage)}
              className="rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            >
              {PROJECT_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Main Two-Column Content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Brief, Checklist, Asset Links */}
        <div className="space-y-6 lg:col-span-7">
          {/* Brief */}
          <section aria-labelledby="brief-heading" className="rounded-lg border border-[#E5E1D8] bg-white p-5">
            <h2 id="brief-heading" className="text-sm font-semibold text-slate-900">
              Creative Brief
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {project.brief || "No creative brief recorded yet. Use Edit Project or AI Studio to draft one."}
            </p>
          </section>

          {/* Deliverable & Preflight Checklist */}
          <section aria-labelledby="checklist-heading" className="rounded-lg border border-[#E5E1D8] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 id="checklist-heading" className="text-sm font-semibold text-slate-900">
                Deliverable & Preflight Checklist
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-600">
                {completedCount} / {project.checklist.length} done
              </span>
            </div>

            <ul className="mt-4 divide-y divide-[#EFECE4]">
              {project.checklist.length === 0 ? (
                <li className="py-4 text-xs text-slate-500">
                  No checklist steps added yet. Add artwork, copy, or preflight checks below.
                </li>
              ) : (
                project.checklist.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                    <label className="flex flex-1 cursor-pointer items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={item.completed}
                        onChange={() => handleToggleChecklistItem(item.id)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                      />
                      <span className={item.completed ? "text-slate-400 line-through" : "text-slate-800"}>
                        {item.label}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveChecklistItem(item.id)}
                      aria-label={`Remove checklist item: ${item.label}`}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))
              )}
            </ul>

            <form onSubmit={handleAddChecklistItem} className="mt-4 flex gap-2 border-t border-[#EFECE4] pt-4">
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
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add</span>
              </button>
            </form>
          </section>

          {/* Asset Reference Links */}
          <section aria-labelledby="assets-heading" className="rounded-lg border border-[#E5E1D8] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 id="assets-heading" className="text-sm font-semibold text-slate-900">
                Asset Reference Links
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {project.assetLinks.length} links
              </span>
            </div>

            <ul className="mt-4 divide-y divide-[#EFECE4]">
              {project.assetLinks.length === 0 ? (
                <li className="py-4 text-xs text-slate-500">
                  No asset links attached yet. Add safe http(s) design or proof links below.
                </li>
              ) : (
                project.assetLinks.map((asset) => {
                  const safeHref = normalizeSafeHttpUrl(asset.url);
                  return (
                    <li key={asset.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {safeHref ? (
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
                          {asset.url}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAssetLink(asset.id)}
                        aria-label={`Remove link ${asset.label}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })
              )}
            </ul>

            <form onSubmit={handleAddAssetLink} className="mt-4 space-y-3 border-t border-[#EFECE4] pt-4">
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
              <div className="flex gap-2">
                <label htmlFor="asset-url-input" className="sr-only">
                  Asset URL (https://)
                </label>
                <input
                  id="asset-url-input"
                  type="url"
                  value={assetUrl}
                  onChange={(e) => setAssetUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Link</span>
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right Column: Review Comments & Approve / Request Changes */}
        <div className="lg:col-span-5">
          <section aria-labelledby="review-heading" className="rounded-lg border border-[#E5E1D8] bg-white p-5">
            <h2 id="review-heading" className="text-sm font-semibold text-slate-900">
              Review & Sign-Off
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Approve or request changes to update project stage with a timestamped record.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="reviewer-name-input" className="block text-xs font-medium text-slate-700">
                  Reviewer Name
                </label>
                <input
                  id="reviewer-name-input"
                  type="text"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="review-note-textarea" className="block text-xs font-medium text-slate-700">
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
                  onClick={() => handleRecordReview("Approve")}
                  className="rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-700 whitespace-nowrap"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleRecordReview("Request Changes")}
                  className="rounded-md bg-amber-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-amber-700 whitespace-nowrap"
                >
                  Request Changes
                </button>
                <button
                  type="button"
                  onClick={() => handleRecordReview("Comment")}
                  className="rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
                >
                  Post Comment
                </button>
              </div>
            </div>

            <div className="mt-6 border-t border-[#EFECE4] pt-4">
              <h3 className="text-xs font-semibold text-slate-700">
                Review History ({project.reviews.length})
              </h3>
              <ul className="mt-3 divide-y divide-[#EFECE4]">
                {project.reviews.length === 0 ? (
                  <li className="py-3 text-xs text-slate-500">
                    No reviews recorded yet.
                  </li>
                ) : (
                  project.reviews.map((entry) => (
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
                      <p className="mt-0.5 text-xs text-slate-500">{entry.author}</p>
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
    </div>
  );
}
