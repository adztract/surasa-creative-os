import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Plus,
  Square,
} from "lucide-react";
import { StaleEditError } from "../firebase";
import type { TaskFormInput } from "../services/operationsDb";
import type {
  Project,
  RosterEntry,
  WorkspaceTask,
} from "../types";
import {
  addDaysToDateStr,
  diffCalendarDays,
  formatColomboDateFull,
  formatColomboDateShort,
  getColomboTodayDateStr,
  getColomboWeekDates,
} from "../utils/colomboTime";
import { rankWorkspaceTasks } from "../utils/priorityEngine";
import { PriorityLabel, StageLabel, TaskStatusLabel } from "./StageText";
import { TaskFormModal } from "./TaskFormModal";

interface PlannerViewProps {
  tasks: WorkspaceTask[];
  projects: Project[];
  roster: RosterEntry[];
  canEdit: boolean;
  onCreateTask: (input: TaskFormInput) => Promise<void>;
  onRescheduleTask: (task: WorkspaceTask, scheduledDate: string) => Promise<void>;
  onToggleComplete: (task: WorkspaceTask) => Promise<void>;
  onOpenProject: (projectId: string) => void;
  onOpenTaskInTasksView: (taskId: string) => void;
}

export function PlannerView({
  tasks,
  projects,
  roster,
  canEdit,
  onCreateTask,
  onRescheduleTask,
  onToggleComplete,
  onOpenProject,
  onOpenTaskInTasksView,
}: PlannerViewProps) {
  const todayColombo = getColomboTodayDateStr();
  const [mode, setMode] = useState<"daily" | "weekly">("daily");
  const [selectedDate, setSelectedDate] = useState<string>(todayColombo);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [staleError, setStaleError] = useState("");
  const [opError, setOpError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const activeTasks = useMemo(
    () => tasks.filter((t) => !t.archived),
    [tasks]
  );

  const weekDates = useMemo(
    () => getColomboWeekDates(selectedDate),
    [selectedDate]
  );

  const dayScheduledOrDueTasks = useMemo(() => {
    const matching = activeTasks.filter(
      (t) => t.scheduledDate === selectedDate || t.dueDate === selectedDate
    );
    return rankWorkspaceTasks(matching, todayColombo);
  }, [activeTasks, selectedDate, todayColombo]);

  const dayProjectDeadlines = useMemo(
    () =>
      projects.filter(
        (p) => p.dueDate === selectedDate && p.stage !== "Delivered"
      ),
    [projects, selectedDate]
  );

  const backlogTasks = useMemo(() => {
    const unscheduledOrOverdue = activeTasks.filter((t) => {
      if (t.status === "Done") return false;
      if (t.scheduledDate === selectedDate || t.dueDate === selectedDate) {
        return false;
      }
      if (!t.scheduledDate) return true;
      const schedDelta = diffCalendarDays(t.scheduledDate, todayColombo);
      return schedDelta !== null && schedDelta < 0;
    });
    return rankWorkspaceTasks(unscheduledOrOverdue, todayColombo);
  }, [activeTasks, selectedDate, todayColombo]);

  const handleError = (err: unknown, fallback: string) => {
    if (err instanceof StaleEditError) {
      setStaleError(err.message);
      return;
    }
    setOpError(err instanceof Error ? err.message : fallback);
  };

  const handleScheduleChange = async (task: WorkspaceTask, nextDate: string) => {
    if (!canEdit || busyId) return;
    setStaleError("");
    setOpError("");
    setBusyId(task.id);
    try {
      await onRescheduleTask(task, nextDate);
    } catch (err) {
      handleError(err, "Unable to reschedule task.");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (task: WorkspaceTask) => {
    if (!canEdit || busyId) return;
    setStaleError("");
    setOpError("");
    setBusyId(task.id);
    try {
      await onToggleComplete(task);
    } catch (err) {
      handleError(err, "Unable to toggle task completion.");
    } finally {
      setBusyId(null);
    }
  };

  const stepAmount = mode === "daily" ? 1 : 7;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Asia/Colombo Schedule · Today: <span className="font-mono">{todayColombo}</span>
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Daily Planner & Weekly Calendar
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Planner view mode"
            className="inline-flex rounded-md border border-[#D6D2C9] bg-white p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode("daily")}
              aria-pressed={mode === "daily"}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === "daily"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              Daily Planner
            </button>
            <button
              type="button"
              onClick={() => setMode("weekly")}
              aria-pressed={mode === "weekly"}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === "weekly"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              Weekly Calendar
            </button>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Plan Task</span>
            </button>
          )}
        </div>
      </div>

      {/* Date Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E5E1D8] bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysToDateStr(d, -stepAmount))}
            aria-label={mode === "daily" ? "Previous day" : "Previous week"}
            className="rounded border border-[#D6D2C9] bg-white p-1.5 text-slate-700 hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(todayColombo)}
            className="rounded border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate((d) => addDaysToDateStr(d, stepAmount))}
            aria-label={mode === "daily" ? "Next day" : "Next week"}
            className="rounded border border-[#D6D2C9] bg-white p-1.5 text-slate-700 hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="ml-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CalendarIcon className="h-4 w-4 text-indigo-600 shrink-0" aria-hidden="true" />
            <span>
              {mode === "daily"
                ? formatColomboDateFull(selectedDate)
                : `${formatColomboDateShort(weekDates[0] ?? selectedDate)} — ${formatColomboDateShort(
                    weekDates[6] ?? selectedDate
                  )}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="planner-date-jump" className="text-xs text-slate-500">
            Jump to date:
          </label>
          <input
            id="planner-date-jump"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            className="rounded border border-[#D6D2C9] bg-[#FAF8F5] px-2.5 py-1 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
          />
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

      {mode === "daily" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Selected Day Schedule & Deadlines */}
          <div className="space-y-6 lg:col-span-7">
            {/* Project Deadlines for Day */}
            <section className="rounded-lg border border-[#E5E1D8] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Project Deadlines ({dayProjectDeadlines.length})
                </h2>
                <span className="font-mono text-xs text-slate-500">{selectedDate}</span>
              </div>

              {dayProjectDeadlines.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No active project deliverables are due on this Colombo date.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-[#EFECE4]">
                  {dayProjectDeadlines.map((proj) => (
                    <li
                      key={proj.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
                          className="text-left text-sm font-medium text-indigo-700 hover:underline truncate"
                        >
                          {proj.name}
                        </button>
                        <p className="text-xs text-slate-500">
                          {proj.campaignBrand} · {proj.deliverableType}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <StageLabel stage={proj.stage} />
                        <PriorityLabel priority={proj.priority} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Tasks Planned or Due for Day */}
            <section className="rounded-lg border border-[#E5E1D8] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Planned & Due Tasks ({dayScheduledOrDueTasks.length})
                </h2>
                <span className="text-xs text-slate-500">Ordered by Smart Priority</span>
              </div>

              {dayScheduledOrDueTasks.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No tasks scheduled or due on {selectedDate}. Use the backlog queue to schedule work here.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[#EFECE4]">
                  {dayScheduledOrDueTasks.map(({ task, rankReason }) => {
                    const isDone = task.status === "Done";
                    const isScheduledToday = task.scheduledDate === selectedDate;
                    const isDueToday = task.dueDate === selectedDate;
                    return (
                      <li key={task.id} className="py-3 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button
                              type="button"
                              disabled={!canEdit || busyId === task.id}
                              onClick={() => handleToggle(task)}
                              aria-label={isDone ? `Reopen ${task.title}` : `Complete ${task.title}`}
                              className="mt-0.5 shrink-0 text-slate-500 hover:text-indigo-700 disabled:opacity-60"
                            >
                              {isDone ? (
                                <CheckSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                              ) : (
                                <Square className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenTaskInTasksView(task.id)}
                                className={`text-left text-sm font-medium hover:text-indigo-700 ${
                                  isDone ? "text-slate-400 line-through" : "text-slate-900"
                                }`}
                              >
                                {task.title}
                              </button>
                              <p className="mt-0.5 text-xs text-slate-500">{rankReason}</p>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                                <TaskStatusLabel status={task.status} />
                                {task.assigneeName && (
                                  <>
                                    <span className="text-slate-300">·</span>
                                    <span>{task.assigneeName}</span>
                                  </>
                                )}
                                {isScheduledToday && (
                                  <>
                                    <span className="text-slate-300">·</span>
                                    <span className="font-mono text-[11px] text-indigo-700">
                                      Planned
                                    </span>
                                  </>
                                )}
                                {isDueToday && (
                                  <>
                                    <span className="text-slate-300">·</span>
                                    <span className="font-mono text-[11px] text-amber-800">
                                      Due Date
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {canEdit && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <label htmlFor={`resched-${task.id}`} className="sr-only">
                                Reschedule {task.title}
                              </label>
                              <input
                                id={`resched-${task.id}`}
                                type="date"
                                value={task.scheduledDate || selectedDate}
                                disabled={busyId === task.id}
                                onChange={(e) => handleScheduleChange(task, e.target.value)}
                                className="rounded border border-[#D6D2C9] bg-[#FAF8F5] px-2 py-1 font-mono text-xs text-slate-800"
                              />
                              {task.scheduledDate === selectedDate && (
                                <button
                                  type="button"
                                  disabled={busyId === task.id}
                                  onClick={() => handleScheduleChange(task, "")}
                                  className="rounded border border-[#D6D2C9] bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                                >
                                  Unschedule
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right Column: Unscheduled / Roll-over Backlog */}
          <div className="lg:col-span-5">
            <section className="rounded-lg border border-[#E5E1D8] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Unscheduled & Rollover Queue ({backlogTasks.length})
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Assign a planned work date to schedule tasks into {selectedDate}.
              </p>

              {backlogTasks.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  All active tasks are scheduled on current or upcoming dates.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[#EFECE4]">
                  {backlogTasks.slice(0, 20).map(({ task, rankReason }) => (
                    <li key={task.id} className="py-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenTaskInTasksView(task.id)}
                            className="text-left text-sm font-medium text-slate-900 hover:text-indigo-700"
                          >
                            {task.title}
                          </button>
                          <p className="mt-0.5 text-xs text-slate-500">{rankReason}</p>
                        </div>
                        <PriorityLabel priority={task.priority} />
                      </div>
                      {canEdit && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-slate-400">
                            {task.scheduledDate
                              ? `Was planned ${task.scheduledDate}`
                              : "Unscheduled"}
                          </span>
                          <button
                            type="button"
                            disabled={busyId === task.id}
                            onClick={() => handleScheduleChange(task, selectedDate)}
                            className="rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                          >
                            Schedule for {selectedDate}
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : (
        /* Weekly Calendar Grid */
        <div className="overflow-x-auto">
          <div className="grid min-w-[920px] grid-cols-7 gap-3">
            {weekDates.map((dayStr) => {
              const isToday = dayStr === todayColombo;
              const isSelected = dayStr === selectedDate;
              const dayTasks = rankWorkspaceTasks(
                activeTasks.filter(
                  (t) => t.scheduledDate === dayStr || t.dueDate === dayStr
                ),
                todayColombo
              );
              const dayProjects = projects.filter(
                (p) => p.dueDate === dayStr && p.stage !== "Delivered"
              );

              return (
                <div
                  key={dayStr}
                  className={`flex flex-col rounded-lg border bg-white ${
                    isToday
                      ? "border-indigo-500"
                      : isSelected
                        ? "border-slate-400"
                        : "border-[#E5E1D8]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(dayStr);
                      setMode("daily");
                    }}
                    className={`border-b px-3 py-2.5 text-left transition-colors ${
                      isToday
                        ? "border-indigo-100 bg-indigo-50/70"
                        : "border-[#EFECE4] bg-[#FAF8F5] hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-slate-900">
                        {formatColomboDateShort(dayStr)}
                      </span>
                      {isToday && (
                        <span className="font-mono text-[10px] font-semibold uppercase text-indigo-700">
                          Today
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">{dayStr}</span>
                  </button>

                  <div className="flex-1 space-y-2 p-2.5">
                    {dayProjects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="w-full rounded border border-amber-200 bg-amber-50/70 p-2 text-left hover:border-amber-400"
                      >
                        <p className="font-mono text-[10px] font-semibold uppercase text-amber-800">
                          Project Due
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-slate-900 line-clamp-2">
                          {proj.name}
                        </p>
                      </button>
                    ))}

                    {dayTasks.map(({ task }) => {
                      const isDone = task.status === "Done";
                      return (
                        <div
                          key={task.id}
                          className="rounded border border-[#EFECE4] bg-[#FAF8F5] p-2 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenTaskInTasksView(task.id)}
                              className={`text-left text-xs font-medium hover:text-indigo-700 line-clamp-2 ${
                                isDone ? "text-slate-400 line-through" : "text-slate-900"
                              }`}
                            >
                              {task.title}
                            </button>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>{task.priority}</span>
                            <span>{task.status}</span>
                          </div>
                          {canEdit && (
                            <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#E7E4DC]">
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() =>
                                  handleScheduleChange(task, addDaysToDateStr(dayStr, -1))
                                }
                                title="Move to previous day"
                                className="rounded border border-[#D6D2C9] bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:bg-slate-50"
                              >
                                -1d
                              </button>
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => handleToggle(task)}
                                className="rounded border border-[#D6D2C9] bg-white px-1.5 py-0.5 text-[10px] text-slate-700 hover:bg-slate-50"
                              >
                                {isDone ? "Reopen" : "Done"}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() =>
                                  handleScheduleChange(task, addDaysToDateStr(dayStr, 1))
                                }
                                title="Move to next day"
                                className="rounded border border-[#D6D2C9] bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:bg-slate-50"
                              >
                                +1d
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {dayProjects.length === 0 && dayTasks.length === 0 && (
                      <p className="py-4 text-center text-[11px] text-slate-400">Open</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <TaskFormModal
        open={modalOpen}
        initialTask={null}
        defaultScheduledDate={selectedDate}
        projects={projects}
        roster={roster}
        onClose={() => setModalOpen(false)}
        onSubmit={onCreateTask}
      />
    </div>
  );
}
