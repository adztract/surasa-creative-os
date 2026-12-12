import { useEffect, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import type { Project } from "../types";

interface SettingsViewProps {
  projects: Project[];
  onResetSampleData: () => void;
}

export function SettingsView({ projects, onResetSampleData }: SettingsViewProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [aiStatus, setAiStatus] = useState<"checking" | "ready" | "unconfigured" | "unreachable">(
    "checking"
  );

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then(async (res) => {
        if (!res.ok) throw new Error("Health check failed");
        return (await res.json()) as { aiConfigured?: boolean };
      })
      .then((data) => {
        if (!active) return;
        setAiStatus(data.aiConfigured ? "ready" : "unconfigured");
      })
      .catch(() => {
        if (!active) return;
        setAiStatus("unreachable");
      });

    return () => {
      active = false;
    };
  }, []);

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(projects, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `surasa-creative-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleConfirmReset = () => {
    onResetSampleData();
    setConfirmReset(false);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="border-b border-[#E5E1D8] pb-6">
        <p className="text-xs font-medium text-slate-500">Workspace Configuration</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Settings & Data Boundaries
        </h1>
      </div>

      {/* Local Data Boundaries */}
      <section aria-labelledby="local-data-heading" className="rounded-lg border border-[#E5E1D8] bg-white p-5">
        <h2 id="local-data-heading" className="text-sm font-semibold text-slate-900">
          Browser-Local Storage & MVP Scope
        </h2>
        <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-600">
          <p>
            All creative projects, preflight checklists, asset reference links, and review logs in this MVP belong strictly to this browser via <code className="font-mono text-xs text-slate-800">localStorage</code>.
          </p>
          <p>
            Changes persist across page reloads on this device and browser profile, but are not synced across teammates or devices, and there is no shared user authentication or role-based access control.
          </p>
          <p className="font-mono text-xs tabular-nums text-slate-500">
            Currently stored: {projects.length} project record{projects.length === 1 ? "" : "s"}.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#EFECE4] pt-4">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON Backup</span>
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restore Sample Projects</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5">
              <span className="text-xs font-medium text-amber-900">
                Replace local projects with initial 3 sample records?
              </span>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="rounded bg-amber-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-900"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
              >
                Cancel
              </button>
            </div>
          )}

          {resetDone && (
            <span className="text-xs font-medium text-emerald-700">
              Sample projects restored.
            </span>
          )}
        </div>
      </section>

      {/* Server AI Connection Info */}
      <section aria-labelledby="ai-service-heading" className="rounded-lg border border-[#E5E1D8] bg-white p-5">
        <h2 id="ai-service-heading" className="text-sm font-semibold text-slate-900">
          Server-Side Gemini AI Integration
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          AI Studio routes prompts through the Node server endpoint (<code className="font-mono text-xs text-slate-800">/api/ai/generate</code>) using the server environment secret. Manual projects, checklists, and review workflows operate independently of AI availability.
        </p>
        <p className="mt-3 text-xs font-medium text-slate-700">
          Server AI Status:{" "}
          <span className="font-mono">
            {aiStatus === "checking" && "Checking server..."}
            {aiStatus === "ready" && "Configured (server key active)"}
            {aiStatus === "unconfigured" && "Awaiting GEMINI_API_KEY in Settings > Secrets"}
            {aiStatus === "unreachable" && "Server health check unavailable"}
          </span>
        </p>
      </section>
    </div>
  );
}
