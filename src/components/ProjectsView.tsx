import { useState } from "react";
import {
  ArrowRight,
  Calendar,
  CheckSquare,
  Eye,
  FileText,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  DELIVERABLE_TYPES,
  PROJECT_STAGES,
  type DeliverableType,
  type Project,
  type ProjectStage,
} from "../types";
import { PriorityLabel, StageLabel } from "./StageText";

interface ProjectsViewProps {
  projects: Project[];
  canEdit: boolean;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  stageFilter: ProjectStage | "All";
  onStageFilterChange: (stage: ProjectStage | "All") => void;
  typeFilter: DeliverableType | "All";
  onTypeFilterChange: (type: DeliverableType | "All") => void;
  onOpenProject: (projectId: string) => void;
  onOpenCreateModal: () => void;
}

const stageColors: Record<ProjectStage, string> = {
  Brief: "#777777",
  "In Design": "#265dea",
  "In Review": "#b46a02",
  "Changes Requested": "#bd4840",
  Approved: "#07855d",
  Delivered: "#6a51aa",
};

export function ProjectsView({
  projects,
  canEdit,
  searchQuery,
  onSearchChange,
  stageFilter,
  onStageFilterChange,
  typeFilter,
  onTypeFilterChange,
  onOpenProject,
  onOpenCreateModal,
}: ProjectsViewProps) {
  const [viewMode, setViewMode] = useState<"preview" | "table">("preview");
  const [previewProject, setPreviewProject] = useState<Project | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filtered = projects.filter((project) => {
    if (stageFilter !== "All" && project.stage !== stageFilter) return false;
    if (typeFilter !== "All" && project.deliverableType !== typeFilter) return false;
    if (normalizedQuery) {
      const haystack = `${project.name} ${project.campaignBrand} ${project.projectType ?? ''} ${project.brief}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const hasActiveFilters =
    normalizedQuery.length > 0 || stageFilter !== "All" || typeFilter !== "All";

  const clearFilters = () => {
    onSearchChange("");
    onStageFilterChange("All");
    onTypeFilterChange("All");
  };

  return (
    <div className="workspace-page">
      {/* Page Heading */}
      <header className="workspace-page-heading">
        <div>
          <p className="workspace-eyebrow">Campaign & Production Registry</p>
          <h1>Projects</h1>
          <p>Live creative campaigns, deliverable pipelines, and client registries.</p>
        </div>
        {canEdit && (
          <button type="button" className="workspace-primary" onClick={onOpenCreateModal}>
            <Plus size={18} aria-hidden="true" /> New project
          </button>
        )}
      </header>

      {/* Search, Filters, and View Switcher Bar */}
      <div className="workspace-card p-4">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search by project, brand, or brief..."
              aria-label="Search projects"
              className="w-full rounded-md border border-[var(--ws-border)] bg-[#faf8f5] py-2 pl-9 pr-3 text-sm text-[var(--ws-ink)] placeholder:text-stone-400 focus:border-stone-900 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Stage filter */}
            <div className="flex items-center gap-2">
              <label htmlFor="filter-stage-select" className="text-xs font-medium text-stone-600 whitespace-nowrap">
                Stage
              </label>
              <select
                id="filter-stage-select"
                value={stageFilter}
                onChange={(e) => onStageFilterChange(e.target.value as ProjectStage | "All")}
                className="rounded-md border border-[var(--ws-border)] bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-900 focus:outline-none"
              >
                <option value="All">All Stages</option>
                {PROJECT_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </div>

            {/* Type filter */}
            <div className="flex items-center gap-2">
              <label htmlFor="filter-type-select" className="text-xs font-medium text-stone-600 whitespace-nowrap">
                Type
              </label>
              <select
                id="filter-type-select"
                value={typeFilter}
                onChange={(e) => onTypeFilterChange(e.target.value as DeliverableType | "All")}
                className="rounded-md border border-[var(--ws-border)] bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-900 focus:outline-none"
              >
                <option value="All">All Types</option>
                {DELIVERABLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}

            {/* View Mode Toggle: Preview Cards vs Table */}
            <div className="flex items-center rounded-lg border border-[var(--ws-border)] bg-stone-100 p-0.5" role="group" aria-label="Projects view mode">
              <button
                type="button"
                onClick={() => setViewMode("preview")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewMode === "preview"
                    ? "bg-white text-[var(--ws-ink)] shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
                aria-pressed={viewMode === "preview"}
                title="Preview cards mode"
              >
                <LayoutGrid size={14} aria-hidden="true" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewMode === "table"
                    ? "bg-white text-[var(--ws-ink)] shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
                aria-pressed={viewMode === "table"}
                title="Table list mode"
              >
                <List size={14} aria-hidden="true" />
                <span>Table</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content: Preview Cards Grid OR Compact Table */}
      {filtered.length === 0 ? (
        <div className="workspace-card p-12 text-center">
          <FolderKanban className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-stone-900">
            {projects.length === 0
              ? "No projects in workspace yet"
              : "No projects match your current filters"}
          </h2>
          <p className="mt-1 text-xs text-stone-500">
            {projects.length === 0
              ? canEdit
                ? "Create your first creative campaign or import a legacy JSON export in Settings."
                : "No shared projects have been added to this workspace yet."
              : "Try adjusting your search keywords, stage, or deliverable type."}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-md border border-[var(--ws-border)] bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Clear Filters
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={onOpenCreateModal}
                className="workspace-primary text-xs"
              >
                <Plus size={16} aria-hidden="true" />
                <span>New Project</span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === "preview" ? (
        /* Preview Cards Grid */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project) => {
            const doneCount = project.checklist.filter((c) => c.completed).length;
            const totalCount = project.checklist.length;
            const checklistPct = totalCount ? Math.round((100 * doneCount) / totalCount) : 0;
            const hasAssets = project.assetLinks && project.assetLinks.length > 0;

            return (
              <article
                key={project.id}
                className="workspace-card flex flex-col justify-between p-5 transition-all hover:border-stone-400 hover:shadow-xs group"
              >
                <div>
                  {/* Card Header: Brand, Type, and Stage */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-stone-500 truncate">
                      {project.campaignBrand || "Internal"} · {project.projectType ?? project.deliverableType}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap text-stone-800">
                      <i
                        className="workspace-status-dot"
                        style={{ background: stageColors[project.stage] || "#777777" }}
                        aria-hidden="true"
                      />
                      <span>{project.stage}</span>
                    </span>
                  </div>

                  {/* Title & Sample badge */}
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="text-left font-bold text-base text-stone-900 hover:text-stone-600 focus-visible:outline-2"
                    >
                      {project.name}
                    </button>
                    {project.isSample && (
                      <span className="ml-2 text-[11px] font-medium text-stone-400">Sample</span>
                    )}
                  </div>

                  {/* Brief Excerpt */}
                  <p className="mt-2 text-xs text-stone-600 line-clamp-2 leading-relaxed">
                    {project.brief || "No brief details recorded."}
                  </p>
                </div>

                {/* Card Footer: Checklist, Metadata, and Quick Preview Actions */}
                <div className="mt-4 pt-3.5 border-t border-[var(--ws-border)]">
                  {/* Checklist progress */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-stone-500 font-medium">
                      <span>Preflight Checklist</span>
                      <span>
                        {doneCount}/{totalCount} ({checklistPct}%)
                      </span>
                    </div>
                    <progress
                      value={doneCount}
                      max={Math.max(totalCount, 1)}
                      className="w-full"
                      aria-label={`${project.name} checklist progress`}
                    />
                  </div>

                  {/* Due date, Priority & Asset count */}
                  <div className="mt-3 flex items-center justify-between text-xs text-stone-500">
                    <div className="flex items-center gap-1.5">
                      <Calendar size={13} className="text-stone-400" aria-hidden="true" />
                      <span className="font-mono text-[11px] font-medium text-stone-700">
                        {project.dueDate || "No deadline"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <PriorityLabel priority={project.priority} />
                      {hasAssets && (
                        <span className="text-[11px] text-stone-400 font-medium">
                          {project.assetLinks.length} proof{project.assetLinks.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="mt-3.5 flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => setPreviewProject(project)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-stone-900 transition-colors"
                      title="Quick preview project brief and checklist"
                    >
                      <Eye size={14} aria-hidden="true" />
                      <span>Quick preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-stone-900 hover:text-stone-700 transition-colors"
                      title="Open project workspace"
                    >
                      <span>Open</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="workspace-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--ws-border)] bg-[#faf8f5] text-xs font-semibold text-stone-600">
                  <th scope="col" className="py-2.5 pl-5 pr-3">
                    Project Name
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Campaign / Brand
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Type
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Stage
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Priority
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Checklist
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Due Date
                  </th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4]">
                {filtered.map((project) => {
                  const doneCount = project.checklist.filter((c) => c.completed).length;
                  const totalCount = project.checklist.length;
                  return (
                    <tr
                      key={project.id}
                      onClick={() => onOpenProject(project.id)}
                      className="cursor-pointer transition-colors hover:bg-[#fafaf8]"
                    >
                      <td className="py-2.5 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProject(project.id);
                          }}
                          className="text-left font-semibold text-stone-900 hover:text-stone-600 focus-visible:outline-2"
                        >
                          {project.name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-stone-600">
                        <span>{project.campaignBrand}</span>
                        {project.isSample && (
                          <span className="ml-1.5 text-stone-400">· Sample</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-stone-700 whitespace-nowrap">
                        {project.projectType ?? project.deliverableType}
                      </td>
                      <td className="px-3 py-2.5">
                        <StageLabel stage={project.stage} />
                      </td>
                      <td className="px-3 py-2.5">
                        <PriorityLabel priority={project.priority} />
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-stone-600 whitespace-nowrap">
                        {doneCount}/{totalCount}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-stone-700 whitespace-nowrap">
                        {project.dueDate || "—"}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewProject(project);
                          }}
                          className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                          title="Quick preview"
                        >
                          <Eye size={13} aria-hidden="true" />
                          <span>Preview</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Instant Project Quick Preview Modal Drawer */}
      {previewProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview of project ${previewProject.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-xl border border-[var(--ws-border)] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[var(--ws-border)] p-5 bg-[#faf8f5]">
              <div className="min-w-0 pr-4">
                <div className="flex items-center gap-2 text-xs font-medium text-stone-500">
                  <span>{previewProject.campaignBrand || "Internal"}</span>
                  <span>·</span>
                  <span>{previewProject.deliverableType}</span>
                </div>
                <h2 className="mt-1 text-lg font-bold text-stone-900 truncate">
                  {previewProject.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProject(null)}
                className="workspace-icon-button -mr-1 -mt-1"
                aria-label="Close preview"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Status & Priority Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-stone-50 border border-[var(--ws-border)] text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-stone-500 font-medium">Stage:</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-stone-800">
                    <i
                      className="workspace-status-dot"
                      style={{ background: stageColors[previewProject.stage] || "#777777" }}
                      aria-hidden="true"
                    />
                    {previewProject.stage}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-stone-500 font-medium">Priority:</span>
                  <PriorityLabel priority={previewProject.priority} />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-stone-500 font-medium">Due Date:</span>
                  <span className="font-mono font-medium text-stone-800">
                    {previewProject.dueDate || "No deadline"}
                  </span>
                </div>
              </div>

              {/* Creative Brief */}
              <div>
                <h3 className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                  Creative Brief
                </h3>
                <div className="mt-2 p-3.5 rounded-lg border border-stone-200 bg-[#fdfdfc] text-xs text-stone-800 leading-relaxed whitespace-pre-wrap font-sans">
                  {previewProject.brief || "No brief details provided for this project."}
                </div>
              </div>

              {/* Preflight Checklist Summary */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <h3 className="font-bold text-stone-500 uppercase tracking-wider">
                    Checklist (
                    {previewProject.checklist.filter((c) => c.completed).length}/
                    {previewProject.checklist.length} Completed)
                  </h3>
                  <span className="text-[11px] font-mono text-stone-400">
                    {previewProject.checklist.length
                      ? `${Math.round(
                          (100 * previewProject.checklist.filter((c) => c.completed).length) /
                            previewProject.checklist.length
                        )}%`
                      : "No checks"}
                  </span>
                </div>
                <ul className="mt-2 space-y-1.5 rounded-lg border border-[var(--ws-border)] bg-white p-3 max-h-44 overflow-y-auto">
                  {previewProject.checklist.length === 0 ? (
                    <li className="text-xs text-stone-400 italic">No checklist items defined.</li>
                  ) : (
                    previewProject.checklist.map((item) => (
                      <li key={item.id} className="flex items-center gap-2 text-xs">
                        <CheckSquare
                          size={15}
                          className={item.completed ? "text-emerald-600" : "text-stone-300"}
                          aria-hidden="true"
                        />
                        <span
                          className={
                            item.completed ? "line-through text-stone-400" : "text-stone-800"
                          }
                        >
                          {item.label}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              </div>

              {/* Attached Asset Links & Proofs */}
              {previewProject.assetLinks && previewProject.assetLinks.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                    Proofs & Reference Assets ({previewProject.assetLinks.length})
                  </h3>
                  <ul className="mt-2 space-y-1 rounded-lg border border-[var(--ws-border)] bg-white p-3 max-h-36 overflow-y-auto">
                    {previewProject.assetLinks.map((asset) => (
                      <li
                        key={asset.id}
                        className="flex items-center justify-between gap-2 text-xs text-stone-700 py-1"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <FileText size={14} className="text-stone-400 shrink-0" aria-hidden="true" />
                          <span className="font-medium truncate">{asset.label}</span>
                          <span className="text-stone-400 text-[11px]">v{asset.version}</span>
                        </div>
                        <span className="text-[11px] font-mono text-stone-400 shrink-0">
                          {asset.proofFileId ? "Local proof" : "External link"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--ws-border)] p-4 bg-stone-50">
              <button
                type="button"
                onClick={() => setPreviewProject(null)}
                className="rounded-md border border-[var(--ws-border)] bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = previewProject.id;
                  setPreviewProject(null);
                  onOpenProject(id);
                }}
                className="workspace-primary text-xs"
              >
                <span>Open Full Project Workspace</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
