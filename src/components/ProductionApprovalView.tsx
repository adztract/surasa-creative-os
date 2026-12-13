import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  HardDrive,
  Lock,
  Printer,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { StaleEditError } from "../firebase";
import {
  base64ToSafeBlob,
  fetchProofFile,
  readAndValidateProofFile,
  triggerSafeProofDownload,
  type DeliverableVersionInput,
  type PreparedProofPayload,
  type ProductionSpecInput,
} from "../services/creativeProductionDb";
import {
  LABEL_COPY_STATUSES,
  PRODUCTION_COLOR_MODES,
  type AuthenticatedSession,
  type CreativeDeliverable,
  type DeliverableVersion,
  type LabelCopyStatus,
  type ProductionColorMode,
  type ProductionSpec,
  type ProofFileRecord,
  type Project,
  type VersionDecisionType,
  type VersionReview,
  type WorkspaceId,
} from "../types";
import {
  MAX_FIRESTORE_PROOF_BYTES,
  evaluateDeterministicPreflightQa,
  getProductionSpecContextKey,
  resolveActiveProductionSpec,
} from "../utils/preflightQa";
import { normalizeSafeHttpUrl } from "../utils/url";
import { formatTimestamp } from "./StageText";

interface ProductionApprovalViewProps {
  workspaceId: WorkspaceId;
  projects: Project[];
  deliverables: CreativeDeliverable[];
  specs: ProductionSpec[];
  versions: DeliverableVersion[];
  versionReviews: VersionReview[];
  session: AuthenticatedSession;
  canEdit: boolean;
  initialProjectId?: string | null;
  initialDeliverableId?: string | null;
  onSaveSpec: (
    specId: string | null,
    expectedVersion: number | null,
    input: ProductionSpecInput
  ) => Promise<ProductionSpec>;
  onSubmitVersion: (input: DeliverableVersionInput) => Promise<string>;
  onRecordVersionReview: (
    version: DeliverableVersion,
    decision: VersionDecisionType,
    note: string
  ) => Promise<string>;
  onOpenProject: (projectId: string) => void;
}

export function ProductionApprovalView({
  workspaceId,
  projects,
  deliverables,
  specs,
  versions,
  versionReviews,
  session,
  canEdit,
  initialProjectId,
  initialDeliverableId,
  onSaveSpec,
  onSubmitVersion,
  onRecordVersionReview,
  onOpenProject,
}: ProductionApprovalViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || projects.find((p) => p.deliverableType === "Packaging" || p.deliverableType === "Print")?.id || projects[0]?.id || ""
  );
  const [selectedDeliverableId, setSelectedDeliverableId] = useState<string>(
    initialDeliverableId || ""
  );
  const [pendingSavedSpecs, setPendingSavedSpecs] = useState<Record<string, ProductionSpec>>({});
  const [queueFilter, setQueueFilter] = useState<"Pending" | "All" | "Approved" | "Changes Requested">("Pending");

  // Spec form state
  const [dimensions, setDimensions] = useState("");
  const [bleed, setBleed] = useState("3 mm all sides");
  const [colorMode, setColorMode] = useState<ProductionColorMode>("CMYK");
  const [substrateFinish, setSubstrateFinish] = useState("");
  const [vendorNotes, setVendorNotes] = useState("");
  const [labelCopyStatus, setLabelCopyStatus] = useState<LabelCopyStatus>("Placeholder Only");
  const [labelPlaceholdersNote, setLabelPlaceholdersNote] = useState(
    "[Approved Ingredient List] & [Verified Nutrition Panel] placeholders reserved pending QA sign-off."
  );
  const [bleedVerified, setBleedVerified] = useState(false);
  const [cmykVerified, setCmykVerified] = useState(false);
  const [fontsOutlined, setFontsOutlined] = useState(false);
  const [barcodeQuietZone, setBarcodeQuietZone] = useState(false);
  const [foodLabelPlaceholdersOnly, setFoodLabelPlaceholdersOnly] = useState(true);

  // Version submission state
  const [verDeliverableTitle, setVerDeliverableTitle] = useState("");
  const [verTag, setVerTag] = useState("v1.0");
  const [verUrl, setVerUrl] = useState("");
  const [verNote, setVerNote] = useState("");
  const [preparedProof, setPreparedProof] = useState<PreparedProofPayload | null>(null);
  const [proofReadError, setProofReadError] = useState("");
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [originalFileSize, setOriginalFileSize] = useState<number | null>(null);

  useEffect(() => {
    if (preparedProof && preparedProof.mimeType !== "application/pdf") {
      try {
        const blob = base64ToSafeBlob(preparedProof.contentBase64, preparedProof.mimeType);
        const url = URL.createObjectURL(blob);
        setProofPreviewUrl(url);
        return () => {
          URL.revokeObjectURL(url);
        };
      } catch {
        setProofPreviewUrl(null);
      }
    } else {
      setProofPreviewUrl(null);
    }
  }, [preparedProof]);

  // Review state per version
  const [reviewNotesByVersion, setReviewNotesByVersion] = useState<Record<string, string>>({});

  // Image Proof Safe Preview modal
  const [previewProof, setPreviewProof] = useState<{
    record: ProofFileRecord;
    objectUrl: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");

  const prevInitialProjectIdRef = useRef<string | null | undefined>(initialProjectId);
  const prevInitialDeliverableIdRef = useRef<string | null | undefined>(initialDeliverableId);
  const lastHydratedSignatureRef = useRef<string>("");

  // Sync only when explicit incoming route context changes (never overwrite manual dropdown picks)
  useEffect(() => {
    if (initialProjectId !== prevInitialProjectIdRef.current) {
      prevInitialProjectIdRef.current = initialProjectId;
      if (initialProjectId && projects.some((p) => p.id === initialProjectId)) {
        setSelectedProjectId(initialProjectId);
      }
    }
  }, [initialProjectId, projects]);

  useEffect(() => {
    setSelectedProjectId((prev) => {
      if (prev && projects.some((p) => p.id === prev)) return prev;
      if (initialProjectId && projects.some((p) => p.id === initialProjectId)) {
        return initialProjectId;
      }
      return (
        projects.find((p) => p.deliverableType === "Packaging" || p.deliverableType === "Print")
          ?.id ??
        projects[0]?.id ??
        ""
      );
    });
  }, [projects, initialProjectId]);

  useEffect(() => {
    if (initialDeliverableId !== prevInitialDeliverableIdRef.current) {
      prevInitialDeliverableIdRef.current = initialDeliverableId;
      setSelectedDeliverableId(initialDeliverableId || "");
    }
  }, [initialDeliverableId]);

  useEffect(() => {
    setPendingSavedSpecs({});
    lastHydratedSignatureRef.current = "";
  }, [workspaceId]);

  useEffect(() => {
    setPendingSavedSpecs((prev) => {
      const entries = Object.entries(prev);
      if (entries.length === 0) return prev;
      let changed = false;
      const next: Record<string, ProductionSpec> = {};
      for (const [key, pending] of entries) {
        const live = specs.find(
          (s) =>
            s.projectId === pending.projectId &&
            s.deliverableId === pending.deliverableId &&
            s.id === pending.id &&
            s.version >= pending.version
        );
        if (live) {
          changed = true;
        } else {
          next[key] = pending;
        }
      }
      return changed ? next : prev;
    });
  }, [specs]);

  useEffect(() => {
    return () => {
      if (previewProof?.objectUrl) {
        URL.revokeObjectURL(previewProof.objectUrl);
      }
    };
  }, [previewProof]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const projectDeliverables = useMemo(
    () => deliverables.filter((d) => d.projectId === selectedProjectId),
    [deliverables, selectedProjectId]
  );

  const activeSpec = useMemo(
    () =>
      resolveActiveProductionSpec(
        specs,
        selectedProjectId,
        selectedDeliverableId,
        pendingSavedSpecs
      ),
    [specs, selectedProjectId, selectedDeliverableId, pendingSavedSpecs]
  );

  const applySpecToForm = (spec: ProductionSpec | null) => {
    if (spec) {
      setDimensions(spec.dimensions);
      setBleed(spec.bleed);
      setColorMode(spec.colorMode);
      setSubstrateFinish(spec.substrateFinish);
      setVendorNotes(spec.vendorNotes);
      setLabelCopyStatus(spec.labelCopyStatus);
      setLabelPlaceholdersNote(spec.labelPlaceholdersNote);
      setBleedVerified(spec.bleedVerified);
      setCmykVerified(spec.cmykVerified);
      setFontsOutlined(spec.fontsOutlined);
      setBarcodeQuietZone(spec.barcodeQuietZone);
      setFoodLabelPlaceholdersOnly(spec.foodLabelPlaceholdersOnly);
    } else {
      setDimensions("");
      setBleed("3 mm all sides");
      setColorMode("CMYK");
      setSubstrateFinish("");
      setVendorNotes("");
      setLabelCopyStatus("Placeholder Only");
      setLabelPlaceholdersNote(
        "[Approved Ingredient List] & [Verified Nutrition Panel] placeholders reserved pending QA sign-off."
      );
      setBleedVerified(false);
      setCmykVerified(false);
      setFontsOutlined(false);
      setBarcodeQuietZone(false);
      setFoodLabelPlaceholdersOnly(true);
    }
  };

  // Populate spec form only when selected context or resolved spec identity/version changes
  useEffect(() => {
    const signature = `${selectedProjectId}::${selectedDeliverableId}::${activeSpec?.id ?? "none"}::${activeSpec?.version ?? 0}`;
    if (lastHydratedSignatureRef.current === signature) {
      return;
    }
    lastHydratedSignatureRef.current = signature;
    applySpecToForm(activeSpec);
  }, [selectedProjectId, selectedDeliverableId, activeSpec]);

  useEffect(() => {
    const linkedDeliv = projectDeliverables.find((d) => d.id === selectedDeliverableId);
    if (linkedDeliv) {
      setVerDeliverableTitle(linkedDeliv.title);
    } else if (selectedProject) {
      setVerDeliverableTitle(`${selectedProject.name} Master Proof`);
    }
    const existingCount = versions.filter(
      (v) =>
        v.projectId === selectedProjectId &&
        (!selectedDeliverableId || v.deliverableId === selectedDeliverableId)
    ).length;
    setVerTag(`v1.${existingCount}`);
  }, [selectedProjectId, selectedDeliverableId, projectDeliverables, selectedProject, versions.length]);

  const projectVersions = useMemo(
    () => versions.filter((v) => v.projectId === selectedProjectId),
    [versions, selectedProjectId]
  );

  const deterministicFindings = useMemo(
    () =>
      evaluateDeterministicPreflightQa({
        project: selectedProject,
        spec: activeSpec,
        versions: projectVersions,
      }),
    [selectedProject, activeSpec, projectVersions]
  );

  const reviewsByVersion = useMemo(() => {
    const map = new Map<string, VersionReview[]>();
    for (const r of versionReviews) {
      const list = map.get(r.versionId) ?? [];
      list.push(r);
      map.set(r.versionId, list);
    }
    return map;
  }, [versionReviews]);

  const queueItems = useMemo(() => {
    return versions
      .map((v) => {
        const revs = reviewsByVersion.get(v.id) ?? [];
        const latestDecision: VersionDecisionType | "Pending" =
          revs.length > 0 ? revs[0].decision : "Pending";
        return { version: v, reviews: revs, latestDecision };
      })
      .filter(({ latestDecision }) => {
        if (queueFilter === "All") return true;
        if (queueFilter === "Pending") return latestDecision === "Pending";
        if (queueFilter === "Approved") return latestDecision === "Approve";
        return latestDecision === "Request Changes";
      });
  }, [versions, reviewsByVersion, queueFilter]);

  const handleSaveSpec = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedProject || busy) return;
    setErrorMsg("");
    setFeedbackMsg("");

    const linkedDeliv = projectDeliverables.find((d) => d.id === selectedDeliverableId);
    setBusy(true);
    try {
      const savedSpec = await onSaveSpec(activeSpec?.id ?? null, activeSpec?.version ?? null, {
        projectId: selectedProject.id,
        projectName: selectedProject.name,
        deliverableId: linkedDeliv?.id ?? "",
        deliverableTitle: linkedDeliv?.title ?? "",
        dimensions: dimensions.trim(),
        bleed: bleed.trim(),
        colorMode,
        substrateFinish: substrateFinish.trim(),
        vendorNotes: vendorNotes.trim(),
        labelCopyStatus,
        labelPlaceholdersNote: labelPlaceholdersNote.trim(),
        bleedVerified,
        cmykVerified,
        fontsOutlined,
        barcodeQuietZone,
        foodLabelPlaceholdersOnly,
      });
      const ctxKey = getProductionSpecContextKey(
        savedSpec.projectId,
        savedSpec.deliverableId
      );
      lastHydratedSignatureRef.current = `${savedSpec.projectId}::${savedSpec.deliverableId}::${savedSpec.id}::${savedSpec.version}`;
      setPendingSavedSpecs((prev) => ({ ...prev, [ctxKey]: savedSpec }));
      applySpecToForm(savedSpec);
      setFeedbackMsg(
        `Saved packaging & print production spec for ${
          savedSpec.deliverableTitle
            ? `${savedSpec.projectName} — ${savedSpec.deliverableTitle}`
            : savedSpec.projectName
        }.`
      );
    } catch (err) {
      if (err instanceof StaleEditError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to save production spec.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectProofFile = async (file: File | null) => {
    setProofReadError("");
    if (!file) {
      setPreparedProof(null);
      setOriginalFileSize(null);
      return;
    }
    setOriginalFileSize(file.size);
    try {
      const payload = await readAndValidateProofFile(file);
      setPreparedProof(payload);
    } catch (err) {
      setPreparedProof(null);
      setOriginalFileSize(null);
      setProofReadError(err instanceof Error ? err.message : "Unable to load selected file.");
    }
  };

  const handleSubmitVersion = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedProject || busy) return;
    setErrorMsg("");
    setFeedbackMsg("");

    const linkedDeliv = projectDeliverables.find((d) => d.id === selectedDeliverableId);
    const specSnapshot = activeSpec
      ? `${activeSpec.dimensions || "Dimensions pending"} | Bleed: ${activeSpec.bleed || "none"} | ${activeSpec.colorMode} | Label: ${activeSpec.labelCopyStatus}`
      : "No production spec attached yet";

    setBusy(true);
    try {
      await onSubmitVersion({
        projectId: selectedProject.id,
        projectName: selectedProject.name,
        deliverableId: linkedDeliv?.id ?? "",
        deliverableTitle: verDeliverableTitle.trim() || selectedProject.name,
        specId: activeSpec?.id ?? "",
        versionTag: verTag.trim() || "v1.0",
        externalUrl: verUrl.trim(),
        submissionNote: verNote.trim(),
        specSummarySnapshot: specSnapshot,
        proof: preparedProof,
      });
      setVerUrl("");
      setVerNote("");
      setPreparedProof(null);
      setOriginalFileSize(null);
      setProofPreviewUrl(null);
      setProofReadError("");
      setFeedbackMsg(`Submitted immutable version ${verTag.trim() || "v1.0"} to Approval Queue.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit version.");
    } finally {
      setBusy(false);
    }
  };

  const handleRecordReview = async (
    version: DeliverableVersion,
    decision: VersionDecisionType
  ) => {
    if (!canEdit || busy) return;
    setErrorMsg("");
    setFeedbackMsg("");
    setBusy(true);
    try {
      await onRecordVersionReview(
        version,
        decision,
        reviewNotesByVersion[version.id] ?? ""
      );
      setReviewNotesByVersion((prev) => ({ ...prev, [version.id]: "" }));
      setFeedbackMsg(`Recorded ${decision} for ${version.deliverableTitle} (${version.versionTag}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to record version review.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadProof = async (proofFileId: string) => {
    setErrorMsg("");
    try {
      const record = await fetchProofFile(workspaceId, proofFileId);
      triggerSafeProofDownload(record);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to download private proof.");
    }
  };

  const handlePreviewImageProof = async (proofFileId: string) => {
    setErrorMsg("");
    try {
      const record = await fetchProofFile(workspaceId, proofFileId);
      if (record.mimeType === "application/pdf") {
        triggerSafeProofDownload(record);
        return;
      }
      const blob = base64ToSafeBlob(record.contentBase64, record.mimeType);
      const objectUrl = URL.createObjectURL(blob);
      setPreviewProof((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return { record, objectUrl };
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to preview private proof.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E1D8] pb-6">
        <p className="text-xs font-medium text-slate-500">
          Phase 04 · Packaging & Print Preflight + Approval Queue
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Print Production & Approvals
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
          Manage mechanical dimensions, bleed, CMYK/Pantone color profiles, approved food-label placeholders, immutable deliverable versions, and verified internal sign-offs.
        </p>
      </div>

      {/* Private Storage / Bounded Proof Architecture Transparency Notice */}
      <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs leading-relaxed text-indigo-950">
        <div className="flex items-start gap-2.5">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Private proof previews
            </p>
            <p className="mt-0.5 text-indigo-900">
              Choose a PNG, JPEG, or WEBP image up to <strong>1 MiB</strong>. The browser prepares a preview of up to <strong>{Math.round(MAX_FIRESTORE_PROOF_BYTES / 1024)} KB</strong>. PDFs can be attached up to that same stored size. Use a versioned link for a larger print master.
            </p>
          </div>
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

      {/* Context Selector */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#E5E1D8] bg-white p-4 sm:grid-cols-2">
        <div>
          <label htmlFor="prod-project-select" className="block text-xs font-medium text-slate-700">
            Production Project
          </label>
          <div className="mt-1 flex items-center gap-2">
            <select
              id="prod-project-select"
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value);
                setSelectedDeliverableId("");
              }}
              className="w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
            >
              {projects.length === 0 ? (
                <option value="">No projects available</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.deliverableType} · {p.stage})
                  </option>
                ))
              )}
            </select>
            {selectedProject && (
              <button
                type="button"
                onClick={() => onOpenProject(selectedProject.id)}
                className="shrink-0 rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-xs font-medium text-indigo-700 hover:bg-slate-50"
              >
                Open
              </button>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="prod-deliv-select" className="block text-xs font-medium text-slate-700">
            Linked Deliverable <span className="text-slate-400">(optional)</span>
          </label>
          <select
            id="prod-deliv-select"
            value={selectedDeliverableId}
            onChange={(e) => setSelectedDeliverableId(e.target.value)}
            className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Project-Level Master Spec</option>
            {projectDeliverables.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} ({d.category})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Two-Column Main Production Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Spec & Preflight Form + Deterministic QA + Submit Version */}
        <div className="space-y-6 lg:col-span-6">
          {/* Packaging & Print Spec + Preflight */}
          <form
            onSubmit={handleSaveSpec}
            className="space-y-4 rounded-lg border border-[#E5E1D8] bg-white p-5"
          >
            <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Packaging & Print Spec Sheet
                </h2>
              </div>
              {activeSpec && (
                <span className="font-mono text-xs text-slate-500">v{activeSpec.version}</span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="spec-dim" className="block text-xs font-medium text-slate-700">
                  Trim / Die-Line Dimensions
                </label>
                <input
                  id="spec-dim"
                  type="text"
                  disabled={!canEdit}
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  placeholder="e.g. 165 × 240 × 65 mm Pouch"
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 disabled:opacity-70"
                />
              </div>

              <div>
                <label htmlFor="spec-bleed" className="block text-xs font-medium text-slate-700">
                  Bleed & Safety Margin
                </label>
                <input
                  id="spec-bleed"
                  type="text"
                  disabled={!canEdit}
                  value={bleed}
                  onChange={(e) => setBleed(e.target.value)}
                  placeholder="e.g. 3 mm all sides"
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 disabled:opacity-70"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="spec-color" className="block text-xs font-medium text-slate-700">
                  Color Mode
                </label>
                <select
                  id="spec-color"
                  disabled={!canEdit}
                  value={colorMode}
                  onChange={(e) => setColorMode(e.target.value as ProductionColorMode)}
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-70"
                >
                  {PRODUCTION_COLOR_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="spec-substrate" className="block text-xs font-medium text-slate-700">
                  Substrate / Finish
                </label>
                <input
                  id="spec-substrate"
                  type="text"
                  disabled={!canEdit}
                  value={substrateFinish}
                  onChange={(e) => setSubstrateFinish(e.target.value)}
                  placeholder="e.g. PET/AL/PE Matte Lamination + Foil"
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 disabled:opacity-70"
                />
              </div>
            </div>

            <div>
              <label htmlFor="spec-vendor" className="block text-xs font-medium text-slate-700">
                Print / Vendor Instructions
              </label>
              <textarea
                id="spec-vendor"
                rows={2}
                disabled={!canEdit}
                value={vendorNotes}
                onChange={(e) => setVendorNotes(e.target.value)}
                placeholder="White ink underbase, cylinder engraving ref, die-line layer on separate spot..."
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 disabled:opacity-70"
              />
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="spec-label-status" className="text-xs font-semibold text-amber-950">
                  Food-Label Copy Status (Approved Copy Only)
                </label>
                <select
                  id="spec-label-status"
                  disabled={!canEdit}
                  value={labelCopyStatus}
                  onChange={(e) => setLabelCopyStatus(e.target.value as LabelCopyStatus)}
                  className="rounded border border-amber-300 bg-white px-2 py-1 text-xs text-slate-900"
                >
                  {LABEL_COPY_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                aria-label="Food-label copy placeholders note"
                rows={2}
                disabled={!canEdit}
                value={labelPlaceholdersNote}
                onChange={(e) => setLabelPlaceholdersNote(e.target.value)}
                className="w-full rounded border border-amber-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 disabled:opacity-75"
              />
            </div>

            {/* Preflight Toggles */}
            <div className="space-y-2 border-t border-[#EFECE4] pt-3">
              <p className="text-xs font-semibold text-slate-700">Mechanical Preflight Checks</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-slate-700">
                {[
                  { label: "Bleed & safety margins verified", checked: bleedVerified, set: setBleedVerified },
                  { label: "CMYK / Pantone profile verified", checked: cmykVerified, set: setCmykVerified },
                  { label: "Fonts outlined / embedded", checked: fontsOutlined, set: setFontsOutlined },
                  { label: "Barcode & QR quiet zone clear", checked: barcodeQuietZone, set: setBarcodeQuietZone },
                  {
                    label: "Food-label copy uses approved placeholders",
                    checked: foodLabelPlaceholdersOnly,
                    set: setFoodLabelPlaceholdersOnly,
                  },
                ].map((chk) => (
                  <label key={chk.label} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={chk.checked}
                      onChange={(e) => chk.set(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    />
                    <span>{chk.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {canEdit && (
              <button
                type="submit"
                disabled={busy || !selectedProject}
                className="w-full rounded-md bg-[#0B132B] px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {busy ? "Saving Spec..." : activeSpec ? "Update Production Spec" : "Save Production Spec"}
              </button>
            )}
          </form>

          {/* Deterministic QA Panel */}
          <section className="rounded-lg border border-[#E5E1D8] bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Deterministic Preflight & Label QA
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Rule-based local checks (no AI key required).
            </p>
            <ul className="mt-3 space-y-2">
              {deterministicFindings.map((f) => (
                <li
                  key={f.check}
                  className={`rounded-md border px-3 py-2 text-xs ${
                    f.severity === "warning"
                      ? "border-amber-200 bg-amber-50 text-amber-950"
                      : f.severity === "pass"
                        ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {f.severity === "warning" ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    )}
                    <span>{f.check}</span>
                  </div>
                  <p className="mt-0.5 leading-relaxed">{f.detail}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* Submit Immutable Version */}
          {canEdit && (
            <form
              onSubmit={handleSubmitVersion}
              className="space-y-4 rounded-lg border border-[#E5E1D8] bg-white p-5"
            >
              <div className="flex items-center gap-2 border-b border-[#EFECE4] pb-3">
                <Upload className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Submit Immutable Version for Approval
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="ver-title" className="block text-xs font-medium text-slate-700">
                    Deliverable / Package Name
                  </label>
                  <input
                    id="ver-title"
                    type="text"
                    required
                    value={verDeliverableTitle}
                    onChange={(e) => setVerDeliverableTitle(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="ver-tag" className="block text-xs font-medium text-slate-700">
                    Version Tag
                  </label>
                  <input
                    id="ver-tag"
                    type="text"
                    required
                    value={verTag}
                    onChange={(e) => setVerTag(e.target.value)}
                    placeholder="v1.0"
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ver-url" className="block text-xs font-medium text-slate-700">
                  Versioned HTTPS Link <span className="text-slate-500">(Recommended for print masters)</span>
                </label>
                <input
                  id="ver-url"
                  type="url"
                  value={verUrl}
                  onChange={(e) => setVerUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-label="Drag and drop or paste proof image or file here"
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onDrop={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const file = e.dataTransfer.files?.[0];
                  if (file) await handleSelectProofFile(file);
                }}
                onPaste={async (e) => {
                  const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/") || f.type === "application/pdf");
                  if (file) await handleSelectProofFile(file);
                }}
                className="rounded-md border-2 border-dashed border-[#D6D2C9] bg-[#FAF8F5] p-3 text-center focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <div className="flex items-center justify-between">
                  <label htmlFor="ver-proof-file" className="block text-xs font-medium text-slate-700">
                    Private proof (images up to 1 MiB, PDFs up to 300 KB)
                  </label>
                  {preparedProof && (
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="ver-proof-file"
                        className="cursor-pointer text-xs font-medium text-indigo-700 hover:underline"
                      >
                        Replace
                      </label>
                      <button
                        type="button"
                        onClick={() => handleSelectProofFile(null)}
                        className="text-xs font-medium text-red-600 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {preparedProof ? (
                  <div className="mt-2.5 space-y-2">
                    {proofPreviewUrl && (
                      <div className="flex justify-center bg-slate-950/5 p-2 rounded">
                        <img
                          src={proofPreviewUrl}
                          alt={preparedProof.fileName}
                          className="max-h-32 rounded object-contain shadow-xs"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    )}
                    <div className="text-left font-mono text-[11px] text-emerald-800 space-y-0.5">
                      <p>File: {preparedProof.fileName} ({preparedProof.mimeType})</p>
                      {originalFileSize && (
                        <p className="text-slate-500">
                          Original: {Math.round(originalFileSize / 1024)} KB → Stored: {Math.ceil(preparedProof.sizeBytes / 1024)} KB
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 text-xs text-slate-500">
                    Drop image/PDF here, press Ctrl+V to paste, or browse below.
                  </div>
                )}

                <input
                  id="ver-proof-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => handleSelectProofFile(e.target.files?.[0] ?? null)}
                  className="mt-2 block w-full text-xs text-slate-600 file:mr-3 file:rounded file:border file:border-[#D6D2C9] file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-slate-800"
                />

                {proofReadError && (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-red-700">
                    {proofReadError}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="ver-note" className="block text-xs font-medium text-slate-700">
                  Submission Notes
                </label>
                <textarea
                  id="ver-note"
                  rows={2}
                  value={verNote}
                  onChange={(e) => setVerNote(e.target.value)}
                  placeholder="Summary of artwork updates, bleed adjustments, or color proof notes..."
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={busy || !selectedProject}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? "Submitting..." : "Submit Immutable Version to Queue"}</span>
              </button>
            </form>
          )}
        </div>

        {/* Right: Internal Approval Queue & Immutable Version History */}
        <section className="space-y-4 rounded-lg border border-[#E5E1D8] bg-white p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-3">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Internal Approval Queue
                </h2>
                <p className="text-xs text-slate-500">
                  Verified identity sign-offs preserve full immutable version history.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {(["Pending", "All", "Approved", "Changes Requested"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setQueueFilter(tab)}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    queueFilter === tab
                      ? "bg-[#0B132B] text-white"
                      : "bg-[#FAF8F5] text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {queueItems.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#E2DFD7] bg-[#FAF8F5] p-8 text-center text-xs text-slate-500">
              No submitted versions match the "{queueFilter}" queue filter.
            </div>
          ) : (
            <div className="space-y-4">
              {queueItems.map(({ version, reviews, latestDecision }) => {
                const safeHref = normalizeSafeHttpUrl(version.externalUrl);
                const badgeClass =
                  latestDecision === "Approve"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : latestDecision === "Request Changes"
                      ? "border-amber-200 bg-amber-50 text-amber-900"
                      : "border-indigo-200 bg-indigo-50 text-indigo-800";

                return (
                  <article
                    key={version.id}
                    className="rounded-md border border-[#E5E1D8] bg-[#FAF8F5]/60 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-slate-900">
                            {version.versionTag}
                          </span>
                          <span className={`rounded border px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}>
                            {latestDecision === "Pending" ? "Pending Review" : latestDecision}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenProject(version.projectId)}
                            className="text-indigo-700 hover:underline font-medium"
                          >
                            {version.projectName}
                          </button>
                        </div>
                        <h3 className="mt-1 text-sm font-semibold text-slate-900">
                          {version.deliverableTitle}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Submitted by {version.submittedByName} ({version.submittedByEmail}) ·{" "}
                          <span className="font-mono">{formatTimestamp(version.createdAt)}</span>
                        </p>
                      </div>
                    </div>

                    {version.specSummarySnapshot && (
                      <p className="rounded border border-[#E5E1D8] bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-600">
                        Spec Snapshot: {version.specSummarySnapshot}
                      </p>
                    )}

                    {version.submissionNote && (
                      <p className="text-xs leading-relaxed text-slate-700">{version.submissionNote}</p>
                    )}

                    {/* Version Artifacts (HTTPS Link + Private Bounded Proof) */}
                    <div className="flex flex-wrap items-center gap-2">
                      {safeHref && (
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-slate-50"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Open Versioned Link</span>
                        </a>
                      )}

                      {version.proofFileId && (
                        <>
                          {version.proofMimeType !== "application/pdf" && (
                            <button
                              type="button"
                              onClick={() => handlePreviewImageProof(version.proofFileId)}
                              className="inline-flex items-center gap-1.5 rounded border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Preview Proof ({Math.ceil(version.proofSizeBytes / 1024)} KB)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadProof(version.proofFileId)}
                            className="inline-flex items-center gap-1.5 rounded border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              Download {version.proofFileName} ({Math.ceil(version.proofSizeBytes / 1024)} KB)
                            </span>
                          </button>
                        </>
                      )}
                    </div>

                    {/* Reviewer Controls */}
                    {canEdit && (
                      <div className="space-y-2 border-t border-[#E5E1D8] pt-3">
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Reviewer: <strong>{session.displayName}</strong> ({session.email})
                          </span>
                        </div>
                        <textarea
                          rows={2}
                          aria-label={`Review note for ${version.deliverableTitle} ${version.versionTag}`}
                          value={reviewNotesByVersion[version.id] ?? ""}
                          onChange={(e) =>
                            setReviewNotesByVersion((prev) => ({
                              ...prev,
                              [version.id]: e.target.value,
                            }))
                          }
                          placeholder="Record approval notes or required mechanical/artwork changes..."
                          className="w-full rounded border border-[#D6D2C9] bg-white px-2.5 py-1.5 text-xs text-slate-900"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRecordReview(version, "Approve")}
                            className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            Approve {version.versionTag}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRecordReview(version, "Request Changes")}
                            className="rounded bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60"
                          >
                            Request Changes
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Immutable Review History for this Version */}
                    {reviews.length > 0 && (
                      <div className="border-t border-[#E5E1D8] pt-2.5">
                        <p className="text-[11px] font-semibold text-slate-600">
                          Immutable Review Log ({reviews.length})
                        </p>
                        <ul className="mt-1.5 space-y-1.5">
                          {reviews.map((rev) => (
                            <li
                              key={rev.id}
                              className="rounded border border-[#E5E1D8] bg-white px-2.5 py-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span
                                  className={`font-semibold ${
                                    rev.decision === "Approve"
                                      ? "text-emerald-800"
                                      : "text-amber-800"
                                  }`}
                                >
                                  {rev.decision}
                                </span>
                                <span className="font-mono text-[11px] text-slate-500">
                                  {formatTimestamp(rev.createdAt)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500">
                                {rev.reviewerName} ({rev.reviewerEmail})
                              </p>
                              {rev.note && <p className="mt-1 text-slate-800">{rev.note}</p>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Safe Image Proof Preview Modal */}
      {previewProof && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Private Proof Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
        >
          <div className="w-full max-w-2xl rounded-lg border border-[#E5E1D8] bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#EFECE4] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {previewProof.record.fileName}
                </h2>
                <p className="text-xs text-slate-500">
                  {previewProof.record.mimeType} · {Math.ceil(previewProof.record.sizeBytes / 1024)} KB · Uploaded by{" "}
                  {previewProof.record.uploadedByName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close proof preview"
                onClick={() => {
                  URL.revokeObjectURL(previewProof.objectUrl);
                  setPreviewProof(null);
                }}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 flex max-h-[70vh] items-center justify-center overflow-auto rounded bg-slate-100 p-2">
              <img
                src={previewProof.objectUrl}
                alt={previewProof.record.fileName}
                className="max-h-[65vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
