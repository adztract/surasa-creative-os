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

type ProductionMode = "review" | "submit" | "tools";
interface ProductionApprovalViewProps {
  initialMode?: ProductionMode;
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
  initialMode = "review",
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
  const [mode, setMode] = useState<ProductionMode>(initialMode);
  const [reviewProjectId, setReviewProjectId] = useState(initialMode === "review" ? initialProjectId ?? "" : "");
  const [reviewVersion, setReviewVersion] = useState<DeliverableVersion | null>(null);
  const [pendingPreviewId, setPendingPreviewId] = useState("");
  const [previewLoadError, setPreviewLoadError] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const reviewDialog = useRef<HTMLDialogElement>(null);
  const openInitialReview = useRef(initialMode === "review" && Boolean(initialProjectId));
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || projects.find((p) => p.deliverableType === "Packaging" || p.deliverableType === "Print")?.id || projects[0]?.id || ""
  );
  const [selectedDeliverableId, setSelectedDeliverableId] = useState<string>(
    initialDeliverableId || ""
  );
  const [pendingSavedSpecs, setPendingSavedSpecs] = useState<Record<string, ProductionSpec>>({});
  const [queueFilter, setQueueFilter] = useState<"Pending" | "All" | "Approved" | "Changes Requested">(
    initialMode === "review" && initialProjectId ? "All" : "Pending"
  );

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
    const dialog = reviewDialog.current;
    if (reviewVersion && dialog && !dialog.open) dialog.showModal();
  }, [reviewVersion]);

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    const proofId = reviewVersion?.proofFileId;
    setPreviewProof(null);
    setPreviewLoadError("");
    setPreviewLoading(Boolean(proofId));
    if (proofId) {
      void fetchProofFile(workspaceId, proofId).then((record) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(base64ToSafeBlob(record.contentBase64, record.mimeType));
        setPreviewProof({ record, objectUrl });
      }).catch(() => {
        if (active) setPreviewLoadError("The attached proof could not be loaded. Close and open the review again.");
      }).finally(() => {
        if (active) setPreviewLoading(false);
      });
    }
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [workspaceId, reviewVersion?.proofFileId]);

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
      .filter((v) => !reviewProjectId || v.projectId === reviewProjectId)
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
  }, [versions, reviewsByVersion, queueFilter, reviewProjectId]);

  useEffect(() => {
    if (!pendingPreviewId) return;
    const submitted = versions.find((version) => version.id === pendingPreviewId);
    if (submitted) {
      openInitialReview.current = false;
      setReviewVersion(submitted);
      setPendingPreviewId("");
    }
  }, [versions, pendingPreviewId]);

  useEffect(() => {
    if (mode !== "review" || !openInitialReview.current || !initialProjectId || !queueItems.length) return;
    openInitialReview.current = false;
    setReviewVersion((queueItems.find((item) => item.latestDecision === "Pending") ?? queueItems[0]).version);
  }, [initialProjectId, mode, queueItems]);

  const openReview = (version: DeliverableVersion) => {
    setErrorMsg("");
    setFeedbackMsg("");
    setReviewVersion(version);
  };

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
      const submittedId = await onSubmitVersion({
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
      setFeedbackMsg(`Version ${verTag.trim() || "v1.0"} sent for review.`);
      setReviewProjectId(selectedProject.id);
      setQueueFilter("Pending");
      setMode("review");
      setPendingPreviewId(submittedId);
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
      const note = reviewNotesByVersion[version.id]?.trim() ?? "";
      if (decision === "Request Changes" && !note) {
        setErrorMsg("Add a note explaining what needs to change.");
        return;
      }
      await onRecordVersionReview(version, decision, note);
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


  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E1D8] pb-6">
        <p className="text-xs font-medium text-slate-500">
          Artwork review and production
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          {mode === "review" ? "Review artwork" : mode === "submit" ? "Submit work" : "Print setup"}
        </h1>
        <div role="group" aria-label="Artwork workflow" className="mt-4 flex flex-wrap gap-2">
          {([
            { id: "review", label: "Review artwork" },
            { id: "submit", label: "Submit work" },
            { id: "tools", label: "Print setup" },
          ] as const).filter((item) => item.id !== "submit" || canEdit).map((item) => (
            <button key={item.id} type="button" aria-pressed={mode === item.id}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${mode === item.id ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white"}`}
              onClick={() => { setMode(item.id); setErrorMsg(""); setFeedbackMsg(""); }}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {mode === "submit" && <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs leading-relaxed text-indigo-950">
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

      }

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

      {mode !== "review" && <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#E5E1D8] bg-white p-4 sm:grid-cols-2">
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

      }
      <div>
        {mode !== "review" && <div className="max-w-3xl space-y-6">
          {mode === "tools" && <>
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

          </>}
          {mode === "submit" && canEdit && (
            <form
              onSubmit={handleSubmitVersion}
              className="space-y-4 rounded-lg border border-[#E5E1D8] bg-white p-5"
            >
              <div className="flex items-center gap-2 border-b border-[#EFECE4] pb-3">
                <Upload className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Send artwork for review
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
                  What changed in this version?s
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
                <span>{busy ? "Submitting..." : "Send for review"}</span>
              </button>
            </form>
          )}
        </div>

        }
        {mode === "review" && <section className="max-w-4xl space-y-4 rounded-lg border border-[#E5E1D8] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-3">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Submitted artwork
                </h2>
                <p className="text-xs text-slate-500">
                  Open a version to view the proof and respond.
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

          <label className="block max-w-sm text-sm font-medium">
            Project
            <select value={reviewProjectId} onChange={(event) => setReviewProjectId(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
              <option value="">All projects</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
          </label>
          {queueItems.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#E2DFD7] bg-[#FAF8F5] p-8 text-center text-xs text-slate-500">
              No artwork to show in this view.
            </div>
          ) : (
            <div className="space-y-4">
              {queueItems.map(({ version, reviews, latestDecision }) => {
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

                    <button type="button" onClick={() => openReview(version)}
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                      <Eye className="h-4 w-4" aria-hidden="true" /> Open preview
                    </button>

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
        </section>}
      </div>

      <dialog ref={reviewDialog} aria-labelledby="proof-review-title"
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(72rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-xl bg-white p-0 shadow-2xl backdrop:bg-black/65"
        onClose={() => { setReviewVersion(null); setPreviewProof(null); }}>
        {reviewVersion && (
          <>
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
              <div>
                <h2 id="proof-review-title" className="text-lg font-bold">{reviewVersion.deliverableTitle}</h2>
                <p className="text-sm text-slate-600">{reviewVersion.projectName} · {reviewVersion.versionTag}</p>
              </div>
              <button type="button" aria-label="Close preview" onClick={() => reviewDialog.current?.close()}
                className="rounded-lg border border-slate-200 p-2 hover:bg-slate-50"><X className="h-5 w-5" aria-hidden="true"/></button>
            </div>
            <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)] sm:p-6">
              <div className="flex min-h-52 items-center justify-center rounded-xl bg-slate-100 p-3">
                {previewLoading ? <p role="status" className="text-sm text-slate-600">Loading proof…</p>
                  : previewLoadError ? <p role="alert" className="text-sm text-red-700">{previewLoadError}</p>
                  : previewProof && previewProof.record.mimeType !== "application/pdf"
                    ? <img src={previewProof.objectUrl} alt={previewProof.record.fileName} className="max-h-[65dvh] w-full object-contain" />
                    : <p className="text-center text-sm text-slate-600">{previewProof ? "Open the PDF proof to review it." : "Open the version link to view this proof."}</p>}
              </div>
              <div className="min-w-0 space-y-4">
                {previewProof?.record.mimeType === "application/pdf" && (
                  <a href={previewProof.objectUrl} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open PDF proof
                  </a>
                )}
                {normalizeSafeHttpUrl(reviewVersion.externalUrl) && (
                  <a href={normalizeSafeHttpUrl(reviewVersion.externalUrl) || undefined} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open version link
                  </a>
                )}
                {previewProof && (
                  <button type="button" onClick={() => void handleDownloadProof(reviewVersion.proofFileId)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <Download className="h-4 w-4" aria-hidden="true" /> Download proof
                  </button>
                )}
                <div className="rounded-lg border border-slate-200 p-3">
                  <h3 className="text-sm font-semibold">Version notes</h3>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600">{reviewVersion.submissionNote || "No notes for this version."}</p>
                </div>
                {errorMsg && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{errorMsg}</p>}
                {feedbackMsg && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-900">{feedbackMsg}</p>}
                {canEdit ? (
                  <>
                    <label className="block text-sm font-semibold" htmlFor="proof-review-note">Review note</label>
                    <textarea id="proof-review-note" rows={4} maxLength={4000}
                      value={reviewNotesByVersion[reviewVersion.id] ?? ""}
                      onChange={(event) => setReviewNotesByVersion((previous) => ({ ...previous, [reviewVersion.id]: event.target.value }))}
                      placeholder="Add feedback or explain what needs to change."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm" />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy || previewLoading} onClick={() => void handleRecordReview(reviewVersion, "Approve")}
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
                      <button type="button" disabled={busy || previewLoading} onClick={() => void handleRecordReview(reviewVersion, "Request Changes")}
                        className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Request changes</button>
                    </div>
                  </>
                ) : <p className="text-sm text-slate-600">An editor or owner can record a decision.</p>}
                {(reviewsByVersion.get(reviewVersion.id)?.length ?? 0) > 0 && (
                  <details className="rounded-lg border border-slate-200 p-3">
                    <summary className="cursor-pointer text-sm font-semibold">Review history</summary>
                    <ul className="mt-2 divide-y divide-slate-200 text-sm">
                      {(reviewsByVersion.get(reviewVersion.id) ?? []).map((review) => (
                        <li key={review.id} className="break-words py-2">
                          <strong>{review.decision}</strong> · {review.reviewerName}
                          {review.note && <p className="whitespace-pre-wrap text-slate-600">{review.note}</p>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {versions.some((version) => version.id !== reviewVersion.id && version.projectId === reviewVersion.projectId && version.deliverableId === reviewVersion.deliverableId && (version.deliverableId || version.deliverableTitle === reviewVersion.deliverableTitle)) && (
                  <details className="rounded-lg border border-slate-200 p-3">
                    <summary className="cursor-pointer text-sm font-semibold">Other versions</summary>
                    <ul className="mt-2 space-y-1 text-sm">
                      {versions.filter((version) => version.id !== reviewVersion.id && version.projectId === reviewVersion.projectId && version.deliverableId === reviewVersion.deliverableId && (version.deliverableId || version.deliverableTitle === reviewVersion.deliverableTitle)).map((version) => (
                        <li key={version.id}><button type="button" className="py-1 font-medium underline" onClick={() => openReview(version)}>
                          Open {version.versionTag} · {formatTimestamp(version.createdAt)}
                        </button></li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
