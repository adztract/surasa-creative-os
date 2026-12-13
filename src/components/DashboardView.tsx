import { ArrowRight, Plus } from "lucide-react";
import { PROJECT_STAGES, type Project, type ProjectStage, type WorkspaceId } from "../types";
import { StageLabel, PriorityLabel } from "./StageText";

interface DashboardViewProps {
  projects: Project[];
  canEdit: boolean;
  workspaceId: WorkspaceId;
  onOpenProject: (projectId: string) => void;
  onFilterByStage: (stage: ProjectStage) => void;
  onOpenCreateModal: () => void;
  onGoToProjects: () => void;
}

function getDaysUntil(dueDateStr: string): number | null {
  if (!dueDateStr) return null;
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = dueDateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d);
  return Math.round((target.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDueDelta(days: number | null): { text: string; urgent: boolean } {
  if (days === null) return { text: "—", urgent: false };
  if (days < 0) return { text: `${Math.abs(days)}d overdue`, urgent: true };
  if (days === 0) return { text: "Due today", urgent: true };
  if (days === 1) return { text: "1d left", urgent: true };
  if (days <= 4) return { text: `${days}d left`, urgent: true };
  return { text: `${days}d left`, urgent: false };
}

export function DashboardView({
  projects,
  canEdit,
  workspaceId,
  onOpenProject,
  onFilterByStage,
  onOpenCreateModal,
  onGoToProjects,
}: DashboardViewProps) {
  const stageCounts = PROJECT_STAGES.map((stage) => ({
    stage,
    count: projects.filter((p) => p.stage === stage).length,
  }));

  const activeProjects = projects.filter((p) => p.stage !== "Delivered");
  const reviewAttentionCount = projects.filter(
    (p) => p.stage === "In Review" || p.stage === "Changes Requested"
  ).length;

  const totalChecklist = projects.reduce((sum, p) => sum + p.checklist.length, 0);
  const completedChecklist = projects.reduce(
    (sum, p) => sum + p.checklist.filter((item) => item.completed).length,
    0
  );
  const checklistRate =
    totalChecklist > 0 ? Math.round((completedChecklist / totalChecklist) * 100) : 0;

  const upcomingDeadlines = [...activeProjects]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 8);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {workspaceId === "surasa-demo"
              ? "Isolated Demo Sandbox (Read/Test Copy)"
              : "Surasa Lanka Shared Creative Operations"}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Production Dashboard
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onGoToProjects}
            className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
          >
            All Projects
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>New Project</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Summary Metrics */}
      <section aria-label="Workspace Summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[#E5E1D8] bg-white px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Active Campaigns</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {activeProjects.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {projects.length} total shared records
            </p>
          </div>

          <div className="rounded-lg border border-[#E5E1D8] bg-white px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Awaiting Review or Revision</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {reviewAttentionCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">In Review or Changes Requested</p>
          </div>

          <div className="rounded-lg border border-[#E5E1D8] bg-white px-5 py-4">
            <p className="text-xs font-medium text-slate-500">Preflight & Deliverable Readiness</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
              {checklistRate}%
            </p>
            <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              {completedChecklist} / {totalChecklist} checklist items complete
            </p>
          </div>
        </div>
      </section>

      {/* Projects by Stage */}
      <section aria-labelledby="stage-counts-heading">
        <div className="flex items-center justify-between mb-3">
          <h2 id="stage-counts-heading" className="text-sm font-semibold text-slate-900">
            Projects by Stage
          </h2>
          <span className="text-xs text-slate-500">Select a stage to filter</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {stageCounts.map(({ stage, count }) => (
            <button
              key={stage}
              type="button"
              onClick={() => onFilterByStage(stage)}
              className="group flex flex-col justify-between rounded-lg border border-[#E5E1D8] bg-white p-4 text-left transition-colors hover:border-indigo-400 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <StageLabel stage={stage} />
              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                  {count}
                </span>
                <ArrowRight
                  className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600"
                  aria-hidden="true"
                />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Upcoming Deadlines */}
      <section
        aria-labelledby="upcoming-deadlines-heading"
        className="rounded-lg border border-[#E5E1D8] bg-white"
      >
        <div className="flex items-center justify-between border-b border-[#E7E4DC] px-5 py-4">
          <div>
            <h2 id="upcoming-deadlines-heading" className="text-sm font-semibold text-slate-900">
              Upcoming Deadlines
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Active deliverables ordered chronologically by target due date
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {upcomingDeadlines.length} active
          </span>
        </div>

        {upcomingDeadlines.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-800">No upcoming active deadlines</p>
            <p className="mt-1 text-xs text-slate-500">
              {canEdit
                ? "Create a new creative project, move an existing campaign out of Delivered, or import legacy JSON records in Settings."
                : "No active shared projects are scheduled yet."}
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={onOpenCreateModal}
                className="mt-4 inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Project</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E7E4DC] bg-[#FAF8F5] text-xs font-medium text-slate-600">
                  <th scope="col" className="py-2.5 pl-5 pr-3">
                    Project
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
                    Due Date
                  </th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 text-right">
                    Window
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {upcomingDeadlines.map((project) => {
                  const delta = formatDueDelta(getDaysUntil(project.dueDate));
                  return (
                    <tr key={project.id} className="transition-colors hover:bg-[#FAF8F5]">
                      <td className="py-3 pl-5 pr-3">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project.id)}
                          className="text-left font-medium text-slate-900 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                        >
                          {project.name}
                        </button>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                          <span>{project.campaignBrand}</span>
                          {project.isSample && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-400">Sample</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {project.deliverableType}
                      </td>
                      <td className="px-3 py-3">
                        <StageLabel stage={project.stage} />
                      </td>
                      <td className="px-3 py-3">
                        <PriorityLabel priority={project.priority} />
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {project.dueDate}
                      </td>
                      <td
                        className={`py-3 pl-3 pr-5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                          delta.urgent ? "font-medium text-amber-800" : "text-slate-500"
                        }`}
                      >
                        {delta.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
