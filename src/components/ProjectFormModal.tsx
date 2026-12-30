import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import {
  DELIVERABLE_TYPES,
  PRIORITIES,
  PROJECT_STAGES,
  type DeliverableType,
  type Priority,
  type Project,
  type ProjectStage,
} from "../types";

export interface ProjectFormValues {
  name: string;
  campaignBrand: string;
  deliverableType: DeliverableType;
  brief: string;
  dueDate: string;
  priority: Priority;
  stage: ProjectStage;
}

interface ProjectFormModalProps {
  open: boolean;
  initialProject?: Project | null;
  onClose: () => void;
  onSubmit: (values: ProjectFormValues) => Promise<void>;
}

function getDefaultDueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return date.toISOString().slice(0, 10);
}

export function ProjectFormModal({
  open,
  initialProject,
  onClose,
  onSubmit,
}: ProjectFormModalProps) {
  const [name, setName] = useState("");
  const [campaignBrand, setCampaignBrand] = useState("");
  const [deliverableType, setDeliverableType] = useState<DeliverableType>("Packaging");
  const [brief, setBrief] = useState("");
  const [dueDate, setDueDate] = useState(getDefaultDueDate());
  const [priority, setPriority] = useState<Priority>("Medium");
  const [stage, setStage] = useState<ProjectStage>("Brief");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setSubmitting(false);
    if (initialProject) {
      setName(initialProject.name);
      setCampaignBrand(initialProject.campaignBrand);
      setDeliverableType(initialProject.deliverableType);
      setBrief(initialProject.brief);
      setDueDate(initialProject.dueDate);
      setPriority(initialProject.priority);
      setStage(initialProject.stage);
    } else {
      setName("");
      setCampaignBrand("");
      setDeliverableType("Packaging");
      setBrief("");
      setDueDate(getDefaultDueDate());
      setPriority("Medium");
      setStage("Brief");
    }
  }, [open, initialProject]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError("");

    const trimmedName = name.trim();
    const trimmedBrand = campaignBrand.trim();
    if (!trimmedName) {
      setError("Project name is required.");
      return;
    }
    if (!trimmedBrand) {
      setError("Campaign or brand name is required.");
      return;
    }
    if (!dueDate) {
      setError("Due date is required.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: trimmedName,
        campaignBrand: trimmedBrand,
        deliverableType,
        brief: brief.trim(),
        dueDate,
        priority,
        stage,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
    >
      <div className="w-full max-w-xl rounded-lg border border-[#E2DFD7] bg-white shadow-xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-[#E7E4DC] px-6 py-4">
          <h2 id="project-modal-title" className="text-lg font-semibold text-slate-900">
            {initialProject ? "Edit Project" : "New Creative Project"}
          </h2>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="project-name-input" className="block text-sm font-medium text-slate-800">
              Project Name
            </label>
            <input
              id="project-name-input"
              type="text"
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Surasa Ginger Biscuit Carton"
              className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="campaign-brand-input"
                className="block text-sm font-medium text-slate-800"
              >
                Campaign / Brand
              </label>
              <input
                id="campaign-brand-input"
                type="text"
                maxLength={160}
                value={campaignBrand}
                onChange={(e) => setCampaignBrand(e.target.value)}
                placeholder="e.g. Pearly Feeds"
                className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                required
              />
            </div>

            <div>
              <label
                htmlFor="deliverable-type-select"
                className="block text-sm font-medium text-slate-800"
              >
                Deliverable Type
              </label>
              <select
                id="deliverable-type-select"
                value={deliverableType}
                onChange={(e) => setDeliverableType(e.target.value as DeliverableType)}
                className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                {DELIVERABLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="due-date-input" className="block text-sm font-medium text-slate-800">
                Due Date
              </label>
              <input
                id="due-date-input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
                required
              />
            </div>

            <div>
              <label htmlFor="priority-select" className="block text-sm font-medium text-slate-800">
                Priority
              </label>
              <select
                id="priority-select"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="stage-select" className="block text-sm font-medium text-slate-800">
                Stage
              </label>
              <select
                id="stage-select"
                value={stage}
                onChange={(e) => setStage(e.target.value as ProjectStage)}
                className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                {PROJECT_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="project-brief-input"
              className="block text-sm font-medium text-slate-800"
            >
              Creative Brief
            </label>
            <textarea
              id="project-brief-input"
              rows={4}
              maxLength={20000}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="Outline visual direction, formats, dimensions, and copy placeholder requirements..."
              className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#E7E4DC] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap"
            >
              {submitting
                ? "Saving..."
                : initialProject
                  ? "Save Changes"
                  : "Create Project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
