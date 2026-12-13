import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, FilePlus2, Loader2, Sparkles } from "lucide-react";
import type { AILanguage, AIOutputType, Project } from "../types";

interface AIStudioViewProps {
  projects: Project[];
  canEdit: boolean;
  getAuthToken: () => Promise<string | null>;
  onAppendToBrief: (projectId: string, addition: string) => Promise<void>;
  onOpenProject: (projectId: string) => void;
}

const OUTPUT_OPTIONS: { id: AIOutputType; label: string }[] = [
  { id: "creative_brief", label: "Creative Brief" },
  { id: "social_caption", label: "Social Caption" },
  { id: "shot_list", label: "Shot List" },
];

const LANGUAGE_OPTIONS: AILanguage[] = ["English", "Sinhala"];

export function AIStudioView({
  projects,
  canEdit,
  getAuthToken,
  onAppendToBrief,
  onOpenProject,
}: AIStudioViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? "");
  const [outputType, setOutputType] = useState<AIOutputType>("creative_brief");
  const [language, setLanguage] = useState<AILanguage>("English");
  const [additionalNotes, setAdditionalNotes] = useState("");

  const [isGenerating, setIsGenerating] = useState(false);
  const [isAppending, setIsAppending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [generatedOutput, setGeneratedOutput] = useState("");
  const [generatedMeta, setGeneratedMeta] = useState<{
    projectName: string;
    language: AILanguage;
    outputType: AIOutputType;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [appended, setAppended] = useState(false);

  useEffect(() => {
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0]?.id ?? "");
    }
  }, [projects, selectedProjectId]);

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const handleGenerate = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit) return;
    setErrorMsg("");
    setCopied(false);
    setAppended(false);

    if (!selectedProject) {
      setErrorMsg("Select or create a project before generating AI copy.");
      return;
    }

    const token = await getAuthToken();
    if (!token) {
      setErrorMsg("Unable to acquire a valid Google session token. Sign in again and retry.");
      return;
    }

    setIsGenerating(true);
    try {
      const response = await fetch("/api/ai/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectName: selectedProject.name,
          campaignBrand: selectedProject.campaignBrand,
          deliverableType: selectedProject.deliverableType,
          brief: selectedProject.brief,
          outputType,
          language,
          additionalNotes: additionalNotes.trim(),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        output?: string;
        error?: string;
      };

      if (!response.ok || !payload.output) {
        setErrorMsg(
          payload.error || `Generation failed with status ${response.status}. Please try again.`
        );
        return;
      }

      setGeneratedOutput(payload.output);
      setGeneratedMeta({
        projectName: selectedProject.name,
        language,
        outputType,
      });
    } catch {
      setErrorMsg("Unable to reach the server AI route. Verify the app server is running and retry.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedOutput) return;
    try {
      await navigator.clipboard.writeText(generatedOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg("Clipboard write failed. Select the text manually to copy.");
    }
  };

  const handleAppend = async () => {
    if (!canEdit || !selectedProject || !generatedOutput || isAppending) return;
    setErrorMsg("");
    setIsAppending(true);
    try {
      await onAppendToBrief(selectedProject.id, generatedOutput);
      setAppended(true);
      window.setTimeout(() => setAppended(false), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to append draft to shared brief."
      );
    } finally {
      setIsAppending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E1D8] pb-6">
        <p className="text-xs font-medium text-slate-500">
          Server-Verified Gemini Studio
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          AI Creative Studio
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
          Draft creative briefs, bilingual social captions, or production shot lists grounded in an existing project. Factual product claims and nutritional copy remain placeholders pending QA sign-off.
        </p>
      </div>

      {!canEdit && (
        <div
          role="status"
          className="rounded-lg border border-[#E5E1D8] bg-white px-4 py-3 text-sm text-slate-700"
        >
          AI Studio generation and brief updates require Editor or Owner access in the shared workspace.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Configuration Form */}
        <form
          onSubmit={handleGenerate}
          className="space-y-5 rounded-lg border border-[#E5E1D8] bg-white p-5 lg:col-span-5"
        >
          <div>
            <label htmlFor="ai-project-select" className="block text-sm font-medium text-slate-800">
              Project
            </label>
            <select
              id="ai-project-select"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              disabled={!canEdit || isGenerating || projects.length === 0}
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
              <div className="mt-2 rounded-md border border-[#EFECE4] bg-[#FAF8F5] px-3 py-2.5 text-xs text-slate-600">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-800">{selectedProject.campaignBrand}</span>
                  <button
                    type="button"
                    onClick={() => onOpenProject(selectedProject.id)}
                    className="text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    Open Project
                  </button>
                </div>
                <p className="mt-1 line-clamp-2 text-slate-500">
                  {selectedProject.brief || "No existing brief text."}
                </p>
              </div>
            )}
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800">Output Format</span>
            <div
              role="group"
              aria-label="Output Format"
              className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-md border border-[#E2DFD7] bg-[#FAF8F5] p-1"
            >
              {OUTPUT_OPTIONS.map((option) => {
                const active = outputType === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!canEdit || isGenerating}
                    onClick={() => setOutputType(option.id)}
                    aria-pressed={active}
                    className={`rounded px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap ${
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
                    className={`rounded px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap ${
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
              Additional Direction <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="ai-notes-input"
              rows={3}
              disabled={!canEdit || isGenerating}
              value={additionalNotes}
              onChange={(e) => setAdditionalNotes(e.target.value)}
              placeholder="e.g. Focus on Colombo modern trade launch, warm minimalist tone, 15s vertical pacing..."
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

          <button
            type="submit"
            disabled={!canEdit || isGenerating || !selectedProject}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Generating...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Generate Draft</span>
              </>
            )}
          </button>
        </form>

        {/* Right: Output Panel */}
        <section
          aria-labelledby="ai-output-heading"
          className="flex flex-col rounded-lg border border-[#E5E1D8] bg-white p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-3">
            <div>
              <h2 id="ai-output-heading" className="text-sm font-semibold text-slate-900">
                Generated Draft
              </h2>
              {generatedMeta && (
                <p className="mt-0.5 text-xs text-slate-500">
                  {generatedMeta.projectName} ·{" "}
                  {OUTPUT_OPTIONS.find((o) => o.id === generatedMeta.outputType)?.label} ·{" "}
                  {generatedMeta.language}
                </p>
              )}
            </div>

            {generatedOutput && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>

                {selectedProject && canEdit && (
                  <button
                    type="button"
                    disabled={isAppending}
                    onClick={handleAppend}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
                  >
                    {appended ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{appended ? "Appended to Brief" : "Append to Brief"}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 flex-1">
            {isGenerating ? (
              <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600" aria-hidden="true" />
                <p className="mt-3 font-medium text-slate-700">
                  Drafting {language}{" "}
                  {OUTPUT_OPTIONS.find((o) => o.id === outputType)?.label.toLowerCase()}...
                </p>
              </div>
            ) : generatedOutput ? (
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">
                {generatedOutput}
              </pre>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center rounded-md border border-dashed border-[#E2DFD7] bg-[#FAF8F5] px-6 text-center">
                <p className="text-sm font-medium text-slate-800">Ready to draft</p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
                  Choose a project, pick Creative Brief, Social Caption, or Shot List in English or Sinhala, and click Generate Draft.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
