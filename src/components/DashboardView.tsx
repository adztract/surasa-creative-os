import { ArrowRight, CheckSquare, ClipboardCheck, FolderKanban, Layers3, Plus, Sparkles } from "lucide-react";
import { PROJECT_STAGES, type Project, type ProjectStage, type WorkspaceTask } from "../types";
import { COLOMBO_TIME_ZONE, getColomboTodayDateStr } from "../utils/colomboTime";
import { rankWorkspaceTasks } from "../utils/priorityEngine";

interface DashboardViewProps {
  projects: Project[];
  tasks: WorkspaceTask[];
  tasksLoading: boolean;
  displayName: string;
  canEdit: boolean;
  onOpenProject: (projectId: string) => void;
  onFilterByStage: (stage: ProjectStage) => void;
  onOpenCreateModal: () => void;
  onGoToProjects: () => void;
  onGoToPlanner: () => void;
  onOpenTask: (taskId: string) => void;
}

const stageColors: Record<ProjectStage, string> = {
  Brief: "#777777",
  "In Design": "#265dea",
  "In Review": "#b46a02",
  "Changes Requested": "#bd4840",
  Approved: "#07855d",
  Delivered: "#6a51aa",
};

const dashboardDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: COLOMBO_TIME_ZONE, weekday: "long", month: "long", day: "numeric",
});
const shortDate = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short", day: "numeric" });

function checklistProgress(project: Project) {
  return project.checklist.length
    ? Math.round(100 * project.checklist.filter((item) => item.completed).length / project.checklist.length)
    : null;
}

export function DashboardView({
  projects, tasks, tasksLoading, displayName, canEdit, onOpenProject, onFilterByStage,
  onOpenCreateModal, onGoToProjects, onGoToPlanner, onOpenTask,
}: DashboardViewProps) {
  const now = new Date();
  const today = getColomboTodayDateStr(now);
  const stageCounts = PROJECT_STAGES.map((stage) => ({
    stage, count: projects.filter((project) => project.stage === stage).length,
  }));
  const active = projects.filter((project) => project.stage !== "Delivered");
  const inReview = projects.filter((project) => project.stage === "In Review").length;
  const revisions = projects.filter((project) => project.stage === "Changes Requested").length;
  const checklist = projects.flatMap((project) => project.checklist);
  const completed = checklist.filter((item) => item.completed).length;
  const currentTasks = tasks.filter((task) => !task.archived);
  const todayTasks = rankWorkspaceTasks(currentTasks.filter(
    ({ scheduledDate, dueDate }) => scheduledDate === today || dueDate === today
  ), today);
  const doneToday = todayTasks.filter(({ task }) => task.status === "Done").length;
  const priorityProjects = [...active].sort((a, b) =>
    (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31")
  ).slice(0, 8);
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: COLOMBO_TIME_ZONE, hour: "numeric", hourCycle: "h23",
  }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = displayName.trim().split(/\s+/)[0];
  const metrics = [
    { label: "Active projects", value: active.length, note: "in production", icon: FolderKanban, tone: "ink" },
    { label: "Open tasks", value: tasksLoading ? "…" : currentTasks.filter((task) => task.status !== "Done").length, note: "across the workspace", icon: CheckSquare, tone: "blue" },
    { label: "Awaiting review", value: inReview + revisions, note: "in review or revision", icon: Layers3, tone: "amber" },
    { label: "Preflight readiness", value: checklist.length ? `${Math.round(100 * completed / checklist.length)}%` : "—",
      note: checklist.length ? `${completed} of ${checklist.length} checks complete` : "No checklist items", icon: ClipboardCheck, tone: "green" },
  ];

  return (
    <div className="workspace-page">
      <header className="workspace-page-heading">
        <div>
          <p className="workspace-eyebrow">{dashboardDate.format(now)}</p>
          <h1>{name ? `${greeting}, ${name}` : greeting}</h1>
          <p>Here’s what’s moving across your creative operation today.</p>
        </div>
        {canEdit && (
          <button type="button" className="workspace-primary" onClick={onOpenCreateModal}>
            <Plus size={18} aria-hidden="true" /> New project
          </button>
        )}
      </header>

      <section className="workspace-metrics" aria-label="Workspace summary">
        {metrics.map(({ label, value, note, icon: Icon, tone }) => (
          <div className="workspace-card workspace-metric" key={label}>
            <span className={`workspace-metric-icon tone-${tone}`}><Icon size={20} aria-hidden="true" /></span>
            <p className="workspace-eyebrow">{label}</p>
            <div className="workspace-metric-value"><strong>{value}</strong><span>{note}</span></div>
          </div>
        ))}
      </section>

      <div className="workspace-dashboard-grid">
        <section className="workspace-card" aria-labelledby="project-pipeline">
          <div className="workspace-card-header">
            <div><h2 id="project-pipeline">Project pipeline</h2><p>Live work across production stages</p></div>
            <button type="button" className="workspace-text-button" onClick={onGoToProjects}>
              View all <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="workspace-pipeline">
            {stageCounts.map(({ stage, count }) => (
              <button type="button" key={stage} className="workspace-stage" onClick={() => onFilterByStage(stage)}>
                <span><i className="workspace-status-dot" style={{ background: stageColors[stage] }} aria-hidden="true" />{stage}</span>
                <strong>{count}</strong>
                <progress value={count} max={Math.max(projects.length, 1)} aria-label={`${stage} share of all projects`} style={{ color: stageColors[stage] }} />
              </button>
            ))}
          </div>
          <div className="workspace-project-list">
            <h3>Priority projects</h3>
            {priorityProjects.length ? (
              <ul>
                {priorityProjects.map((project) => {
                  const progress = checklistProgress(project);
                  const due = project.dueDate && new Date(`${project.dueDate}T00:00:00Z`);
                  return (
                    <li key={project.id}>
                      <button type="button" className="workspace-project-row" onClick={() => onOpenProject(project.id)}>
                        <span className="workspace-row-title">
                          <span className="workspace-row-icon"><FolderKanban size={17} aria-hidden="true" /></span>
                          <span><strong>{project.name}</strong><small>{project.deliverableType} · {project.priority} priority{project.isSample && " · Sample"}</small></span>
                        </span>
                        <span className="workspace-row-stage"><i className="workspace-status-dot" style={{ background: stageColors[project.stage] }} aria-hidden="true" />{project.stage}</span>
                        <span className="workspace-row-progress" aria-label={progress === null ? "No preflight checklist" : `Checklist ${progress}% complete`}>
                          {progress !== null && <progress value={progress} max={100} aria-hidden="true" />}
                          {progress === null ? "—" : `${progress}%`}
                        </span>
                        <span className="workspace-row-date">
                          {due && !Number.isNaN(due.getTime()) ? shortDate.format(due) : "No deadline"}
                          <ArrowRight size={15} aria-hidden="true" />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="workspace-empty">No active projects yet.</p>}
          </div>
        </section>

        <div className="workspace-dashboard-side">
          <section className="workspace-card" aria-labelledby="todays-focus">
            <div className="workspace-card-header">
              <div><h2 id="todays-focus">Today’s focus</h2><p>{dashboardDate.format(now)}</p></div>
              <button type="button" className="workspace-text-button" onClick={onGoToPlanner}>Planner <ArrowRight size={16} aria-hidden="true" /></button>
            </div>
            <div className="workspace-focus">
              {tasksLoading ? <p className="workspace-empty" role="status">Loading today’s tasks…</p> : (
                <>
                  <div className="workspace-focus-progress">
                    <strong>{doneToday}</strong><span>of {todayTasks.length} tasks complete</span>
                    <progress value={doneToday} max={Math.max(todayTasks.length, 1)} aria-label="Today’s task completion" />
                  </div>
                  {todayTasks.length ? <ul>{todayTasks.slice(0, 5).map(({ task }) => (
                    <li key={task.id}>
                      <button type="button" className="workspace-focus-task" onClick={() => onOpenTask(task.id)}>
                        <i className={`workspace-status-dot ${task.status === "Done" ? "is-done" : ""}`} aria-hidden="true" />
                        <span>{task.title}</span><small>{task.status}</small>
                      </button>
                    </li>
                  ))}</ul> : <p className="workspace-empty">No tasks are planned or due today.</p>}
                </>
              )}
            </div>
          </section>
          <section className="workspace-review-card" aria-labelledby="review-queue">
            <Sparkles size={20} aria-hidden="true" />
            <h2 id="review-queue">Review queue</h2>
            <p>{inReview} in review · {revisions} with changes requested</p>
            <div>
              <button type="button" className="workspace-text-button" onClick={() => onFilterByStage("In Review")}>In review <ArrowRight size={16} aria-hidden="true" /></button>
              <button type="button" className="workspace-text-button" onClick={() => onFilterByStage("Changes Requested")}>Changes requested <ArrowRight size={16} aria-hidden="true" /></button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
