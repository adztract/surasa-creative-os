import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { TaskFormInput } from "../services/operationsDb";
import {
  PRIORITIES,
  TASK_STATUSES,
  type Priority,
  type Project,
  type RosterEntry,
  type TaskStatus,
  type WorkspaceTask,
} from "../types";
import { getColomboTodayDateStr } from "../utils/colomboTime";

interface TaskFormModalProps {
  open: boolean;
  initialTask: WorkspaceTask | null;
  defaultProjectId?: string;
  defaultScheduledDate?: string;
  projects: Project[];
  roster: RosterEntry[];
  onClose: () => void;
  onSubmit: (values: TaskFormInput) => Promise<void>;
}

export function TaskFormModal({
  open,
  initialTask,
  defaultProjectId = "",
  defaultScheduledDate = "",
  projects,
  roster,
  onClose,
  onSubmit,
}: TaskFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [assigneeEmail, setAssigneeEmail] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [priority, setPriority] = useState<Priority>("Medium");
  const [status, setStatus] = useState<TaskStatus>("Todo");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setSubmitting(false);
    if (initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description);
      setProjectId(initialTask.projectId);
      setAssigneeEmail(initialTask.assigneeEmail);
      setDueDate(initialTask.dueDate);
      setScheduledDate(initialTask.scheduledDate);
      setPriority(initialTask.priority);
      setStatus(initialTask.status);
    } else {
      setTitle("");
      setDescription("");
      setProjectId(defaultProjectId);
      setAssigneeEmail("");
      setDueDate("");
      setScheduledDate(defaultScheduledDate);
      setPriority("Medium");
      setStatus("Todo");
    }
  }, [open, initialTask, defaultProjectId, defaultScheduledDate]);

  if (!open) return null;

  const activeRoster = roster.filter((r) => r.status === "active");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Enter a task title.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const selectedProject = projects.find((p) => p.id === projectId);
      const selectedMember = activeRoster.find((r) => r.email === assigneeEmail);
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        projectId: selectedProject?.id ?? "",
        projectName: selectedProject?.name ?? "",
        assigneeEmail,
        assigneeName: selectedMember?.displayName ?? (assigneeEmail || ""),
        dueDate: dueDate.trim(),
        scheduledDate: scheduledDate.trim(),
        priority,
        status,
        archived: initialTask?.archived ?? false,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save task.");
    } finally {
      setSubmitting(false);
    }
  };

  const todayColombo = getColomboTodayDateStr();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-[#E5E1D8] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#EFECE4] px-5 py-4">
          <h2 id="task-modal-title" className="text-base font-semibold text-slate-900">
            {initialTask ? "Edit Task" : "New Operational Task"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task dialog"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          {error && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="task-title-input" className="block text-xs font-medium text-slate-700">
              Task Title <span className="text-red-600">*</span>
            </label>
            <input
              id="task-title-input"
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Export CMYK print proofs for dieline sign-off"
              className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-project-select" className="block text-xs font-medium text-slate-700">
                Linked Project
              </label>
              <select
                id="task-project-select"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                <option value="">Standalone (No Project)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.campaignBrand})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-assignee-select" className="block text-xs font-medium text-slate-700">
                Assignee
              </label>
              <select
                id="task-assignee-select"
                value={assigneeEmail}
                onChange={(e) => setAssigneeEmail(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                <option value="">Unassigned</option>
                {activeRoster.map((member) => (
                  <option key={member.email} value={member.email}>
                    {member.displayName} ({member.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="task-due-input" className="block text-xs font-medium text-slate-700">
                  Due Date (Asia/Colombo)
                </label>
                <button
                  type="button"
                  onClick={() => setDueDate(todayColombo)}
                  className="text-[11px] font-medium text-indigo-700 hover:underline"
                >
                  Today
                </button>
              </div>
              <input
                id="task-due-input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="task-scheduled-input" className="block text-xs font-medium text-slate-700">
                  Planned Work Date
                </label>
                <button
                  type="button"
                  onClick={() => setScheduledDate(todayColombo)}
                  className="text-[11px] font-medium text-indigo-700 hover:underline"
                >
                  Today
                </button>
              </div>
              <input
                id="task-scheduled-input"
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-priority-select" className="block text-xs font-medium text-slate-700">
                Priority
              </label>
              <select
                id="task-priority-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-status-select" className="block text-xs font-medium text-slate-700">
                Status
              </label>
              <select
                id="task-status-select"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="task-desc-input" className="block text-xs font-medium text-slate-700">
              Notes / Production Context
            </label>
            <textarea
              id="task-desc-input"
              rows={3}
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Specs, handoff instructions, or blocker details..."
              className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[#EFECE4] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? "Saving..." : initialTask ? "Save Changes" : "Create Task"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
