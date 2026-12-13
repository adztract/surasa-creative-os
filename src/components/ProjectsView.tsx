import { Search, Plus, X } from "lucide-react";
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
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filtered = projects.filter((project) => {
    if (stageFilter !== "All" && project.stage !== stageFilter) return false;
    if (typeFilter !== "All" && project.deliverableType !== typeFilter) return false;
    if (normalizedQuery) {
      const haystack = `${project.name} ${project.campaignBrand} ${project.brief}`.toLowerCase();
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">Campaign & Production Registry</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Projects
          </h1>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Project</span>
          </button>
        )}
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#E5E1D8] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by project, brand, or brief..."
            aria-label="Search projects"
            className="w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="filter-stage-select"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Stage
            </label>
            <select
              id="filter-stage-select"
              value={stageFilter}
              onChange={(e) => onStageFilterChange(e.target.value as ProjectStage | "All")}
              className="rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            >
              <option value="All">All Stages</option>
              {PROJECT_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {stage}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="filter-type-select"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Type
            </label>
            <select
              id="filter-type-select"
              value={typeFilter}
              onChange={(e) => onTypeFilterChange(e.target.value as DeliverableType | "All")}
              className="rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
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
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Projects Table */}
      <div className="rounded-lg border border-[#E5E1D8] bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {projects.length === 0
                ? "No projects in workspace yet"
                : "No projects match your current filters"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {projects.length === 0
                ? canEdit
                  ? "Create your first creative campaign or import a legacy JSON export in Settings."
                  : "No shared projects have been added to this workspace yet."
                : "Try adjusting your search keywords, stage, or deliverable type."}
            </p>
            <div className="mt-4 flex items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  Clear Filters
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={onOpenCreateModal}
                  className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>New Project</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7E4DC] bg-[#FAF8F5] text-xs font-medium text-slate-600">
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
                  <th scope="col" className="py-2.5 pl-3 pr-5 text-right">
                    Due Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {filtered.map((project) => {
                  const doneCount = project.checklist.filter((c) => c.completed).length;
                  const totalCount = project.checklist.length;
                  return (
                    <tr
                      key={project.id}
                      onClick={() => onOpenProject(project.id)}
                      className="cursor-pointer transition-colors hover:bg-[#FAF8F5]"
                    >
                      <td className="py-2.5 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProject(project.id);
                          }}
                          className="text-left font-medium text-slate-900 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                        >
                          {project.name}
                        </button>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-600">
                        <span>{project.campaignBrand}</span>
                        {project.isSample && (
                          <span className="ml-1.5 text-slate-400">· Sample</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                        {project.deliverableType}
                      </td>
                      <td className="px-3 py-2.5">
                        <StageLabel stage={project.stage} />
                      </td>
                      <td className="px-3 py-2.5">
                        <PriorityLabel priority={project.priority} />
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {doneCount}/{totalCount}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {project.dueDate}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
