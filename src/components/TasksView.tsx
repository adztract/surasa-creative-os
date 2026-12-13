import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CheckSquare,
  SlidersHorizontal,
  Pencil,
  Plus,
  Search,
  Square,
} from "lucide-react";
import { StaleEditError } from "../firebase";
import type { TaskFormInput } from "../services/operationsDb";
import {
  TASK_STATUSES,
  type AuthenticatedSession,
  type Project,
  type RosterEntry,
  type TaskStatus,
  type WorkspaceTask,
} from "../types";
import { diffCalendarDays, getColomboTodayDateStr } from "../utils/colomboTime";
import { rankWorkspaceTasks } from "../utils/priorityEngine";
import { PriorityLabel, TaskStatusLabel } from "./StageText";
import { TaskFormModal } from "./TaskFormModal";

interface TasksViewProps {
  tasks: WorkspaceTask[];
  projects: Project[];
  roster: RosterEntry[];
  session: AuthenticatedSession;
  canEdit: boolean;
  loading: boolean;
  focusedTaskId?: string | null;
  onClearFocusedTask?: () => void;
  onCreateTask: (input: TaskFormInput) => Promise<void>;
  onUpdateTask: (taskId: string, expectedVersion: number, input: TaskFormInput) => Promise<void>;
  onToggleComplete: (task: WorkspaceTask) => Promise<void>;
  onArchiveTask: (task: WorkspaceTask, archived: boolean) => Promise<void>;
  onOpenProject: (projectId: string) => void;
}

type TaskFilter = TaskStatus | "AllActive" | "Attention" | "All";

const quickFilters = [
  { label: "All", value: "All" },
  { label: "Active", value: "AllActive" },
  { label: "Needs attention", value: "Attention" },
  { label: "Completed", value: "Done" },
] as const;

export function TasksView({
  tasks,
  projects,
  roster,
  session,
  canEdit,
  loading,
  focusedTaskId,
  onClearFocusedTask,
  onCreateTask,
  onUpdateTask,
  onToggleComplete,
  onArchiveTask,
  onOpenProject,
}: TasksViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<TaskFilter>("AllActive");
  const [projectFilter, setProjectFilter] = useState<string>("All");
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkspaceTask | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [staleError, setStaleError] = useState("");
  const [opError, setOpError] = useState("");

  const todayColombo = getColomboTodayDateStr();
  const focusedRow = useRef<HTMLLIElement>(null);

  useEffect(() => {
    focusedRow.current?.scrollIntoView({ block: "nearest" });
  }, [focusedTaskId]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (focusedTaskId === task.id) return true;
      if (!showArchived && task.archived) return false;
      if (statusFilter === "AllActive" && task.status === "Done") return false;
      if (statusFilter === "Attention") {
        const due = diffCalendarDays(task.dueDate, todayColombo);
        if (task.status === "Done" || (task.status !== "Blocked" && (due === null || due >= 0))) return false;
      } else if (statusFilter !== "All" && statusFilter !== "AllActive" && task.status !== statusFilter) {
        return false;
      }

      if (assigneeFilter === "Mine" && task.assigneeEmail !== session.email) return false;
      if (assigneeFilter === "Unassigned" && task.assigneeEmail !== "") return false;
      if (
        assigneeFilter !== "All" &&
        assigneeFilter !== "Mine" &&
        assigneeFilter !== "Unassigned" &&
        task.assigneeEmail !== assigneeFilter
      ) {
        return false;
      }

      if (projectFilter === "Standalone" && task.projectId !== "") return false;
      if (
        projectFilter !== "All" &&
        projectFilter !== "Standalone" &&
        task.projectId !== projectFilter
      ) {
        return false;
      }

      if (q) {
        const hay = `${task.title} ${task.description} ${task.projectName} ${task.assigneeName} ${task.assigneeEmail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, showArchived, statusFilter, assigneeFilter, projectFilter, searchQuery, session.email, focusedTaskId, todayColombo]);

  const rankedTasks = useMemo(
    () => rankWorkspaceTasks(filteredTasks, todayColombo),
    [filteredTasks, todayColombo]
  );

  const archivedCount = tasks.filter((t) => t.archived).length;

  const handleActionError = (err: unknown, fallback: string) => {
    if (err instanceof StaleEditError) {
      setStaleError(err.message);
      return;
    }
    setOpError(err instanceof Error ? err.message : fallback);
  };

  const handleSaveModal = async (values: TaskFormInput) => {
    setStaleError("");
    setOpError("");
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
  };

  const handleQuickToggle = async (task: WorkspaceTask) => {
    if (!canEdit || busyTaskId) return;
    setStaleError("");
    setOpError("");
    setBusyTaskId(task.id);
    try {
      await onToggleComplete(task);
    } catch (err) {
      handleActionError(err, "Unable to update task status.");
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleQuickStatusChange = async (task: WorkspaceTask, nextStatus: TaskStatus) => {
    if (!canEdit || busyTaskId || task.status === nextStatus) return;
    setStaleError("");
    setOpError("");
    setBusyTaskId(task.id);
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
        status: nextStatus,
        archived: task.archived,
      });
    } catch (err) {
      handleActionError(err, "Unable to change task status.");
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleQuickArchive = async (task: WorkspaceTask, archived: boolean) => {
    if (!canEdit || busyTaskId) return;
    setStaleError("");
    setOpError("");
    setBusyTaskId(task.id);
    try {
      await onArchiveTask(task, archived);
    } catch (err) {
      handleActionError(err, "Unable to archive task.");
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="workspace-page">
      <header className="workspace-page-heading">
        <div>
          <p className="workspace-eyebrow">Smart Priority Engine</p>
          <h1>Operations tasks</h1>
          <p>Focus on the work that moves projects forward.</p>
        </div>
        {canEdit && (
          <button type="button" className="workspace-primary" onClick={() => {
            setEditingTask(null);
            setModalOpen(true);
          }}>
            <Plus size={18} aria-hidden="true" /> New task
          </button>
        )}
      </header>

      {staleError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>{staleError}</span>
          </div>
          <button
            type="button"
            onClick={() => setStaleError("")}
            className="rounded border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium text-amber-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {opError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {opError}
        </div>
      )}

      <section className="workspace-card" aria-labelledby="ranked-tasks">
        <div className="workspace-task-toolbar">
          <label className="workspace-task-search">
            <Search size={18} aria-hidden="true" />
            <input type="search" aria-label="Search tasks" value={searchQuery}
              onChange={(e) => { onClearFocusedTask?.(); setSearchQuery(e.target.value); }}
              placeholder="Search tasks…" />
          </label>
          <div className="workspace-task-tabs" role="group" aria-label="Task quick filters">
            {quickFilters.map(({ label, value }) => (
              <button key={value} type="button" aria-pressed={statusFilter === value}
                onClick={() => { onClearFocusedTask?.(); setStatusFilter(value); }}>{label}</button>
            ))}
          </div>
        </div>
        <details className="workspace-task-filters">
          <summary><SlidersHorizontal size={15} aria-hidden="true" /> Filters</summary>
          <div>
            <label>
              Assignee
              <select value={assigneeFilter} onChange={(e) => { onClearFocusedTask?.(); setAssigneeFilter(e.target.value); }}>
                <option value="All">All assignees</option>
                <option value="Mine">Assigned to me</option>
                <option value="Unassigned">Unassigned</option>
                {roster.filter((r) => r.status === "active").map((r) => (
                  <option key={r.email} value={r.email}>{r.displayName}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select value={statusFilter} onChange={(e) => { onClearFocusedTask?.(); setStatusFilter(e.target.value as TaskFilter); }}>
                {quickFilters.map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
                {TASK_STATUSES.filter((status) => status !== "Done").map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <label>
              Project
              <select value={projectFilter} onChange={(e) => { onClearFocusedTask?.(); setProjectFilter(e.target.value); }}>
                <option value="All">All projects</option>
                <option value="Standalone">Standalone tasks</option>
                {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>
            <label className="workspace-archive-filter">
              <input type="checkbox" checked={showArchived}
                onChange={(e) => { onClearFocusedTask?.(); setShowArchived(e.target.checked); }} />
              Include archived ({archivedCount})
            </label>
          </div>
        </details>
        <div className="workspace-card-header">
          <div>
            <h2 id="ranked-tasks">Ranked tasks</h2>
            <p>{rankedTasks.length} {rankedTasks.length === 1 ? "task" : "tasks"} · Sorted by priority · Asia/Colombo</p>
          </div>
        </div>
        {loading && tasks.length === 0 ? (
          <p role="status" className="workspace-empty">Loading shared workspace tasks…</p>
        ) : rankedTasks.length === 0 ? (
          <p className="workspace-empty">{tasks.length === 0 ? "No operational tasks yet." : "No tasks match these filters."}</p>
        ) : (
          <ul className="workspace-task-list">
            {rankedTasks.map(({ task, urgencyBand, rankReason }) => {
              const isFocused = focusedTaskId === task.id;
              const isDone = task.status === "Done";
              return (
                <li key={task.id} ref={isFocused ? focusedRow : undefined} className={`workspace-task-row ${isFocused ? "is-focused" : ""}`}>
                  <div className="workspace-row-title">
                    <button type="button" className="workspace-row-icon" disabled={!canEdit || busyTaskId === task.id}
                      onClick={() => handleQuickToggle(task)}
                      aria-label={`${isDone ? "Reopen" : "Complete"} task ${task.title}`}>
                      {isDone ? <CheckSquare size={18} aria-hidden="true" /> : <Square size={18} aria-hidden="true" />}
                    </button>
                    <div className="min-w-0">
                      <strong className={isDone ? "line-through" : ""}>{task.title}{task.archived && " · Archived"}</strong>
                      {task.projectId && (
                        <button type="button" className="workspace-task-project" onClick={() => onOpenProject(task.projectId)}>
                          {task.projectName || "Open project"}
                        </button>
                      )}
                      <small className={urgencyBand === "overdue" ? "workspace-overdue" : undefined}>{rankReason}</small>
                      {task.description && <small className="line-clamp-2">{task.description}</small>}
                      {isFocused && onClearFocusedTask && (
                        <button type="button" className="workspace-task-project" onClick={onClearFocusedTask}>Clear highlight</button>
                      )}
                    </div>
                  </div>
                  <div className="workspace-task-status">
                    <TaskStatusLabel status={task.status} />
                    <PriorityLabel priority={task.priority} />
                  </div>
                  <div className="workspace-task-assignee">
                    <span>{task.assigneeName || "Unassigned"}</span>
                    {task.dueDate && <small>Due {task.dueDate}</small>}
                    {task.scheduledDate && <small>Planned {task.scheduledDate}</small>}
                  </div>
                  {canEdit && (
                    <div className="workspace-task-actions">
                      <select aria-label={`Status for ${task.title}`} value={task.status} disabled={busyTaskId === task.id}
                        onChange={(e) => handleQuickStatusChange(task, e.target.value as TaskStatus)}>
                        {TASK_STATUSES.map((status) => <option key={status}>{status}</option>)}
                      </select>
                      <button type="button" className="workspace-icon-button" aria-label={`Edit task ${task.title}`} onClick={() => {
                        setEditingTask(task);
                        setModalOpen(true);
                      }}><Pencil size={15} aria-hidden="true" /></button>
                      <button type="button" className="workspace-icon-button" disabled={busyTaskId === task.id}
                        aria-label={`${task.archived ? "Restore" : "Archive"} task ${task.title}`}
                        onClick={() => handleQuickArchive(task, !task.archived)}>
                        {task.archived ? <ArchiveRestore size={15} aria-hidden="true" /> : <Archive size={15} aria-hidden="true" />}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <TaskFormModal
        open={modalOpen}
        initialTask={editingTask}
        projects={projects}
        roster={roster}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
        onSubmit={handleSaveModal}
      />
    </div>
  );
}
