import { useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import { StaleEditError } from "../firebase";
import {
  buildDraftProjectFromInboxRequest,
  type InboxRequestInput,
} from "../services/operationsDb";
import type { ProjectMetadataInput } from "../services/workspaceDb";
import {
  DELIVERABLE_TYPES,
  INBOX_TRIAGE_STATUSES,
  PRIORITIES,
  PROJECT_STAGES,
  type DeliverableType,
  type InboxRequest,
  type InboxTriageStatus,
  type Priority,
  type ProjectStage,
} from "../types";
import { getColomboTodayDateStr } from "../utils/colomboTime";
import { PriorityLabel, formatTimestamp } from "./StageText";

interface InboxViewProps {
  requests: InboxRequest[];
  requester?: { uid: string; displayName: string };
  canEdit: boolean;
  loading: boolean;
  onCreateRequest: (input: InboxRequestInput) => Promise<void>;
  onUpdateRequest: (
    requestId: string,
    expectedVersion: number,
    input: InboxRequestInput
  ) => Promise<void>;
  onConvertRequestToProject: (
    requestId: string,
    expectedVersion: number,
    draftValues: ProjectMetadataInput,
    checklistLabels: string[]
  ) => Promise<{ projectId: string; alreadyConverted: boolean }>;
  onOpenProject: (projectId: string) => void;
}

const TRIAGE_STATUS_COLORS: Record<InboxTriageStatus, string> = {
  New: "text-indigo-800 font-medium",
  Triaged: "text-emerald-800 font-medium",
  "Needs Info": "text-amber-800 font-medium",
  Converted: "text-slate-700 font-medium",
  Declined: "text-red-700 font-medium",
};

export function InboxView({
  requests,
  requester,
  canEdit,
  loading,
  onCreateRequest,
  onUpdateRequest,
  onConvertRequestToProject,
  onOpenProject,
}: InboxViewProps) {
  const [myRequestsOnly, setMyRequestsOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<InboxTriageStatus | "All">("All");
  const [priorityFilter, setPriorityFilter] = useState<Priority | "All">("All");

  // Create / Edit Request Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<InboxRequest | null>(null);
  const [title, setTitle] = useState("");
  const [requesterName, setRequesterName] = useState("");
  const [campaignBrand, setCampaignBrand] = useState("");
  const [deliverableType, setDeliverableType] = useState<DeliverableType>("Packaging");
  const [requestedDueDate, setRequestedDueDate] = useState(getColomboTodayDateStr());
  const [priority, setPriority] = useState<Priority>("Medium");
  const [triageStatus, setTriageStatus] = useState<InboxTriageStatus>("New");
  const [triageNote, setTriageNote] = useState("");
  const [summary, setSummary] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState("");

  // Reversible Draft Preview Modal state
  const [previewReq, setPreviewReq] = useState<InboxRequest | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftBrand, setDraftBrand] = useState("");
  const [draftType, setDraftType] = useState<DeliverableType>("Packaging");
  const [draftDueDate, setDraftDueDate] = useState("");
  const [draftPriority, setDraftPriority] = useState<Priority>("Medium");
  const [draftStage, setDraftStage] = useState<ProjectStage>("Brief");
  const [draftBrief, setDraftBrief] = useState("");
  const [draftChecklistText, setDraftChecklistText] = useState("");
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertError, setConvertError] = useState("");

  const [staleError, setStaleError] = useState("");
  const [opError, setOpError] = useState("");
  const [notice, setNotice] = useState<{ message: string; projectId?: string } | null>(null);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      if (myRequestsOnly && req.createdByUid !== requester?.uid) return false;
      if (statusFilter !== "All" && req.triageStatus !== statusFilter) return false;
      if (priorityFilter !== "All" && req.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${req.title} ${req.campaignBrand} ${req.requesterName} ${req.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, statusFilter, priorityFilter, searchQuery, myRequestsOnly, requester?.uid]);

  const openCreateModal = () => {
    setEditingRequest(null);
    setTitle("");
    setRequesterName(requester?.displayName.trim().slice(0, 120) || "Workspace member");
    setCampaignBrand("Surasa");
    setDeliverableType("Packaging");
    setRequestedDueDate("");
    setPriority("Medium");
    setTriageStatus("New");
    setTriageNote("");
    setSummary("");
    setFormError("");
    setFormOpen(true);
  };

  const openEditModal = (req: InboxRequest) => {
    setEditingRequest(req);
    setTitle(req.title);
    setRequesterName(req.requesterName);
    setCampaignBrand(req.campaignBrand);
    setDeliverableType(req.deliverableType);
    setRequestedDueDate(req.requestedDueDate);
    setPriority(req.priority);
    setTriageStatus(req.triageStatus);
    setTriageNote(req.triageNote);
    setSummary(req.summary);
    setFormError("");
    setFormOpen(true);
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || formBusy) return;
    setFormError("");
    setStaleError("");
    setFormBusy(true);
    try {
      const payload: InboxRequestInput = {
        title: title.trim(),
        requesterName: requesterName.trim(),
        campaignBrand: campaignBrand.trim(),
        deliverableType,
        summary: summary.trim(),
        requestedDueDate,
        priority,
        triageStatus,
        triageNote: triageNote.trim(),
      };
      if (editingRequest) {
        await onUpdateRequest(editingRequest.id, editingRequest.version, payload);
      } else {
        await onCreateRequest(payload);
        setSearchQuery("");
        setStatusFilter("All");
        setPriorityFilter("All");
        setMyRequestsOnly(Boolean(requester));
        setNotice({ message: "Request sent. You can track it here." });
      }
      setFormOpen(false);
    } catch (err) {
      if (err instanceof StaleEditError) {
        setStaleError(err.message);
      }
      setFormError(err instanceof Error ? err.message : "Could not save work request.");
    } finally {
      setFormBusy(false);
    }
  };

  const handleQuickTriage = async (req: InboxRequest, nextStatus: InboxTriageStatus) => {
    if (!canEdit || req.triageStatus === "Converted" || nextStatus === "Converted") return;
    setStaleError("");
    setOpError("");
    try {
      await onUpdateRequest(req.id, req.version, {
        title: req.title,
        requesterName: req.requesterName,
        campaignBrand: req.campaignBrand,
        deliverableType: req.deliverableType,
        summary: req.summary,
        requestedDueDate: req.requestedDueDate,
        priority: req.priority,
        triageStatus: nextStatus,
        triageNote: req.triageNote,
      });
    } catch (err) {
      if (err instanceof StaleEditError) {
        setStaleError(err.message);
        return;
      }
      setOpError(err instanceof Error ? err.message : "Unable to update triage status.");
    }
  };

  const openConvertPreview = (req: InboxRequest) => {
    if (!canEdit || req.triageStatus === "Converted") return;
    const draft = buildDraftProjectFromInboxRequest(req);
    setPreviewReq(req);
    setDraftName(draft.values.name);
    setDraftBrand(draft.values.campaignBrand);
    setDraftType(draft.values.deliverableType);
    setDraftDueDate(draft.values.dueDate);
    setDraftPriority(draft.values.priority);
    setDraftStage(draft.values.stage);
    setDraftBrief(draft.values.brief);
    setDraftChecklistText(draft.checklistLabels.join("\n"));
    setConvertError("");
  };

  const handleConfirmConversion = async (e: FormEvent) => {
    e.preventDefault();
    if (!previewReq || !canEdit || convertBusy) return;
    setConvertError("");
    setStaleError("");
    setConvertBusy(true);
    try {
      const checklistLabels = draftChecklistText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const res = await onConvertRequestToProject(
        previewReq.id,
        previewReq.version,
        {
          name: draftName.trim(),
          campaignBrand: draftBrand.trim(),
          deliverableType: draftType,
          dueDate: draftDueDate,
          priority: draftPriority,
          stage: draftStage,
          brief: draftBrief.trim(),
        },
        checklistLabels
      );
      setPreviewReq(null);
      setNotice({
        message: res.alreadyConverted
          ? `Request "${previewReq.title}" was already converted idempotently.`
          : `Converted "${previewReq.title}" into a shared project.`,
        projectId: res.projectId,
      });
    } catch (err) {
      if (err instanceof StaleEditError) {
        setStaleError(err.message);
      }
      setConvertError(err instanceof Error ? err.message : "Could not convert request.");
    } finally {
      setConvertBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[#E5E1D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Send a request and track its progress
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Work Inbox
          </h1>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Request work</span>
          </button>
        )}
      </div>

      {requester && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Request view">
          <button type="button" aria-pressed={!myRequestsOnly}
            className={`rounded-lg px-3 py-2 text-sm font-medium ${!myRequestsOnly ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white"}`}
            onClick={() => setMyRequestsOnly(false)}>All requests</button>
          <button type="button" aria-pressed={myRequestsOnly}
            className={`rounded-lg px-3 py-2 text-sm font-medium ${myRequestsOnly ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white"}`}
            onClick={() => setMyRequestsOnly(true)}>My requests</button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{notice.message}</span>
          </div>
          <div className="flex items-center gap-2">
            {notice.projectId && (
              <button
                type="button"
                onClick={() => onOpenProject(notice.projectId!)}
                className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <span>Open Project</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs underline text-emerald-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {staleError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>{staleError}</span>
          </div>
          <button
            type="button"
            onClick={() => setStaleError("")}
            className="rounded border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium text-amber-900"
          >
            Dismiss
          </button>
        </div>
      )}

      {opError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {opError}
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#E5E1D8] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <label htmlFor="inbox-search" className="sr-only">
            Search work requests
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="inbox-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search request title, brand, or requester..."
            className="w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-600 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="inbox-status-filter" className="sr-only">
            Filter by triage status
          </label>
          <select
            id="inbox-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as InboxTriageStatus | "All")
            }
            className="w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="All">All Triage States</option>
            {INBOX_TRIAGE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="inbox-priority-filter" className="sr-only">
            Filter by priority
          </label>
          <select
            id="inbox-priority-filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as Priority | "All")}
            className="w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="All">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Request List */}
      {loading && requests.length === 0 ? (
        <div role="status" className="rounded-lg border border-[#E5E1D8] bg-white py-12 text-center text-sm text-slate-600">
          Loading work inbox...
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="rounded-lg border border-[#E5E1D8] bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-800">No work requests found</p>
          <p className="mt-1 text-xs text-slate-500">
            {requests.length === 0
              ? "Log internal creative requests here to triage scope before converting them into full production projects."
              : "Adjust your search or status filters."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EFECE4] rounded-lg border border-[#E5E1D8] bg-white">
          {filteredRequests.map((req) => {
            const isConverted = req.triageStatus === "Converted" && Boolean(req.convertedProjectId);
            return (
              <div
                key={req.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="text-sm font-semibold text-slate-900">
                      {req.title}
                    </span>
                    <span className={`text-xs ${TRIAGE_STATUS_COLORS[req.triageStatus]}`}>
                      {req.triageStatus}
                    </span>
                    <PriorityLabel priority={req.priority} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                    <span>{req.campaignBrand}</span>
                    <span className="text-slate-300">·</span>
                    <span>{req.deliverableType}</span>
                    <span className="text-slate-300">·</span>
                    <span>Requester: {req.requesterName}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono tabular-nums">
                      Target {req.requestedDueDate}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-400">
                      Updated {formatTimestamp(req.updatedAt)}
                    </span>
                  </div>

                  {req.summary && (
                    <p className="text-xs leading-relaxed text-slate-700 line-clamp-2">
                      {req.summary}
                    </p>
                  )}

                  {req.triageNote && (
                    <p className="rounded border border-[#EFECE4] bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-slate-600">
                      Triage note: {req.triageNote}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isConverted ? (
                    <button
                      type="button"
                      onClick={() => onOpenProject(req.convertedProjectId)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
                    >
                      <span>Open Converted Project</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    canEdit && (
                      <>
                        <label htmlFor={`triage-${req.id}`} className="sr-only">
                          Triage status for {req.title}
                        </label>
                        <select
                          id={`triage-${req.id}`}
                          value={req.triageStatus}
                          onChange={(e) =>
                            handleQuickTriage(req, e.target.value as InboxTriageStatus)
                          }
                          className="rounded border border-[#D6D2C9] bg-white px-2 py-1.5 text-xs text-slate-800"
                        >
                          {INBOX_TRIAGE_STATUSES.filter((s) => s !== "Converted").map(
                            (s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            )
                          )}
                        </select>

                        <button
                          type="button"
                          onClick={() => openEditModal(req)}
                          aria-label={`Edit request ${req.title}`}
                          className="rounded border border-[#D6D2C9] bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-indigo-700"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        {req.triageStatus !== "Declined" && (
                          <button
                            type="button"
                            onClick={() => openConvertPreview(req)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap"
                          >
                            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Preview & Convert</span>
                          </button>
                        )}
                      </>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Inbox Request Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inbox-form-title"
        >
          <div className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-lg border border-[#E5E1D8] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#EFECE4] px-5 py-4">
              <h2 id="inbox-form-title" className="text-base font-semibold text-slate-900">
                {editingRequest ? "Edit request" : "Request work"}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close request modal"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-3.5 px-5 py-4">
              {formError && (
                <div role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="req-title" className="block text-xs font-medium text-slate-700">
                  What do you need? <span className="text-red-600">*</span>
                </label>
                <input
                  id="req-title"
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  placeholder="e.g. Ice Coffee label"
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="req-summary" className="block text-xs font-medium text-slate-700">
                  What should the designer know?
                </label>
                <textarea
                  id="req-summary"
                  rows={4}
                  maxLength={20000}
                  placeholder="Describe the work and add any reference links."
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                />
              </div>

                <div>
                  <label htmlFor="req-due" className="block text-xs font-medium text-slate-700">
                    When do you need it?
                  </label>
                  <input
                    id="req-due"
                    type="date"
                    required
                    value={requestedDueDate}
                    onChange={(e) => setRequestedDueDate(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-2.5 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              <details open={editingRequest ? true : undefined} className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-sm font-semibold">More details</summary>
                <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="req-brand" className="block text-xs font-medium text-slate-700">
                    Campaign / Brand <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="req-brand"
                    type="text"
                    required
                    maxLength={160}
                    value={campaignBrand}
                    onChange={(e) => setCampaignBrand(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                {editingRequest && (
                <div>
                  <label htmlFor="req-requester" className="block text-xs font-medium text-slate-700">
                    Requester Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="req-requester"
                    type="text"
                    required
                    maxLength={120}
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="req-type" className="block text-xs font-medium text-slate-700">
                    Deliverable
                  </label>
                  <select
                    id="req-type"
                    value={deliverableType}
                    onChange={(e) => setDeliverableType(e.target.value as DeliverableType)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-2.5 py-2 text-sm text-slate-900"
                  >
                    {DELIVERABLE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="req-priority" className="block text-xs font-medium text-slate-700">
                    Priority
                  </label>
                  <select
                    id="req-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as Priority)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-2.5 py-2 text-sm text-slate-900"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

              </div>

                </div>
              </details>
              {editingRequest && (
                <div>
                  <label htmlFor="req-triage" className="block text-xs font-medium text-slate-700">
                    Triage Status
                  </label>
                  <select
                    id="req-triage"
                    value={triageStatus}
                    onChange={(e) => setTriageStatus(e.target.value as InboxTriageStatus)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {INBOX_TRIAGE_STATUSES.filter((s) => s !== "Converted").map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editingRequest && (
              <div>
                <label htmlFor="req-note" className="block text-xs font-medium text-slate-700">
                  Triage Note
                </label>
                <input
                  id="req-note"
                  type="text"
                  maxLength={2000}
                  value={triageNote}
                  onChange={(e) => setTriageNote(e.target.value)}
                  placeholder="Missing specs, print vendor note, or approval path..."
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                />
              </div>

              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-[#EFECE4] pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {formBusy ? "Saving..." : editingRequest ? "Save request" : "Send request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reversible Draft Preview Modal Before Conversion */}
      {previewReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="convert-preview-title"
        >
          <div className="w-full max-w-2xl rounded-lg border border-[#E5E1D8] bg-white shadow-xl my-auto">
            <div className="flex items-center justify-between border-b border-[#EFECE4] px-5 py-4">
              <div>
                <h2 id="convert-preview-title" className="text-base font-semibold text-slate-900">
                  Draft Project Preview (Reversible)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Review and adjust fields before converting request &ldquo;{previewReq.title}&rdquo;. Canceling leaves the inbox request untouched.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReq(null)}
                aria-label="Cancel conversion preview"
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleConfirmConversion} className="space-y-4 px-5 py-4">
              {convertError && (
                <div role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {convertError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="draft-proj-name" className="block text-xs font-medium text-slate-700">
                    Project Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="draft-proj-name"
                    type="text"
                    required
                    maxLength={160}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="draft-proj-brand" className="block text-xs font-medium text-slate-700">
                    Campaign / Brand <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="draft-proj-brand"
                    type="text"
                    required
                    maxLength={160}
                    value={draftBrand}
                    onChange={(e) => setDraftBrand(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="draft-proj-type" className="block text-xs font-medium text-slate-700">
                    Type
                  </label>
                  <select
                    id="draft-proj-type"
                    value={draftType}
                    onChange={(e) => setDraftType(e.target.value as DeliverableType)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-2.5 py-2 text-xs text-slate-900"
                  >
                    {DELIVERABLE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="draft-proj-priority" className="block text-xs font-medium text-slate-700">
                    Priority
                  </label>
                  <select
                    id="draft-proj-priority"
                    value={draftPriority}
                    onChange={(e) => setDraftPriority(e.target.value as Priority)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-2.5 py-2 text-xs text-slate-900"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="draft-proj-stage" className="block text-xs font-medium text-slate-700">
                    Initial Stage
                  </label>
                  <select
                    id="draft-proj-stage"
                    value={draftStage}
                    onChange={(e) => setDraftStage(e.target.value as ProjectStage)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-2.5 py-2 text-xs text-slate-900"
                  >
                    {PROJECT_STAGES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="draft-proj-due" className="block text-xs font-medium text-slate-700">
                    Due Date
                  </label>
                  <input
                    id="draft-proj-due"
                    type="date"
                    required
                    value={draftDueDate}
                    onChange={(e) => setDraftDueDate(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-2.5 py-2 font-mono text-xs text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="draft-proj-brief" className="block text-xs font-medium text-slate-700">
                  Initial Creative Brief
                </label>
                <textarea
                  id="draft-proj-brief"
                  rows={4}
                  value={draftBrief}
                  onChange={(e) => setDraftBrief(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="draft-proj-checklist" className="block text-xs font-medium text-slate-700">
                  Initial Checklist Steps (one per line)
                </label>
                <textarea
                  id="draft-proj-checklist"
                  rows={3}
                  value={draftChecklistText}
                  onChange={(e) => setDraftChecklistText(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE4] pt-4">
                <span className="font-mono text-[11px] text-slate-500">
                  Deterministic ID: from-req-{previewReq.id}
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPreviewReq(null)}
                    className="rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Back / Cancel Preview
                  </button>
                  <button
                    type="submit"
                    disabled={convertBusy}
                    className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {convertBusy ? "Converting..." : "Confirm & Create Project"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
