import type { Priority, TaskStatus, WorkspaceTask } from "../types";
import { diffCalendarDays } from "./colomboTime";

export type UrgencyBand = "overdue" | "due_today" | "due_soon" | "upcoming" | "unscheduled" | "done";

export interface RankedTask {
  task: WorkspaceTask;
  score: number;
  urgencyBand: UrgencyBand;
  daysUntilDue: number | null;
  rankReason: string;
}

const PRIORITY_WEIGHT: Record<Priority, number> = {
  High: 300,
  Medium: 200,
  Low: 100,
};

const PRIORITY_ORDER: Record<Priority, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

const STATUS_ORDER: Record<TaskStatus, number> = {
  "In Progress": 0,
  Todo: 1,
  Blocked: 2,
  Done: 3,
};

export function evaluateTaskPriority(
  task: WorkspaceTask,
  todayColombo: string
): RankedTask {
  const daysUntilDue = task.dueDate
    ? diffCalendarDays(task.dueDate, todayColombo)
    : null;

  if (task.status === "Done") {
    return {
      task,
      score: -10000 + PRIORITY_WEIGHT[task.priority],
      urgencyBand: "done",
      daysUntilDue,
      rankReason: `Completed · ${task.priority} priority`,
    };
  }

  let score = PRIORITY_WEIGHT[task.priority];
  const reasons: string[] = [];

  let urgencyBand: UrgencyBand = "unscheduled";

  if (daysUntilDue !== null) {
    if (daysUntilDue < 0) {
      const overdueDays = Math.abs(daysUntilDue);
      score += 400 + Math.min(overdueDays * 10, 150);
      urgencyBand = "overdue";
      reasons.push(`${overdueDays}d overdue`);
    } else if (daysUntilDue === 0) {
      score += 320;
      urgencyBand = "due_today";
      reasons.push("Due today");
    } else if (daysUntilDue === 1) {
      score += 220;
      urgencyBand = "due_soon";
      reasons.push("Due tomorrow");
    } else if (daysUntilDue <= 3) {
      score += 140;
      urgencyBand = "due_soon";
      reasons.push(`Due in ${daysUntilDue}d`);
    } else if (daysUntilDue <= 7) {
      score += 60;
      urgencyBand = "upcoming";
      reasons.push(`Due in ${daysUntilDue}d`);
    } else {
      urgencyBand = "upcoming";
      reasons.push(`Due ${task.dueDate}`);
    }
  } else {
    reasons.push("No due date");
  }

  reasons.push(`${task.priority} priority`);

  if (task.scheduledDate && task.scheduledDate === todayColombo) {
    score += 45;
    reasons.push("Planned today");
  }

  if (task.status === "In Progress") {
    score += 20;
    reasons.push("In Progress");
  } else if (task.status === "Blocked") {
    score -= 50;
    reasons.unshift("Blocked");
  }

  return {
    task,
    score,
    urgencyBand,
    daysUntilDue,
    rankReason: reasons.join(" · "),
  };
}

export function rankWorkspaceTasks(
  tasks: WorkspaceTask[],
  todayColombo: string
): RankedTask[] {
  const evaluated = tasks.map((task) => evaluateTaskPriority(task, todayColombo));

  evaluated.sort((a, b) => {
    const aDone = a.task.status === "Done";
    const bDone = b.task.status === "Done";
    if (aDone !== bDone) return aDone ? 1 : -1;

    if (b.score !== a.score) return b.score - a.score;

    const aDue = a.task.dueDate || "9999-99-99";
    const bDue = b.task.dueDate || "9999-99-99";
    if (aDue !== bDue) return aDue.localeCompare(bDue);

    const pDiff = PRIORITY_ORDER[a.task.priority] - PRIORITY_ORDER[b.task.priority];
    if (pDiff !== 0) return pDiff;

    const sDiff = STATUS_ORDER[a.task.status] - STATUS_ORDER[b.task.status];
    if (sDiff !== 0) return sDiff;

    const aCreated = a.task.createdAt || "";
    const bCreated = b.task.createdAt || "";
    if (aCreated !== bCreated) return aCreated.localeCompare(bCreated);

    return a.task.id.localeCompare(b.task.id);
  });

  return evaluated;
}
