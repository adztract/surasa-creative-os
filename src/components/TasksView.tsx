import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CheckSquare,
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
import { getColomboTodayDateStr } from "../utils/colomboTime";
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
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "AllActive" | "All">("AllActive");
  const [projectFilter, setProjectFilter] = useState<string>("All");
  const [showArchived, setShowArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkspaceTask | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [staleError, setStaleError] = useState("");
  const [opError, setOpError] = useState("");

  const todayColombo = getColomboTodayDateStr();

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (!showArchived && task.archived) return false;
      if (showArchived && !task.archived && tasks.some((t) => t.archived)) {
        // When showArchived is toggled on, show all tasks including archived
      }

      if (statusFilter === "AllActive" && task.status === "Done") return false;
      if (statusFilter !== "All" && statusFilter !== "AllActive" && task.status !== statusFilter) {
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
  }, [tasks, showArchived, statusFilter, assigneeFilter, projectFilter, searchQuery, session.email]);

  const rankedTasks = useMemo(
    () => rankWorkspaceTasks(filteredTasks, todayColombo),
    [filteredTasks, todayColombo]
  );

  const activeNonArchived = tasks.filter((t) => !t.archived);
  const openCount = activeNonArchived.filter((t) => t.status !== "Done").length;
  const overdueCount = rankWorkspaceTasks(
    activeNonArchived.filter((t) => t.status !== "Done"),
    todayColombo
  ).filter((r) => r.urgencyBand === "overdue").length;
  const blockedCount = activeNonArchived.filter((t) => t.status === "Blocked").length;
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Smart Priority Engine · Asia/Colombo ({todayColombo})
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Operations Tasks
          </h1>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Task</span>
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-[#E5E1D8] bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Open Tasks</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {openCount}
          </p>
        </div>
        <div className="rounded-lg border border-[#E5E1D8] bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Overdue</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              overdueCount > 0 ? "text-red-700" : "text-slate-900"
            }`}
          >
            {overdueCount}
          </p>
        </div>
        <div className="rounded-lg border border-[#E5E1D8] bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Blocked</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              blockedCount > 0 ? "text-amber-800" : "text-slate-900"
            }`}
          >
            {blockedCount}
          </p>
        </div>
        <div className="rounded-lg border border-[#E5E1D8] bg-white px-4 py-3">
          <p className="text-xs text-slate-500">Archived</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {archivedCount}
          </p>
        </div>
      </div>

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

      {/* Search & Filters */}
      <div className="rounded-lg border border-[#E5E1D8] bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="relative sm:col-span-4">
            <label htmlFor="task-search-input" className="sr-only">
              Search tasks
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="task-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search task, assignee, or project..."
              className="w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="task-assignee-filter" className="sr-only">
              Filter by assignee
            </label>
            <select
              id="task-assignee-filter"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className="w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            >
              <option value="All">All Assignees</option>
              <option value="Mine">Assigned to Me</option>
              <option value="Unassigned">Unassigned</option>
              {roster
                .filter((r) => r.status === "active")
                .map((r) => (
                  <option key={r.email} value={r.email}>
                    {r.displayName}
                  </option>
                ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="task-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="task-status-filter"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as TaskStatus | "AllActive" | "All")
              }
              className="w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            >
              <option value="AllActive">Active (Open)</option>
              <option value="All">All Statuses</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="task-project-filter" className="sr-only">
              Filter by project
            </label>
            <select
              id="task-project-filter"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            >
              <option value="All">All Projects</option>
              <option value="Standalone">Standalone Tasks Only</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-600">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
            />
            <span>Include archived tasks ({archivedCount})</span>
          </label>
          <span className="font-mono tabular-nums text-slate-500">
            Showing {rankedTasks.length} ranked task{rankedTasks.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Ranked Task List */}
      {loading && tasks.length === 0 ? (
        <div role="status" className="rounded-lg border border-[#E5E1D8] bg-white py-12 text-center text-sm text-slate-600">
          Loading shared workspace tasks...
        </div>
      ) : rankedTasks.length === 0 ? (
        <div className="rounded-lg border border-[#E5E1D8] bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-800">No matching tasks</p>
          <p className="mt-1 text-xs text-slate-500">
            {tasks.length === 0
              ? canEdit
                ? "Create your first operational task to start daily priority ranking and Colombo scheduling."
                : "No operational tasks have been created yet."
              : "Adjust your search or status/assignee filters to see other tasks."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EFECE4] rounded-lg border border-[#E5E1D8] bg-white">
          {rankedTasks.map(({ task, urgencyBand, rankReason }, index) => {
            const isFocused = focusedTaskId === task.id;
            const isDone = task.status === "Done";
            return (
              <div
                key={task.id}
                className={`flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between ${
                  isFocused ? "bg-indigo-50/70" : "hover:bg-[#FAF8F5]"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <button
                    type="button"
                    disabled={!canEdit || busyTaskId === task.id}
                    onClick={() => handleQuickToggle(task)}
                    aria-label={isDone ? `Reopen task ${task.title}` : `Complete task ${task.title}`}
                    className="mt-0.5 shrink-0 text-slate-500 hover:text-indigo-700 disabled:cursor-default disabled:opacity-60"
                  >
                    {isDone ? (
                      <CheckSquare className="h-4.5 w-4.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Square className="h-4.5 w-4.5" aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        #{index + 1}
                      </span>
                      <span
                        className={`text-sm font-medium ${
                          isDone ? "text-slate-400 line-through" : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </span>
                      {task.archived && (
                        <span className="font-mono text-[11px] uppercase text-slate-500">
                          [Archived]
                        </span>
                      )}
                      {isFocused && onClearFocusedTask && (
                        <button
                          type="button"
                          onClick={onClearFocusedTask}
                          className="text-[11px] font-medium text-indigo-700 underline"
                        >
                          Clear highlight
                        </button>
                      )}
                    </div>

                    {/* Smart Priority Reason */}
                    <p
                      className={`mt-1 text-xs ${
                        urgencyBand === "overdue"
                          ? "font-medium text-red-700"
                          : urgencyBand === "due_today"
                            ? "font-medium text-amber-800"
                            : "text-slate-500"
                      }`}
                    >
                      Priority reason: {rankReason}
                    </p>

                    {task.description && (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 line-clamp-2">
                        {task.description}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <PriorityLabel priority={task.priority} />
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <TaskStatusLabel status={task.status} />
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>
                        {task.assigneeName ? task.assigneeName : "Unassigned"}
                      </span>
                      {task.projectId && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenProject(task.projectId)}
                            className="font-medium text-indigo-700 hover:underline"
                          >
                            {task.projectName || "Open Project"}
                          </button>
                        </>
                      )}
                      {task.dueDate && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-600">
                            Due {task.dueDate}
                          </span>
                        </>
                      )}
                      {task.scheduledDate && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500">
                            Planned {task.scheduledDate}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 sm:pl-0">
                    <label htmlFor={`task-status-${task.id}`} className="sr-only">
                      Status for {task.title}
                    </label>
                    <select
                      id={`task-status-${task.id}`}
                      value={task.status}
                      disabled={busyTaskId === task.id}
                      onChange={(e) =>
                        handleQuickStatusChange(task, e.target.value as TaskStatus)
                      }
                      className="rounded border border-[#D6D2C9] bg-white px-2 py-1 text-xs text-slate-800 focus:border-indigo-600 focus:outline-none"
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
                        setModalOpen(true);
                      }}
                      aria-label={`Edit task ${task.title}`}
                      className="rounded border border-[#D6D2C9] bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-indigo-700"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={busyTaskId === task.id}
                      onClick={() => handleQuickArchive(task, !task.archived)}
                      aria-label={
                        task.archived ? `Restore task ${task.title}` : `Archive task ${task.title}`
                      }
                      title={task.archived ? "Restore from archive" : "Archive task"}
                      className="rounded border border-[#D6D2C9] bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                    >
                      {task.archived ? (
                        <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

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
