import { useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckSquare,
  ExternalLink,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { StaleEditError } from "../firebase";
import type { CreativeDeliverableInput } from "../services/creativeProductionDb";
import type { TaskFormInput } from "../services/operationsDb";
import {
  CREATIVE_DELIVERABLE_STATUSES,
  CREATIVE_DISCIPLINES,
  PRIORITIES,
  type CreativeDeliverable,
  type CreativeDeliverableStatus,
  type CreativeDiscipline,
  type Priority,
  type Project,
  type RosterEntry,
  type WorkspaceTask,
} from "../types";
import { addDaysToDateStr, getColomboTodayDateStr } from "../utils/colomboTime";
import {
  CREATIVE_WORKFLOW_PRESETS,
  getPresetById,
  getPresetsForDiscipline,
} from "../utils/creativeWorkflows";
import { PriorityLabel } from "./StageText";

interface CreativeWorkViewProps {
  projects: Project[];
  deliverables: CreativeDeliverable[];
  tasks: WorkspaceTask[];
  roster: RosterEntry[];
  canEdit: boolean;
  loading: boolean;
  onCreateDeliverable: (input: CreativeDeliverableInput) => Promise<string>;
  onUpdateDeliverable: (
    deliverableId: string,
    expectedVersion: number,
    input: CreativeDeliverableInput
  ) => Promise<void>;
  onDeleteDeliverable: (deliverableId: string) => Promise<void>;
  onCreateTask: (input: TaskFormInput) => Promise<void>;
  onOpenProject: (projectId: string) => void;
  onOpenProductionForProject: (projectId: string, deliverableId?: string) => void;
}

const DELIVERABLE_STATUS_CLASSES: Record<CreativeDeliverableStatus, string> = {
  Briefing: "border-slate-300 bg-slate-50 text-slate-700",
  "In Production": "border-indigo-200 bg-indigo-50 text-indigo-800",
  "Ready for Review": "border-amber-200 bg-amber-50 text-amber-900",
  "Changes Requested": "border-orange-200 bg-orange-50 text-orange-900",
  Approved: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Archived: "border-slate-200 bg-slate-100 text-slate-500",
};

export function CreativeWorkView({
  projects,
  deliverables,
  tasks,
  roster,
  canEdit,
  loading,
  onCreateDeliverable,
  onUpdateDeliverable,
  onDeleteDeliverable,
  onCreateTask,
  onOpenProject,
  onOpenProductionForProject,
}: CreativeWorkViewProps) {
  const [disciplineFilter, setDisciplineFilter] = useState<CreativeDiscipline | "All">("All");
  const [projectFilter, setProjectFilter] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<CreativeDeliverableStatus | "Active">("Active");
  const [searchQuery, setSearchQuery] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CreativeDeliverable | null>(null);

  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [category, setCategory] = useState<CreativeDiscipline>("Graphic Design");
  const [workflowPreset, setWorkflowPreset] = useState<string>("static_design");
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [milestoneDate, setMilestoneDate] = useState("");
  const [priority, setPriority] = useState<Priority>("Medium");
  const [status, setStatus] = useState<CreativeDeliverableStatus>("Briefing");

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [presetTaskTarget, setPresetTaskTarget] = useState<CreativeDeliverable | null>(null);
  const [selectedStepIndexes, setSelectedStepIndexes] = useState<number[]>([]);

  const activeRoster = useMemo(
    () => roster.filter((r) => r.status === "active"),
    [roster]
  );

  const filteredDeliverables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deliverables.filter((d) => {
      if (disciplineFilter !== "All" && d.category !== disciplineFilter) return false;
      if (projectFilter !== "All" && d.projectId !== projectFilter) return false;
      if (statusFilter === "Active" && d.status === "Archived") return false;
      if (statusFilter !== "Active" && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.projectName.toLowerCase().includes(q) ||
        d.brief.toLowerCase().includes(q) ||
        d.ownerName.toLowerCase().includes(q)
      );
    });
  }, [deliverables, disciplineFilter, projectFilter, statusFilter, searchQuery]);

  const openCreateForm = (presetDiscipline?: CreativeDiscipline) => {
    const disc = presetDiscipline ?? "Graphic Design";
    const defaultPreset = getPresetsForDiscipline(disc)[0] ?? CREATIVE_WORKFLOW_PRESETS[0];
    setEditing(null);
    setProjectId(projectFilter !== "All" ? projectFilter : (projects[0]?.id ?? ""));
    setCategory(disc);
    setWorkflowPreset(defaultPreset.id);
    setTitle("");
    setBrief(defaultPreset.briefTemplate);
    setOwnerEmail("");
    setTargetDate(projects[0]?.dueDate ?? "");
    setMilestoneDate("");
    setPriority("Medium");
    setStatus("Briefing");
    setErrorMsg("");
    setFormOpen(true);
  };

  const openEditForm = (item: CreativeDeliverable) => {
    setEditing(item);
    setProjectId(item.projectId);
    setCategory(item.category);
    setWorkflowPreset(item.workflowPreset);
    setTitle(item.title);
    setBrief(item.brief);
    setOwnerEmail(item.ownerEmail);
    setTargetDate(item.targetDate);
    setMilestoneDate(item.milestoneDate);
    setPriority(item.priority);
    setStatus(item.status);
    setErrorMsg("");
    setFormOpen(true);
  };

  const handleCategoryChange = (nextCategory: CreativeDiscipline) => {
    setCategory(nextCategory);
    const matching = getPresetsForDiscipline(nextCategory);
    if (matching.length > 0) {
      setWorkflowPreset(matching[0].id);
    }
  };

  const handleApplyBriefTemplate = () => {
    const preset = getPresetById(workflowPreset);
    if (!brief.trim()) {
      setBrief(preset.briefTemplate);
      return;
    }
    setBrief(`${brief.trim()}\n\n${preset.briefTemplate}`);
  };

  const handleSaveDeliverable = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || busy) return;
    setErrorMsg("");
    setFeedbackMsg("");

    const linkedProj = projects.find((p) => p.id === projectId);
    if (!linkedProj) {
      setErrorMsg("Select an active workspace project.");
      return;
    }

    const ownerEntry = activeRoster.find((r) => r.email === ownerEmail);
    const input: CreativeDeliverableInput = {
      projectId: linkedProj.id,
      projectName: linkedProj.name,
      category,
      workflowPreset,
      title: title.trim(),
      brief: brief.trim(),
      ownerEmail: ownerEntry?.email ?? ownerEmail.trim().toLowerCase(),
      ownerName: ownerEntry?.displayName ?? ownerEmail.trim(),
      targetDate: targetDate.trim(),
      milestoneDate: milestoneDate.trim(),
      priority,
      status,
    };

    setBusy(true);
    try {
      if (editing) {
        await onUpdateDeliverable(editing.id, editing.version, input);
        setFeedbackMsg(`Saved changes to "${input.title}".`);
      } else {
        await onCreateDeliverable(input);
        setFeedbackMsg(`Created creative deliverable "${input.title}".`);
      }
      setFormOpen(false);
      setEditing(null);
    } catch (err) {
      if (err instanceof StaleEditError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to save creative deliverable.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOpenGenerateTasks = (item: CreativeDeliverable) => {
    const preset = getPresetById(item.workflowPreset);
    setPresetTaskTarget(item);
    setSelectedStepIndexes(preset.steps.map((_, idx) => idx));
  };

  const handleConfirmGenerateTasks = async () => {
    if (!canEdit || !presetTaskTarget || busy) return;
    const preset = getPresetById(presetTaskTarget.workflowPreset);
    const today = getColomboTodayDateStr();
    const anchorDate = presetTaskTarget.targetDate || presetTaskTarget.milestoneDate || today;

    setBusy(true);
    setErrorMsg("");
    try {
      let created = 0;
      for (const idx of selectedStepIndexes) {
        const step = preset.steps[idx];
        if (!step) continue;
        const dueDate = addDaysToDateStr(anchorDate, -step.daysBeforeTarget) || anchorDate;
        await onCreateTask({
          title: `${presetTaskTarget.title}: ${step.title}`.slice(0, 160),
          description: `[${presetTaskTarget.category} · ${preset.label}] ${step.description}`,
          projectId: presetTaskTarget.projectId,
          projectName: presetTaskTarget.projectName,
          assigneeEmail: presetTaskTarget.ownerEmail,
          assigneeName: presetTaskTarget.ownerName,
          dueDate,
          scheduledDate: presetTaskTarget.milestoneDate || dueDate,
          priority: step.priority,
          status: "Todo",
        });
        created += 1;
      }
      setFeedbackMsg(
        `Created ${created} linked workflow task${created === 1 ? "" : "s"} in Tasks & Planner.`
      );
      setPresetTaskTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to create workflow tasks.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">Phase 03 · Creative Operations</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Creative Work & Deliverables
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Manage project-linked deliverables across Graphic Design, Advertising & Promotions, Social & Paid Media, Video, and Events with reusable workflow checklists and milestone tasks.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={projects.length === 0}
            onClick={() => openCreateForm(disciplineFilter === "All" ? undefined : disciplineFilter)}
            className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Deliverable</span>
          </button>
        )}
      </div>

      {/* Discipline Switcher Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#E5E1D8] bg-white p-2">
        <button
          type="button"
          onClick={() => setDisciplineFilter("All")}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            disciplineFilter === "All"
              ? "bg-[#0B132B] text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          All Disciplines ({deliverables.filter((d) => d.status !== "Archived").length})
        </button>
        {CREATIVE_DISCIPLINES.map((disc) => {
          const count = deliverables.filter(
            (d) => d.category === disc && d.status !== "Archived"
          ).length;
          return (
            <button
              key={disc}
              type="button"
              onClick={() => setDisciplineFilter(disc)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                disciplineFilter === disc
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {disc} ({count})
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#E5E1D8] bg-white p-4 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <label htmlFor="cw-search" className="block text-xs font-medium text-slate-600">
            Search Deliverables
          </label>
          <input
            id="cw-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Title, brief, owner, or project..."
            className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor="cw-project-filter" className="block text-xs font-medium text-slate-600">
            Project
          </label>
          <select
            id="cw-project-filter"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="All">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="cw-status-filter" className="block text-xs font-medium text-slate-600">
            Status
          </label>
          <select
            id="cw-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as CreativeDeliverableStatus | "Active")
            }
            className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="Active">Active (Exclude Archived)</option>
            {CREATIVE_DELIVERABLE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {feedbackMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900"
        >
          {feedbackMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Deliverable Create / Edit Drawer Form */}
      {formOpen && canEdit && (
        <form
          onSubmit={handleSaveDeliverable}
          className="space-y-4 rounded-lg border border-indigo-200 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {editing ? `Edit Deliverable (${editing.title})` : "Create Creative Deliverable"}
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditing(null);
              }}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="deliv-project" className="block text-xs font-medium text-slate-700">
                Linked Project
              </label>
              <select
                id="deliv-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="deliv-category" className="block text-xs font-medium text-slate-700">
                Creative Discipline
              </label>
              <select
                id="deliv-category"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as CreativeDiscipline)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
              >
                {CREATIVE_DISCIPLINES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="deliv-preset" className="block text-xs font-medium text-slate-700">
                Reusable Workflow Preset
              </label>
              <select
                id="deliv-preset"
                value={workflowPreset}
                onChange={(e) => setWorkflowPreset(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
              >
                {CREATIVE_WORKFLOW_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.category})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="deliv-title" className="block text-xs font-medium text-slate-700">
                Deliverable Title
              </label>
              <input
                id="deliv-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Ice Coffee Launch Reel 9:16 + Carousel Kit"
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="deliv-owner" className="block text-xs font-medium text-slate-700">
                Owner / Member
              </label>
              <select
                id="deliv-owner"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">Unassigned</option>
                {activeRoster.map((r) => (
                  <option key={r.email} value={r.email}>
                    {r.displayName} ({r.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="deliv-target" className="block text-xs font-medium text-slate-700">
                Target Due Date
              </label>
              <input
                id="deliv-target"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="deliv-milestone" className="block text-xs font-medium text-slate-700">
                Milestone Date (Planner)
              </label>
              <input
                id="deliv-milestone"
                type="date"
                value={milestoneDate}
                onChange={(e) => setMilestoneDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="deliv-priority" className="block text-xs font-medium text-slate-700">
                Priority
              </label>
              <select
                id="deliv-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="deliv-status" className="block text-xs font-medium text-slate-700">
                Status
              </label>
              <select
                id="deliv-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as CreativeDeliverableStatus)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
              >
                {CREATIVE_DELIVERABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="deliv-brief" className="block text-xs font-medium text-slate-700">
                Category Brief & Copy Placeholders
              </label>
              <button
                type="button"
                onClick={handleApplyBriefTemplate}
                className="text-xs font-medium text-indigo-700 hover:underline"
              >
                Insert {getPresetById(workflowPreset).label} Template
              </button>
            </div>
            <textarea
              id="deliv-brief"
              rows={6}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm leading-relaxed text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditing(null);
              }}
              className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy ? "Saving..." : editing ? "Save Deliverable" : "Create Deliverable"}
            </button>
          </div>
        </form>
      )}

      {/* Preset Workflow Task Generator Modal */}
      {presetTaskTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Generate workflow tasks and milestones"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-lg rounded-lg border border-[#E5E1D8] bg-white p-5 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">
              Generate Workflow Tasks & Milestones
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Create linked tasks in <strong>Tasks</strong> & <strong>Planner</strong> from the{" "}
              <span className="font-medium">{getPresetById(presetTaskTarget.workflowPreset).label}</span>{" "}
              checklist for <strong>{presetTaskTarget.title}</strong>.
            </p>

            <ul className="mt-4 divide-y divide-[#EFECE4] rounded-md border border-[#E5E1D8]">
              {getPresetById(presetTaskTarget.workflowPreset).steps.map((step, idx) => {
                const checked = selectedStepIndexes.includes(idx);
                return (
                  <li key={step.title} className="p-3">
                    <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedStepIndexes((prev) => [...prev, idx]);
                          } else {
                            setSelectedStepIndexes((prev) => prev.filter((i) => i !== idx));
                          }
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <div>
                        <span className="font-medium text-slate-900">{step.title}</span>
                        <p className="mt-0.5 text-xs text-slate-500">{step.description}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          Priority: {step.priority} · Offset: T-{step.daysBeforeTarget}d
                        </p>
                      </div>
                    </label>
                  </li>
                );
              })}
            </ul>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPresetTaskTarget(null)}
                className="rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || selectedStepIndexes.length === 0}
                onClick={handleConfirmGenerateTasks}
                className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {busy
                  ? "Creating..."
                  : `Create ${selectedStepIndexes.length} Linked Task${
                      selectedStepIndexes.length === 1 ? "" : "s"
                    }`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deliverables List */}
      {loading && deliverables.length === 0 ? (
        <div className="rounded-lg border border-[#E5E1D8] bg-white p-10 text-center text-sm text-slate-500">
          Loading creative deliverables...
        </div>
      ) : filteredDeliverables.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#D6D2C9] bg-white p-10 text-center">
          <Layers className="mx-auto h-6 w-6 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-800">
            No creative deliverables match the current filter
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create a project-linked deliverable using a category template for Graphic Design, Ads, Social, Video, or Events.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDeliverables.map((item) => {
            const preset = getPresetById(item.workflowPreset);
            const projectTaskCount = tasks.filter(
              (t) =>
                !t.archived &&
                t.projectId === item.projectId &&
                t.title.toLowerCase().includes(item.title.toLowerCase())
            ).length;

            return (
              <article
                key={item.id}
                className="rounded-lg border border-[#E5E1D8] bg-white p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono text-indigo-700 font-medium">{item.category}</span>
                      <span className="text-slate-300">·</span>
                      <button
                        type="button"
                        onClick={() => onOpenProject(item.projectId)}
                        className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-indigo-700 hover:underline"
                      >
                        <span>{item.projectName}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <span className="text-slate-300">·</span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium ${DELIVERABLE_STATUS_CLASSES[item.status]}`}
                      >
                        {item.status}
                      </span>
                      <PriorityLabel priority={item.priority} />
                    </div>

                    <h2 className="mt-1.5 text-base font-semibold text-slate-900">{item.title}</h2>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>Workflow: {preset.label}</span>
                      <span>Owner: {item.ownerName || "Unassigned"}</span>
                      {item.targetDate && (
                        <span className="font-mono">Due {item.targetDate}</span>
                      )}
                      {item.milestoneDate && (
                        <span className="font-mono">Milestone {item.milestoneDate}</span>
                      )}
                      <span className="font-mono">v{item.version}</span>
                      {projectTaskCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckSquare className="h-3 w-3" aria-hidden="true" />
                          {projectTaskCount} linked tasks
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenProductionForProject(item.projectId, item.id)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Submit Proof / Queue</span>
                    </button>

                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenGenerateTasks(item)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
                        >
                          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Workflow Tasks</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          aria-label={`Edit ${item.title}`}
                          className="rounded-md border border-[#D6D2C9] bg-white p-1.5 text-slate-600 hover:text-indigo-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await onDeleteDeliverable(item.id);
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : "Failed to delete deliverable."
                              );
                            }
                          }}
                          aria-label={`Delete ${item.title}`}
                          className="rounded-md border border-[#D6D2C9] bg-white p-1.5 text-slate-500 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {item.brief && (
                  <pre className="mt-3 whitespace-pre-wrap rounded-md border border-[#EFECE4] bg-[#FAF8F5] px-3.5 py-2.5 font-sans text-xs leading-relaxed text-slate-700">
                    {item.brief}
                  </pre>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
