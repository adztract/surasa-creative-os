import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FilePlus2,
  FileText,
  Layers,
  ListPlus,
  Loader2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type { TaskFormInput } from "../services/operationsDb";
import {
  PRIORITIES,
  type AILanguage,
  type AIOutputType,
  type AIProposedTask,
  type AIQaFinding,
  type CreativeDeliverable,
  type DeliverableVersion,
  type Priority,
  type ProductionSpec,
  type Project,
  type WorkspaceTask,
} from "../types";
import { addDaysToDateStr, getColomboTodayDateStr } from "../utils/colomboTime";
import { evaluateDeterministicPreflightQa } from "../utils/preflightQa";

interface AIStudioViewProps {
  projects: Project[];
  deliverables: CreativeDeliverable[];
  specs: ProductionSpec[];
  versions: DeliverableVersion[];
  tasks: WorkspaceTask[];
  canEdit: boolean;
  getAuthToken: () => Promise<string | null>;
  onAppendToBrief: (projectId: string, addition: string) => Promise<void>;
  onReplaceBrief: (projectId: string, newBrief: string) => Promise<void>;
  onUpdateDeliverableBrief: (deliverableId: string, newBrief: string) => Promise<void>;
  onCreateTask: (input: TaskFormInput) => Promise<void>;
  onOpenProject: (projectId: string) => void;
  onOpenProduction: (projectId: string) => void;
}

const LEGACY_OUTPUT_OPTIONS: { id: AIOutputType; label: string; hint: string }[] = [
  { id: "creative_brief", label: "Creative Brief", hint: "Structured Markdown brief" },
  { id: "social_caption", label: "Social Caption", hint: "3 bilingual caption options" },
  { id: "shot_list", label: "Shot List", hint: "Video & reel shot breakdown" },
];

const PHASE05_OUTPUT_OPTIONS: { id: AIOutputType; label: string; hint: string }[] = [
  { id: "creative_director", label: "Creative Director", hint: "Critique + direction + tasks" },
  { id: "campaign_planner", label: "Campaign Planner", hint: "Channel rollout + milestones" },
  { id: "brief_generator", label: "Brief Generator", hint: "Unified brief + setup tasks" },
  { id: "weekly_planner", label: "Weekly Planner", hint: "Colombo week prioritization" },
  { id: "preflight_qa", label: "Advisory Preflight QA", hint: "Spec & copy compliance check" },
];

const ALL_OUTPUT_OPTIONS = [...LEGACY_OUTPUT_OPTIONS, ...PHASE05_OUTPUT_OPTIONS];
const LANGUAGE_OPTIONS: AILanguage[] = ["English", "Sinhala"];
type AIProvider = "gemini" | "openai";
const PROVIDER_NAMES = { gemini: "Gemini", openai: "OpenAI" } as const;
const PROVIDER_KEYS = { gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY" } as const;

interface EditableProposedTask {
  key: string;
  selected: boolean;
  title: string;
  description: string;
  priority: Priority;
  dueDate: string;
}

export function AIStudioView({
  projects,
  deliverables,
  specs,
  versions,
  tasks,
  canEdit,
  getAuthToken,
  onAppendToBrief,
  onReplaceBrief,
  onUpdateDeliverableBrief,
  onCreateTask,
  onOpenProject,
  onOpenProduction,
}: AIStudioViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? "");
  const [selectedDeliverableId, setSelectedDeliverableId] = useState<string>("");
  const [outputType, setOutputType] = useState<AIOutputType>("creative_director");
  const [language, setLanguage] = useState<AILanguage>("English");
  const [additionalNotes, setAdditionalNotes] = useState("");

  const [provider, setProvider] = useState<AIProvider>("gemini");
  const [providerStatus, setProviderStatus] = useState<Partial<Record<AIProvider, boolean>>>({});
  const aiServerConfigured = providerStatus[provider];
  const providerName = PROVIDER_NAMES[provider];
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingBrief, setIsSavingBrief] = useState(false);
  const [confirmReplaceBrief, setConfirmReplaceBrief] = useState(false);
  const [isCreatingTasks, setIsCreatingTasks] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const [draftText, setDraftText] = useState("");
  const [editableTasks, setEditableTasks] = useState<EditableProposedTask[]>([]);
  const [qaFindings, setQaFindings] = useState<AIQaFinding[]>([]);
  const [generatedMeta, setGeneratedMeta] = useState<{
    projectName: string;
    language: AILanguage;
    outputType: AIOutputType;
    provider: AIProvider;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { aiConfigured?: boolean; aiProviders?: Partial<Record<AIProvider, boolean>> } | null) => {
        if (active) setProviderStatus(data?.aiProviders ?? { gemini: data?.aiConfigured });
      })
      .catch(() => {
        if (active) setProviderStatus({});
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0]?.id ?? "");
    }
  }, [projects, selectedProjectId]);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const projectDeliverables = useMemo(
    () => deliverables.filter((d) => d.projectId === selectedProjectId && d.status !== "Archived"),
    [deliverables, selectedProjectId]
  );

  const projectSpecs = useMemo(
    () => specs.filter((s) => s.projectId === selectedProjectId),
    [specs, selectedProjectId]
  );

  const projectOpenTasks = useMemo(
    () =>
      tasks.filter(
        (t) => t.projectId === selectedProjectId && !t.archived && t.status !== "Done"
      ),
    [tasks, selectedProjectId]
  );

  useEffect(() => {
    if (
      selectedDeliverableId &&
      !projectDeliverables.some((d) => d.id === selectedDeliverableId)
    ) {
      setSelectedDeliverableId("");
    }
  }, [projectDeliverables, selectedDeliverableId]);

  const selectedDeliverable =
    projectDeliverables.find((d) => d.id === selectedDeliverableId) ?? null;

  const primarySpecForContext = useMemo(() => {
    if (selectedDeliverable) {
      const match = projectSpecs.find((s) => s.deliverableId === selectedDeliverable.id);
      if (match) return match;
    }
    return projectSpecs[0] ?? null;
  }, [projectSpecs, selectedDeliverable]);

  const projectVersions = useMemo(() => {
    if (!selectedProject) return [];
    return versions.filter((v) => v.projectId === selectedProject.id);
  }, [versions, selectedProject]);

  // Deterministic Local Preflight & Copy Compliance Check (runs without Gemini API)
  const localQaReport = useMemo(() => {
    if (!selectedProject || !primarySpecForContext) return null;
    const checks = evaluateDeterministicPreflightQa({
      project: selectedProject,
      spec: primarySpecForContext,
      versions: projectVersions,
    });
    const warningCount = checks.filter((c) => c.severity === "warning").length;
    return {
      checks,
      warningCount,
      readyForApproval: warningCount === 0,
    };
  }, [selectedProject, primarySpecForContext, projectVersions]);

  const buildGroundedContextPayload = () => {
    const today = getColomboTodayDateStr();
    const creativeContext =
      projectDeliverables.length > 0
        ? projectDeliverables
            .slice(0, 12)
            .map(
              (d) =>
                `- [${d.category}] ${d.title} (Status: ${d.status}, Priority: ${d.priority}, Target: ${
                  d.targetDate || "unscheduled"
                }, Milestone: ${d.milestoneDate || "none"})${
                  d.id === selectedDeliverableId ? " [FOCUS DELIVERABLE]" : ""
                }${d.brief ? `\n  Brief snippet: ${d.brief.slice(0, 220)}` : ""}`
            )
            .join("\n")
        : "";

    const productionSpecSummary = primarySpecForContext
      ? [
          `Deliverable: ${primarySpecForContext.deliverableTitle || selectedProject?.name}`,
          `Dimensions: ${primarySpecForContext.dimensions || "MISSING"}`,
          `Bleed: ${primarySpecForContext.bleed || "MISSING"}`,
          `Color Mode: ${primarySpecForContext.colorMode}`,
          `Substrate/Finish: ${primarySpecForContext.substrateFinish || "Unspecified"}`,
          `Label Copy Status: ${primarySpecForContext.labelCopyStatus}`,
          `Placeholders Note: ${primarySpecForContext.labelPlaceholdersNote || "None"}`,
          ...(provider === "gemini" ? [`Vendor Notes: ${primarySpecForContext.vendorNotes || "None"}`] : []),
          `Checks -> Bleed:${primarySpecForContext.bleedVerified}, CMYK:${primarySpecForContext.cmykVerified}, FontsOutlined:${primarySpecForContext.fontsOutlined}, BarcodeQuietZone:${primarySpecForContext.barcodeQuietZone}, FoodPlaceholdersOnly:${primarySpecForContext.foodLabelPlaceholdersOnly}`,
        ].join(" | ")
      : "";

    const openTasksSummary =
      projectOpenTasks.length > 0
        ? projectOpenTasks
            .slice(0, 15)
            .map(
              (t) =>
                `- ${t.title} [${t.status}, ${t.priority}${
                  t.dueDate ? `, due ${t.dueDate}` : ""
                }${provider === "gemini" && t.assigneeName ? `, owner ${t.assigneeName}` : ""}]`
            )
            .join("\n")
        : "";

    return {
      colomboToday: today,
      creativeContext,
      productionSpecSummary,
      openTasksSummary,
    };
  };

  const handleGenerate = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit) return;
    setErrorMsg("");
    setStatusMessage("");
    setCopied(false);
    setConfirmReplaceBrief(false);

    if (!selectedProject) {
      setErrorMsg("Select or create a project before running AI Studio.");
      return;
    }

    const token = await getAuthToken();
    if (!token) {
      setErrorMsg("Unable to acquire a valid Google session token. Sign in again and retry.");
      return;
    }

    const grounded = buildGroundedContextPayload();

    setIsGenerating(true);
    try {
      const response = await fetch("/api/ai/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          provider,
          projectName: selectedProject.name,
          campaignBrand: selectedProject.campaignBrand,
          deliverableType: selectedProject.deliverableType,
          brief: selectedProject.brief,
          outputType,
          language,
          additionalNotes: additionalNotes.trim(),
          ...grounded,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        output?: string;
        proposedTasks?: AIProposedTask[];
        qaFindings?: AIQaFinding[];
        error?: string;
        code?: string;
      };

      if (!response.ok || !payload.output) {
        if (payload.code === `${PROVIDER_KEYS[provider]}_MISSING`) {
          setProviderStatus((previous) => ({ ...previous, [provider]: false }));
        }
        setErrorMsg(
          payload.error || `Generation failed with status ${response.status}. Please try again.`
        );
        return;
      }

      setProviderStatus((previous) => ({ ...previous, [provider]: true }));
      setDraftText(payload.output);
      const colomboToday = getColomboTodayDateStr();
      const normalizedTasks: EditableProposedTask[] = Array.isArray(payload.proposedTasks)
        ? payload.proposedTasks
            .filter((t) => typeof t?.title === "string" && t.title.trim().length > 0)
            .map((t, idx) => {
              const offset =
                typeof t.dueDateOffsetDays === "number" && Number.isFinite(t.dueDateOffsetDays)
                  ? Math.max(0, Math.min(90, Math.round(t.dueDateOffsetDays)))
                  : idx + 2;
              const prio: Priority = PRIORITIES.includes(t.priority) ? t.priority : "Medium";
              return {
                key: `ai-task-${Date.now()}-${idx}`,
                selected: true,
                title: t.title.trim().slice(0, 160),
                description: (t.description || "").trim().slice(0, 4000),
                priority: prio,
                dueDate: addDaysToDateStr(colomboToday, offset),
              };
            })
        : [];
      setEditableTasks(normalizedTasks);
      setQaFindings(Array.isArray(payload.qaFindings) ? payload.qaFindings : []);
      setGeneratedMeta({
        projectName: selectedProject.name,
        language,
        outputType,
        provider,
      });
    } catch {
      setErrorMsg("Unable to reach the server AI route. Verify the app server is running and retry.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!draftText) return;
    try {
      await navigator.clipboard.writeText(draftText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg("Clipboard write failed. Select the text manually to copy.");
    }
  };

  const handleAppend = async () => {
    if (!canEdit || !selectedProject || !draftText.trim() || isSavingBrief) return;
    setErrorMsg("");
    setStatusMessage("");
    setIsSavingBrief(true);
    try {
      await onAppendToBrief(selectedProject.id, draftText);
      setStatusMessage(`Appended reviewed draft to "${selectedProject.name}" brief.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to append draft to shared brief."
      );
    } finally {
      setIsSavingBrief(false);
    }
  };

  const handleReplace = async () => {
    if (!canEdit || !selectedProject || !draftText.trim() || isSavingBrief) return;
    setErrorMsg("");
    setStatusMessage("");
    setIsSavingBrief(true);
    try {
      await onReplaceBrief(selectedProject.id, draftText);
      setConfirmReplaceBrief(false);
      setStatusMessage(`Replaced "${selectedProject.name}" brief with reviewed draft.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to replace shared project brief."
      );
    } finally {
      setIsSavingBrief(false);
    }
  };

  const handleApplyToDeliverable = async () => {
    if (!canEdit || !selectedDeliverable || !draftText.trim() || isSavingBrief) return;
    setErrorMsg("");
    setStatusMessage("");
    setIsSavingBrief(true);
    try {
      await onUpdateDeliverableBrief(selectedDeliverable.id, draftText);
      setStatusMessage(`Updated deliverable brief for "${selectedDeliverable.title}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to apply draft to creative deliverable."
      );
    } finally {
      setIsSavingBrief(false);
    }
  };

  const handleCreateSelectedTasks = async () => {
    if (!canEdit || !selectedProject || isCreatingTasks) return;
    const toCreate = editableTasks.filter((t) => t.selected && t.title.trim().length > 0);
    if (toCreate.length === 0) return;

    setErrorMsg("");
    setStatusMessage("");
    setIsCreatingTasks(true);
    try {
      for (const task of toCreate) {
        await onCreateTask({
          title: task.title.trim(),
          description: task.description.trim(),
          projectId: selectedProject.id,
          projectName: selectedProject.name,
          assigneeEmail: "",
          assigneeName: "",
          dueDate: task.dueDate,
          scheduledDate: task.dueDate,
          priority: task.priority,
          status: "Todo",
        });
      }
      setEditableTasks((prev) => prev.filter((t) => !t.selected));
      setStatusMessage(`Created ${toCreate.length} reviewed task(s) on "${selectedProject.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create proposed tasks.");
    } finally {
      setIsCreatingTasks(false);
    }
  };

  const selectedModeLabel = ALL_OUTPUT_OPTIONS.find((o) => o.id === outputType)?.label ?? outputType;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E1D8] pb-6">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Project-grounded AI & Preflight QA
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            AI Creative Intelligence
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Creative Director critiques, Campaign Plans, Brief Synthesis, Colombo Weekly Planning, and Advisory Preflight QA grounded in live project deliverables, specs, and tasks. Edit outputs before saving.
          </p>
        </div>

        <div className="text-xs">
          {aiServerConfigured === true && (
            <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {providerName} configured
            </span>
          )}
          {aiServerConfigured === false && (
            <span className="inline-flex items-center gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {providerName} setup needed
            </span>
          )}
        </div>
      </div>

      {!canEdit && (
        <div
          role="status"
          className="rounded-lg border border-[#E5E1D8] bg-white px-4 py-3 text-sm text-slate-700"
        >
          AI generation and saving drafts/tasks require Editor or Owner access in the active workspace.
        </div>
      )}

      {aiServerConfigured === false && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950"
        >
          <strong>{providerName} setup:</strong> Add <code className="font-mono">{PROVIDER_KEYS[provider]}</code> in Google AI Studio Settings → Secrets to enable generation. Local Preflight QA is available.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Grounded Context & Mode Form */}
        <form
          onSubmit={handleGenerate}
          className="space-y-5 rounded-lg border border-[#E5E1D8] bg-white p-5 lg:col-span-5"
        >
          <div>
            <label htmlFor="ai-provider" className="block text-sm font-medium text-slate-800">AI Provider</label>
            <select id="ai-provider" value={provider} disabled={isGenerating}
              onChange={(event) => {
                setProvider(event.target.value as AIProvider);
                setErrorMsg("");
              }}
              className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600">
              <option value="gemini">Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
            <p className="mt-1.5 text-xs text-slate-600">Running a request sends the selected project context to {providerName}.</p>
          </div>
          <div>
            <label htmlFor="ai-project-select" className="block text-sm font-medium text-slate-800">
              Target Project
            </label>
            <select
              id="ai-project-select"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={isGenerating || projects.length === 0}
              className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:bg-slate-50"
            >
              {projects.length === 0 ? (
                <option value="">No projects available</option>
              ) : (
                projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name} ({project.deliverableType})
                  </option>
                ))
              )}
            </select>
            {selectedProject && (
              <div className="mt-2 rounded-md border border-[#EFECE4] bg-[#FAF8F5] px-3 py-2.5 text-xs text-slate-600 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800">{selectedProject.campaignBrand}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenProject(selectedProject.id)}
                      className="text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      Open Project
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProduction(selectedProject.id)}
                      className="text-slate-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      Print & QA
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                  <span>{projectDeliverables.length} creative deliverables</span>
                  <span>{projectSpecs.length} print specs</span>
                  <span>{projectOpenTasks.length} open tasks</span>
                </div>
              </div>
            )}
          </div>

          {projectDeliverables.length > 0 && (
            <div>
              <label
                htmlFor="ai-deliverable-select"
                className="block text-sm font-medium text-slate-800"
              >
                Focus Creative Deliverable <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="ai-deliverable-select"
                value={selectedDeliverableId}
                onChange={(e) => setSelectedDeliverableId(e.target.value)}
                disabled={isGenerating}
                className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="">Entire project context</option>
                {projectDeliverables.map((d) => (
                  <option key={d.id} value={d.id}>
                    [{d.category}] {d.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-3">
            <span className="block text-sm font-medium text-slate-800">
              Phase 05 Intelligence Modes
            </span>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {PHASE05_OUTPUT_OPTIONS.map((option) => {
                const active = outputType === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!canEdit || isGenerating}
                    onClick={() => setOutputType(option.id)}
                    aria-pressed={active}
                    className={`rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                      active
                        ? "border-indigo-600 bg-indigo-50/70 text-slate-900"
                        : "border-[#E2DFD7] bg-[#FAF8F5] text-slate-700 hover:bg-white"
                    }`}
                  >
                    <span className="block text-xs font-semibold">{option.label}</span>
                    <span className="block text-[11px] text-slate-500">{option.hint}</span>
                  </button>
                );
              })}
            </div>

            <span className="block pt-1 text-xs font-medium text-slate-500">
              Quick Studio Copy Drafts
            </span>
            <div
              role="group"
              aria-label="Studio Copy Formats"
              className="grid grid-cols-3 gap-1.5 rounded-md border border-[#E2DFD7] bg-[#FAF8F5] p-1"
            >
              {LEGACY_OUTPUT_OPTIONS.map((option) => {
                const active = outputType === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!canEdit || isGenerating}
                    onClick={() => setOutputType(option.id)}
                    aria-pressed={active}
                    className={`rounded px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-white text-slate-900 shadow-xs border border-[#E2DFD7]"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800">Language</span>
            <div
              role="group"
              aria-label="Output Language"
              className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-md border border-[#E2DFD7] bg-[#FAF8F5] p-1"
            >
              {LANGUAGE_OPTIONS.map((lang) => {
                const active = language === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    disabled={!canEdit || isGenerating}
                    onClick={() => setLanguage(lang)}
                    aria-pressed={active}
                    className={`rounded px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-white text-slate-900 shadow-xs border border-[#E2DFD7]"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="ai-notes-input" className="block text-sm font-medium text-slate-800">
              Direction / Focus Prompt <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="ai-notes-input"
              rows={3}
              disabled={!canEdit || isGenerating}
              value={additionalNotes}
              onChange={(e) => setAdditionalNotes(e.target.value)}
              placeholder="e.g. Review Avurudu launch bottlenecks for this week in Colombo, or check 250g pouch print readiness..."
              className="mt-1.5 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:opacity-60"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900"
            >
              {statusMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={!canEdit || isGenerating || !selectedProject || aiServerConfigured === false}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Running {selectedModeLabel}...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Run {selectedModeLabel}</span>
              </>
            )}
          </button>

          {/* Local Deterministic Preflight Check (always runs without Gemini) */}
          <div className="rounded-md border border-[#E5E1D8] bg-[#FAF8F5] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Local Deterministic Preflight QA
              </span>
              {localQaReport ? (
                <span
                  className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                    localQaReport.readyForApproval
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {localQaReport.readyForApproval
                    ? "Checks Passed"
                    : `${localQaReport.warningCount} Warning(s)`}
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">No print spec yet</span>
              )}
            </div>
            {localQaReport ? (
              <ul className="space-y-1 text-[11px] text-slate-600">
                {localQaReport.checks.map((c, idx) => (
                  <li key={`${c.check}-${idx}`} className="flex items-start gap-1.5">
                    <span
                      className={`mt-0.5 font-mono uppercase text-[10px] ${
                        c.severity === "warning"
                          ? "text-amber-700"
                          : c.severity === "pass"
                          ? "text-emerald-700"
                          : "text-slate-500"
                      }`}
                    >
                      [{c.severity}]
                    </span>
                    <span>
                      <strong>{c.check}:</strong> {c.detail}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11px] text-slate-500">
                Create a Packaging or Print spec in Print & Approvals to evaluate dimensions, bleed, CMYK, and food-label copy placeholders locally.
              </p>
            )}
          </div>
        </form>

        {/* Right: Reviewable & Editable Output + Proposed Tasks + Advisory QA */}
        <div className="space-y-5 lg:col-span-7">
          <section
            aria-labelledby="ai-output-heading"
            className="flex flex-col rounded-lg border border-[#E5E1D8] bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-3">
              <div>
                <h2 id="ai-output-heading" className="text-sm font-semibold text-slate-900">
                  Review & Edit Draft Before Saving
                </h2>
                {generatedMeta && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {generatedMeta.projectName} ·{" "}
                    {ALL_OUTPUT_OPTIONS.find((o) => o.id === generatedMeta.outputType)?.label} ·{" "}
                    {generatedMeta.language} · {PROVIDER_NAMES[generatedMeta.provider]}
                  </p>
                )}
              </div>

              {draftText && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>

                  {selectedProject && canEdit && (
                    <>
                      <button
                        type="button"
                        disabled={isSavingBrief}
                        onClick={handleAppend}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                      >
                        <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Append to Project Brief</span>
                      </button>

                      {!confirmReplaceBrief ? (
                        <button
                          type="button"
                          disabled={isSavingBrief}
                          onClick={() => setConfirmReplaceBrief(true)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60 whitespace-nowrap"
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Replace Brief...</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSavingBrief}
                            onClick={handleReplace}
                            className="rounded-md bg-amber-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-800"
                          >
                            Confirm Replace
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReplaceBrief(false)}
                            className="rounded-md border border-[#D6D2C9] px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  {selectedDeliverable && canEdit && (
                    <button
                      type="button"
                      disabled={isSavingBrief}
                      onClick={handleApplyToDeliverable}
                      className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-900 hover:bg-indigo-100 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Apply to Deliverable Brief</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4">
              {isGenerating ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-600" aria-hidden="true" />
                  <p className="mt-3 font-medium text-slate-700">
                    Running {selectedModeLabel} in {language}...
                  </p>
                </div>
              ) : draftText ? (
                <div className="space-y-2">
                  <label htmlFor="ai-reviewed-draft" className="sr-only">
                    Editable AI Draft Output
                  </label>
                  <textarea
                    id="ai-reviewed-draft"
                    rows={14}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    disabled={!canEdit}
                    className="w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3.5 py-3 font-sans text-sm leading-relaxed text-slate-800 focus:border-indigo-600 focus:bg-white focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500">
                    Edit directly above before appending/replacing a project or deliverable brief. Never remove regulatory/nutrition placeholders without verified QA copy.
                  </p>
                </div>
              ) : (
                <div className="flex h-64 flex-col items-center justify-center rounded-md border border-dashed border-[#E2DFD7] bg-[#FAF8F5] px-6 text-center">
                  <p className="text-sm font-medium text-slate-800">Ready for grounded AI studio</p>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                    Select a project, choose Creative Director, Campaign Planner, Brief Generator, Weekly Planner, or Advisory Preflight QA, and inspect/edit proposed outputs before writing to Firestore.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Advisory AI QA Findings */}
          {qaFindings.length > 0 && (
            <section
              aria-labelledby="ai-qa-findings-heading"
              className="rounded-lg border border-amber-200 bg-white p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-700" aria-hidden="true" />
                  <h2 id="ai-qa-findings-heading" className="text-sm font-semibold text-slate-900">
                    Advisory AI Preflight & Copy QA Findings
                  </h2>
                </div>
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                  Advisory Only · Human QA Required
                </span>
              </div>
              <ul className="space-y-2 text-xs">
                {qaFindings.map((finding, idx) => (
                  <li
                    key={`${finding.check}-${idx}`}
                    className={`rounded-md border px-3 py-2 ${
                      finding.severity === "warning"
                        ? "border-amber-200 bg-amber-50/70 text-amber-950"
                        : finding.severity === "pass"
                        ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                        : "border-slate-200 bg-[#FAF8F5] text-slate-800"
                    }`}
                  >
                    <p className="font-semibold">
                      [{finding.severity.toUpperCase()}] {finding.check}
                    </p>
                    <p className="mt-0.5 leading-relaxed">{finding.detail}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Reviewable Proposed Tasks before Firestore creation */}
          {editableTasks.length > 0 && (
            <section
              aria-labelledby="ai-proposed-tasks-heading"
              className="rounded-lg border border-[#E5E1D8] bg-white p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    id="ai-proposed-tasks-heading"
                    className="flex items-center gap-2 text-sm font-semibold text-slate-900"
                  >
                    <ListPlus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                    <span>Proposed Operational Tasks</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Review, edit titles/dates/priorities, and uncheck items you do not want added to the shared task queue.
                  </p>
                </div>

                {canEdit && (
                  <button
                    type="button"
                    disabled={
                      isCreatingTasks || editableTasks.filter((t) => t.selected).length === 0
                    }
                    onClick={handleCreateSelectedTasks}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {isCreatingTasks ? "Creating..." : `Create Selected (${editableTasks.filter((t) => t.selected).length})`}
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {editableTasks.map((item) => (
                  <div
                    key={item.key}
                    className="rounded-md border border-[#E5E1D8] bg-[#FAF8F5] p-3 space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) =>
                          setEditableTasks((prev) =>
                            prev.map((row) =>
                              row.key === item.key ? { ...row, selected: e.target.checked } : row
                            )
                          )
                        }
                        aria-label={`Include task ${item.title}`}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <div className="flex-1 grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setEditableTasks((prev) =>
                              prev.map((row) =>
                                row.key === item.key ? { ...row, title: e.target.value } : row
                              )
                            )
                          }
                          aria-label="Proposed task title"
                          className="sm:col-span-6 rounded border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900"
                        />
                        <select
                          value={item.priority}
                          onChange={(e) =>
                            setEditableTasks((prev) =>
                              prev.map((row) =>
                                row.key === item.key
                                  ? { ...row, priority: e.target.value as Priority }
                                  : row
                              )
                            )
                          }
                          aria-label="Proposed task priority"
                          className="sm:col-span-3 rounded border border-[#D6D2C9] bg-white px-2 py-1.5 text-xs text-slate-900"
                        >
                          {PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          value={item.dueDate}
                          onChange={(e) =>
                            setEditableTasks((prev) =>
                              prev.map((row) =>
                                row.key === item.key ? { ...row, dueDate: e.target.value } : row
                              )
                            )
                          }
                          aria-label="Proposed task due date"
                          className="sm:col-span-3 rounded border border-[#D6D2C9] bg-white px-2 py-1.5 text-xs text-slate-900"
                        />
                      </div>
                    </div>
                    {item.description && (
                      <p className="pl-6 text-[11px] text-slate-600">{item.description}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
