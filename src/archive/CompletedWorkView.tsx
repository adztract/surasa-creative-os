import { useEffect, useRef, useState, type FormEvent } from "react";
import { Archive, FilePlus2, Mail, Sparkles, X } from "lucide-react";
import type { TaskFormInput } from "../services/operationsDb";
import type { ActorIdentity } from "../services/workspaceDb";
import { DELIVERABLE_TYPES, type DeliverableType, type Project, type RosterEntry, type WorkspaceId, type WorkspaceTask } from "../types";
import { formatColomboDateShort, getColomboTodayDateStr } from "../utils/colomboTime";
import { decodeAttachment, pdfDescription, pdfPreviews, prepareArtwork, type ArtworkPreview } from "./artworkFiles";
import { saveFinalWork, subscribeToArchiveCatalog, type CatalogProject } from "./db";
import { COMPLETION_SOURCES, MAX_FINAL_IMAGES, type CompletionSource } from "./model";
import {
  MailError, authorizeInbox, mailRequest, prepareGoogleSignIn, watchGmailReceipts,
  type MailArtwork, type MailConnection,
} from "./gmailConnection";
import "../social/social.css";

interface Props {
  workspaceId: WorkspaceId;
  actor: ActorIdentity;
  canEdit: boolean;
  roster: RosterEntry[];
  tasks: WorkspaceTask[];
  getAuthToken: () => Promise<string | null>;
  onOpenProject: (project: Project) => void;
  onOpenTask: (id: string) => void;
  onCreateTask: (input: TaskFormInput, id: string) => Promise<void>;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function CompletedWorkView({ workspaceId, actor, canEdit, roster, tasks, getAuthToken, onOpenProject, onOpenTask, onCreateTask }: Props) {
  const today = getColomboTodayDateStr();
  const [catalog, setCatalog] = useState<CatalogProject[] | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [images, setImages] = useState<ArtworkPreview[]>([]);
  const zoom = useRef<HTMLDialogElement>(null);
  const [enlarged, setEnlarged] = useState<ArtworkPreview | null>(null);
  const [source, setSource] = useState<CompletionSource>("WhatsApp");
  const [notes, setNotes] = useState("");
  const [summary, setSummary] = useState("");
  const [resources, setResources] = useState("");
  const [completedOn, setCompletedOn] = useState(today);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState<DeliverableType>("Print");
  const [target, setTarget] = useState("");
  const [match, setMatch] = useState("");
  const [operationId, setOperationId] = useState<string>(() => crypto.randomUUID());
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [request, setRequest] = useState<{ project: Project; details: string; recipient: string; dueDate: string } | null>(null);

  const ownerInbox = canEdit && workspaceId === "surasa-primary" && roster.some((person) =>
    person.email === actor.email && person.role === "owner" && person.status === "active");
  const [connection, setConnection] = useState<MailConnection | null>(null);
  const [mailStatus, setMailStatus] = useState("Loading artwork inbox…");
  const [retry, setRetry] = useState(0);
  const [checking, setChecking] = useState(false);
  const [connected, setConnected] = useState(false);
  const [receipts, setReceipts] = useState<string[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const session = useRef("");
  const mailLock = useRef(false);
  const authRef = useRef(getAuthToken);
  useEffect(() => { authRef.current = getAuthToken; }, [getAuthToken]);
  const imported = operationId.startsWith("gmail-");
  const emptyDraft = !imported && !images.length && !notes && !summary && !resources && !target && !name && !brand
    && (source === "WhatsApp" || source === "Email") && category === "Print" && completedOn === today;
  useEffect(() => {
    if (!ownerInbox) return;
    let current = true;
    setConnection(null);
    setReceipts(null);
    setConnected(false);
    setMailStatus("Loading artwork inbox…");
    const stop = watchGmailReceipts(setReceipts, () => {
      setReceipts(null);
      setMailStatus("Could not check earlier imports. Retry this connection.");
    });
    void (async () => {
      const setup = await mailRequest<MailConnection>(authRef.current, { action: "connection" });
      if (!current) return;
      if (!setup.serverConnected) {
        if (!setup.clientId) throw new Error("The Gmail OAuth client is not configured.");
        await prepareGoogleSignIn();
      }
      if (!current) return;
      setConnection(setup);
      setConnected(setup.serverConnected);
      setMailStatus(setup.serverConnected ? "Ready to check for artwork." : "Use the dedicated inbox for read-only access.");
    })().catch((failure) => { if (current) setMailStatus(errorMessage(failure, "Could not load the artwork inbox.")); });
    return () => { current = false; stop(); session.current = ""; };
  }, [ownerInbox, actor.uid, retry]);

  useEffect(() => subscribeToArchiveCatalog(workspaceId, setCatalog, (failure) => {
    setCatalogError(errorMessage(failure, "Could not load this workspace."));
  }), [workspaceId]);

  const finished = (catalog ?? []).filter(({ completion }) => completion?.completedOn.startsWith(month))
    .sort((left, right) => (right.completion?.completedOn ?? "").localeCompare(left.completion?.completedOn ?? ""));
  const existing = catalog?.find(({ project }) => project.id === target)?.project ?? null;
  const taskFor = (project: Project) => tasks.find((task) => task.id === project.id);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure, "Could not finish this action."));
    } finally {
      setBusy("");
    }
  }

  function addImages(files: File[]) {
    void run("Preparing artwork previews…", async () => {
      const prepared = await prepareArtwork(files, MAX_FINAL_IMAGES - images.length);
      setImages((current) => [...current, ...prepared]);
      setMatch("");
    });
  }

  function choosePage(index: number, page: number) {
    const pdf = images[index].pdf;
    if (!pdf || page === pdf.page || busy) return;
    void run("Preparing PDF page…", async () => {
      if (images.some(item => item.pdf?.original === pdf.original && item.pdf.page === page)) {
        throw new Error("That page is already selected.");
      }
      const [replacement] = await pdfPreviews(pdf.original, 1, page);
      setImages(current => current.map((item, i) => i === index ? replacement : item));
      setMatch("");
      setNotice("Page changed. Select Analyze with Gemini to refresh the project details.");
    });
  }

  function importGmail(automatic = false) {
    if (!ownerInbox || !connection || !receipts || !emptyDraft || busy || mailLock.current) return;
    mailLock.current = true;
    void run(connected ? "Checking inbox…" : "Connecting Gmail…", async () => {
      let result: MailArtwork;
      try {
        if (!connection.serverConnected && !session.current) {
          if (automatic) return;
          session.current = await authorizeInbox(connection);
        }
        setBusy("Checking inbox…");
        result = await mailRequest<MailArtwork>(getAuthToken, {
          accessToken: session.current, skipIds: [...new Set([...skipped, ...receipts])],
        });
        setConnected(true);
        setChecking(true);
        setMailStatus("Artwork received. Automatic checks pause during review.");
      } catch (failure) {
        if (failure instanceof MailError && failure.status === 404) {
          setConnected(true);
          setChecking(true);
          setMailStatus("No new artwork. Checking every minute while this page is open and the form is empty.");
          return;
        }
        setChecking(false);
        if (failure instanceof MailError && failure.status === 422) {
          setConnected(true);
          setMailStatus("Checks paused. Check the file requirements, then try again.");
          throw failure;
        }
        session.current = "";
        setConnected(connection.serverConnected);
        setMailStatus("Checks paused. Reconnect or try again.");
        throw failure;
      }
      setBusy("Preparing artwork previews…");
      let prepared: ArtworkPreview[];
      try {
        prepared = await prepareArtwork(result.images.map(decodeAttachment));
      } catch (failure) {
        setChecking(false);
        setMailStatus("Preview failed. The original stays in Gmail. Retry with Check now.");
        throw failure;
      }
      setSkipped((ids) => [result.id, ...ids].slice(0, 50));
      setImages(prepared);
      setSource("Email");
      const details = [result.subject, result.text].filter(Boolean).join("\n\n").slice(0, 4000);
      setNotes(details);
      setOperationId(`gmail-${result.id}`);
      setMatch("");
      setNotice("Artwork loaded. Check the project details before saving.");
      setBusy("Analyzing with Gemini…");
      await analyzeDraft(details, "Email", prepared);
    }).finally(() => { mailLock.current = false; });
  }

  // Keep pending work intact. A timer never opens an account chooser or commits a project.
  useEffect(() => {
    if (!ownerInbox || !checking || !connected || busy || !catalog || !receipts || !emptyDraft) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") importGmail(true);
    }, 60_000);
    const resume = () => {
      if (document.visibilityState === "visible" && !mailLock.current) importGmail(true);
    };
    document.addEventListener("visibilitychange", resume);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", resume); };
  }, [checking, connected, busy, emptyDraft, catalog, receipts, ownerInbox, skipped, connection]);

  function resetDraft() {
    setImages([]);
    setNotes("");
    setSummary("");
    setResources("");
    setName("");
    setBrand("");
    setTarget("");
    setMatch("");
    setCategory("Print");
    setSource("WhatsApp");
    setCompletedOn(today);
    setOperationId(crypto.randomUUID());
  }

  function selectProject(projectId: string) {
    setTarget(projectId);
    const previous = catalog?.find(({ project }) => project.id === projectId)?.completion;
    if (previous) {
      if (!imported && source !== "Email") setCompletedOn(previous.completedOn);
      setResources((current) => current || previous.resources.join("\n"));
    }
  }

  function analyze() {
    void run("Analyzing images…", () => analyzeDraft(notes, source, images));
  }

  async function analyzeDraft(notes: string, source: CompletionSource, images: ArtworkPreview[]) {
      const token = await getAuthToken();
      if (!token) throw new Error("Sign in again to analyze images.");
      const note = notes.trim().toLowerCase();
      const priority = (project: Project) => Number(!!project.name && note.includes(project.name.toLowerCase()))
        + Number(!!project.campaignBrand && note.includes(project.campaignBrand.toLowerCase()));
      const projects = (catalog ?? []).filter(({ project }) => !project.isSample)
        .sort((left, right) => priority(right.project) - priority(left.project))
        .slice(0, 100).map(({ project }) => ({ id: project.id, name: project.name, brand: project.campaignBrand, category: project.deliverableType }));
      const response = await fetch("/api/ai/completed-work", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ notes: [source, pdfDescription(images), notes].filter(Boolean).join("\n").slice(0, 4000), projects, images: images.map(({ contentBase64, mimeType }) => ({ data: contentBase64, mimeType })) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error || "Analysis could not finish. You can fill the details and save manually.");
      const candidate = catalog?.find(({ project }) => project.id === result.projectId);
      if (source === "Email") setTarget(candidate?.project.id ?? "");
      else selectProject(candidate?.project.id ?? "");
      setName(result.name ?? "");
      setBrand(result.brand ?? "");
      setCategory(DELIVERABLE_TYPES.find((type) => type === result.category) ?? "Print");
      setSummary(result.summary ?? "");
      setResources([...new Set([
        ...(candidate?.completion?.resources ?? []),
        ...(Array.isArray(result.resources) ? result.resources : []),
      ])].join("\n").slice(0, 1200));
      setMatch(candidate ? `Suggested match: ${candidate.project.name}. ${result.reason}`
        : `Suggested destination: new project. ${result.reason}`);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !canEdit || !catalog || !images.length) return;
    void run("Saving final work…", async () => {
      await saveFinalWork(workspaceId, operationId, {
        existing, name, brand, category, images: images.map(({ pdf, ...preview }) => preview), source, completedOn,
        notes: [pdfDescription(images), notes.trim() && `Request notes\n${notes.trim()}`, summary.trim() && `Final work\n${summary.trim()}`].filter(Boolean).join("\n\n"),
        resources: resources.split("\n").map((line) => line.trim()).filter(Boolean),
      }, actor);
      setMonth(completedOn.slice(0, 7));
      if (imported) {
        setMailStatus(checking ? "Waiting for the next artwork email." : "Checks paused.");
      }
      resetDraft();
      setNotice("Final work saved to Projects.");
    });
  }

  function submitRequest(event: FormEvent) {
    event.preventDefault();
    if (!request || !request.details.trim()) return;
    const recipient = roster.find((person) => person.email === request.recipient && person.status === "active");
    if (!recipient) { setError("Choose an active workspace member."); return; }
    const { project, details, dueDate } = request;
    void run("Creating file request…", async () => {
      await onCreateTask({
        title: `Final files · ${project.name}`.slice(0, 160),
        description: details.trim(),
        projectId: project.id,
        projectName: project.name,
        assigneeEmail: recipient.email,
        assigneeName: recipient.displayName,
        dueDate, scheduledDate: "", priority: "Medium", status: "Todo",
      }, project.id);
      setRequest(null);
      setNotice(`Final-file request created for ${recipient.displayName}.`);
    });
  }

  return <section className="social-content">
    <header className="social-heading">
      <div><h1>Completed work</h1><p>Log finished projects, attach final previews and request production files.</p></div>
    </header>
    {catalogError && <p role="alert" className="social-alert">{catalogError}</p>}
    {error && <p role="alert" className="social-alert">{error}</p>}
    {notice && <p role="status" className="social-summary social-today">{notice}</p>}

    <div className={canEdit ? "social-layout" : ""}>
      {canEdit && <section className="social-panel">
        <div className="social-panel-heading"><h2>Log final work</h2><Archive size={19} /></div>
        <form className="social-form" onSubmit={submit}>
          <fieldset disabled={!!busy || !catalog}>
            {ownerInbox && <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 grid gap-2">
              <div className="flex items-center gap-2"><Mail size={16} /><strong className="text-sm">Gmail artwork</strong></div>
              {connection && <small className="break-all">{connection.sender} → {connection.mailbox}</small>}
              <small role="status" className="social-muted">{busy || mailStatus}</small>
              <div className="flex flex-wrap gap-2">
                {connection && receipts ? <>
                  <button type="button" disabled={!emptyDraft} onClick={() => importGmail()}>
                    {connected ? "Check now" : "Connect Gmail & import"}
                  </button>
                  {connected && <button type="button" onClick={() => {
                    setChecking(!checking);
                    setMailStatus(checking ? "Checks paused." : "Checking every minute when this form is empty.");
                  }}>{checking ? "Pause checks" : "Resume checks"}</button>}
                  {connected && !connection.serverConnected && <button type="button" onClick={() => {
                    session.current = "";
                    setConnected(false);
                    setChecking(false);
                    setMailStatus("Disconnected for this session.");
                  }}>Disconnect</button>}
                </> : !mailStatus.startsWith("Loading") && <button type="button" onClick={() => setRetry((n) => n + 1)}>Retry</button>}
                {imported && <button type="button" onClick={() => {
                  resetDraft();
                  setNotice("");
                  setError("");
                  setMailStatus("Skipped for this session. The original stays in Gmail.");
                }}>Skip this draft</button>}
              </div>
              {!emptyDraft && !imported && <small className="social-muted">Finish the current draft before importing.</small>}
              <small className="social-muted">Checks the latest 50 matching emails from 7 days. Gemini analyzes the notes and previews. Review before saving. Originals stay in Gmail. Up to 20 MB per email, with a 4 MB limit per image and 12 MB for all images.</small>
            </div>}
            <div className="social-form-grid">
              <label>How the request arrived<select value={source} onChange={(event) => setSource(event.target.value as CompletionSource)}>
                {COMPLETION_SOURCES.map((item) => <option key={item}>{item}</option>)}
              </select></label>
              <label>Completion date<input required type="date" max={today} value={completedOn} onChange={(event) => setCompletedOn(event.target.value)} /></label>
            </div>
            <label>Request notes<textarea rows={3} maxLength={4000} placeholder="Paste the WhatsApp brief or type what was requested." value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
            <label>Final artwork<input type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" multiple onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length) addImages(files);
            }} /></label>
            <small className="social-muted">PDF, PNG, JPEG or WebP. Up to four compressed previews. For a PDF up to 20 MB, choose the pages for analysis and saving below.</small>
            {images.some(image => image.pdf) && <small className="whitespace-pre-line break-words">{pdfDescription(images)}</small>}
            {images.length > 0 && <div className="grid grid-cols-2 gap-3">
              {images.map((image, index) => <div key={index} className="relative min-w-0">
                <button type="button" className="w-full" aria-label={`Enlarge ${image.fileName}`}
                  onClick={() => { setEnlarged(image); zoom.current?.showModal(); }}>
                  <img src={image.dataUrl} alt={image.fileName} className="h-32 w-full rounded-md bg-stone-100 object-contain" />
                </button>
                {image.pdf && <label className="mt-1">Page {image.pdf.page} of {image.pdf.pageCount}
                  {image.pdf.pageCount > 500 ? <input type="number" key={image.pdf.page} aria-label={`Page for preview ${index + 1}`}
                    min={1} max={image.pdf.pageCount} defaultValue={image.pdf.page}
                    onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
                    onBlur={event => {
                      const next = event.target.valueAsNumber;
                      event.target.value = String(image.pdf!.page);
                      if (Number.isInteger(next) && next > 0 && next <= image.pdf!.pageCount) choosePage(index, next);
                    }} /> : image.pdf.pageCount > 1 && <select aria-label={`Page for preview ${index + 1}`} value={image.pdf.page}
                    onChange={event => choosePage(index, Number(event.target.value))}>
                    {Array.from({ length: image.pdf.pageCount }, (_, n) => n + 1).map(page =>
                        <option key={page} value={page} disabled={images.some((item, i) => i !== index &&
                          item.pdf?.original === image.pdf?.original && item.pdf?.page === page)}>Page {page}</option>)}
                  </select>}
                </label>}
                <button type="button" aria-label={`Remove ${image.fileName}`} className="absolute right-0 top-0"
                  onClick={() => { setImages((items) => items.filter((_, itemIndex) => itemIndex !== index)); setMatch(""); }}><X size={14} /></button>
              </div>)}
            </div>}
            <dialog ref={zoom} onClose={() => setEnlarged(null)} aria-label="Artwork preview" className="m-auto max-w-[95vw] rounded-xl p-3 backdrop:bg-black/60">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="break-all text-sm">{enlarged?.fileName}</span>
                <button type="button" aria-label="Close preview" onClick={() => zoom.current?.close()}><X size={18} /></button>
              </div>
              {enlarged && <img src={enlarged.dataUrl} alt={enlarged.fileName} className="max-h-[80vh] max-w-full object-contain" />}
            </dialog>
            <div><button type="button" disabled={!images.length} onClick={analyze}><Sparkles size={16} /> Analyze with Gemini</button></div>
            {match && <p className="social-summary social-today">{match}</p>}
            <label>Save to<select value={target} onChange={(event) => selectProject(event.target.value)}>
              <option value="">Create new project</option>
              {catalog?.map(({ project }) => <option key={project.id} value={project.id}>{project.name} · {project.campaignBrand}</option>)}
            </select></label>
            {!target && <div className="social-form-grid">
              <label>Project name<input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label>
              <label>Brand<input required maxLength={160} value={brand} onChange={(event) => setBrand(event.target.value)} /></label>
              <label>Work type<select value={category} onChange={(event) => setCategory(event.target.value as DeliverableType)}>
                {DELIVERABLE_TYPES.map((item) => <option key={item}>{item}</option>)}
              </select></label>
            </div>}
            {existing && <p className="social-muted">Final previews will be added to {existing.name} and its stage set to Delivered.</p>}
            <label>Final summary<textarea rows={3} maxLength={3000} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
            <label>Production files or resources needed<textarea rows={4} maxLength={1200} placeholder="One item per line" value={resources} onChange={(event) => setResources(event.target.value)} /></label>
          </fieldset>
          <button type="submit" className="social-primary" disabled={!!busy || !images.length || !catalog}>
            <Archive size={15} />{busy || "Save completed project"}
          </button>
        </form>
      </section>}

      <section className="social-panel">
        <div className="social-panel-heading"><h2>Monthly record</h2>
          <label className="social-muted">Month <input aria-label="Reporting month" type="month" value={month} onChange={(event) => { if (event.target.value) setMonth(event.target.value); }} /></label>
        </div>
        <div className="social-detail">
          <strong>{catalog ? `${finished.length} completed ${finished.length === 1 ? "project" : "projects"}` : "Loading projects…"}</strong>
          {catalog && !finished.length && <p className="social-muted">No completed work logged for this month.</p>}
          {finished.map(({ project, completion }) => completion && <article key={project.id} className="social-panel social-detail">
            <h3>{project.name}</h3>
            <small className="social-muted">{project.campaignBrand} · {formatColomboDateShort(completion.completedOn)} · {completion.source}</small>
            {completion.notes && <details><summary>Completion notes</summary><p>{completion.notes}</p></details>}
            {completion.resources.length > 0 && <ul className="list-disc ps-5">
              {completion.resources.map((resource, index) => <li key={index}>{resource}</li>)}
            </ul>}
            <div className="social-actions">
              <button type="button" onClick={() => onOpenProject(project)}>Open project</button>
              {taskFor(project) ? <button type="button" onClick={() => onOpenTask(project.id)}>Open file request</button>
                : canEdit && <button type="button" disabled={!!busy} onClick={() => {
                  setError("");
                  setRequest({ project, details: completion.resources.join("\n"), recipient: "", dueDate: "" });
                }}><FilePlus2 size={15} /> Request files</button>}
            </div>
            {request?.project.id === project.id && <form className="social-form" onSubmit={submitRequest}>
              <fieldset disabled={!!busy}>
                <label>Files and resources to request<textarea required rows={4} maxLength={4000} value={request.details} onChange={(event) => setRequest({ ...request, details: event.target.value })} /></label>
                <label>Assign to<select required value={request.recipient} onChange={(event) => setRequest({ ...request, recipient: event.target.value })}>
                  <option value="">Choose a member</option>
                  {roster.filter((person) => person.status === "active").map((person) => <option key={person.email} value={person.email}>{person.displayName}</option>)}
                </select></label>
                <label>Due date<input type="date" value={request.dueDate} onChange={(event) => setRequest({ ...request, dueDate: event.target.value })} /></label>
              </fieldset>
              <div className="social-actions"><button className="social-primary" type="submit" disabled={!!busy}>Create file request</button>
                <button type="button" disabled={!!busy} onClick={() => setRequest(null)}>Cancel</button></div>
            </form>}
          </article>)}
        </div>
      </section>
    </div>
  </section>;
}
