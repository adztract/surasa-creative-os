import type { Priority, ProjectStage, TaskStatus } from "../types";
import { COLOMBO_TIME_ZONE } from "../utils/colomboTime";

const STAGE_STYLES: Record<ProjectStage, { dot: string; text: string }> = {
  Brief: { dot: "bg-slate-400", text: "text-slate-700" },
  "In Design": { dot: "bg-indigo-600", text: "text-indigo-800" },
  "In Review": { dot: "bg-amber-600", text: "text-amber-800" },
  "Changes Requested": { dot: "bg-red-600", text: "text-red-800" },
  Approved: { dot: "bg-emerald-600", text: "text-emerald-800" },
  Delivered: { dot: "bg-slate-800", text: "text-slate-900" },
};

const TASK_STATUS_STYLES: Record<TaskStatus, { dot: string; text: string }> = {
  Todo: { dot: "bg-slate-400", text: "text-slate-700" },
  "In Progress": { dot: "bg-indigo-600", text: "text-indigo-800" },
  Blocked: { dot: "bg-red-600", text: "text-red-800" },
  Done: { dot: "bg-emerald-600", text: "text-emerald-800" },
};

const PRIORITY_STYLES: Record<Priority, string> = {
  High: "text-red-700 font-medium",
  Medium: "text-amber-800 font-medium",
  Low: "text-slate-600",
};

export function StageLabel({ stage }: { stage: ProjectStage }) {
  const style = STAGE_STYLES[stage] ?? STAGE_STYLES.Brief;
  return (
    <span className={`inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap ${style.text}`}>
      <span className={`h-1.5 w-1.5 shrink-0 ${style.dot}`} aria-hidden="true" />
      <span>{stage}</span>
    </span>
  );
}

export function TaskStatusLabel({ status }: { status: TaskStatus }) {
  const style = TASK_STATUS_STYLES[status] ?? TASK_STATUS_STYLES.Todo;
  return (
    <span className={`inline-flex items-center gap-2 text-xs font-medium whitespace-nowrap ${style.text}`}>
      <span className={`h-1.5 w-1.5 shrink-0 ${style.dot}`} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function PriorityLabel({ priority }: { priority: Priority }) {
  const cls = PRIORITY_STYLES[priority] ?? PRIORITY_STYLES.Medium;
  return <span className={`text-xs whitespace-nowrap ${cls}`}>{priority}</span>;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return "—";
  return dateStr;
}

export function formatTimestamp(isoString: string): string {
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat("en-LK", {
      timeZone: COLOMBO_TIME_ZONE,
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return isoString;
  }
}
