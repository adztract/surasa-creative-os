import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Plus, Sparkles, X } from "lucide-react";
import type { CreativeDeliverable, WorkspaceId, WorkspaceTask } from "../types";
import type { TaskFormInput } from "../services/operationsDb";
import { formatColomboDateShort, getColomboTodayDateStr } from "../utils/colomboTime";
import {
  CAMPAIGNS, FORMATS, PLATFORMS, POST_STATUSES, calendarDates, isSocialPost, monthTitle,
  parseContentPlan, productionTaskId, shiftMonth, type MonthlyBrief, type MonthlyBriefInput,
  type SocialPost, type SocialPostInput,
} from "./content";
import { addSocialPosts, saveMonthlyBrief, subscribeToMonthlyBrief, subscribeToSocialPosts, updateSocialPost } from "./db";
import "./social.css";

interface Props {
  workspaceId: WorkspaceId;
  canEdit: boolean;
  deliverables: CreativeDeliverable[];
  tasks: WorkspaceTask[];
  getAuthToken: () => Promise<string | null>;
  onCreateTask: (input: TaskFormInput, id: string) => Promise<void>;
  onToggleTask: (task: WorkspaceTask) => Promise<void>;
  onOpenTask: (id: string) => void;
  onOpenProduction: (projectId: string, deliverableId: string) => void;
  onOpenCreativeWork: () => void;
}

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const steps = [
  { id: "copy", title: "Write the hook & caption" },
  { id: "artwork", title: "Produce the artwork" },
  { id: "proof", title: "Prepare the review proof" },
];

type Draft = { id: string; input: SocialPostInput; checked: boolean };
type Editor = { kind: "new" | "post" | "draft"; id: string; input: SocialPostInput; version: number };

function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

function postInput(post: SocialPost): SocialPostInput {
  const { id: _id, version: _version, ...input } = post;
  return {
    title: input.title, brand: input.brand, campaign: input.campaign, format: input.format,
    platform: input.platform, artworkDue: input.artworkDue, publishDate: input.publishDate,
    direction: input.direction, rationale: input.rationale, status: input.status, deliverableId: input.deliverableId,
  };
}

function Modal({ title, children, onClose, busy }: { title: string; children: ReactNode; onClose: () => void; busy: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return <dialog ref={dialog} className="social-modal" aria-label={title} onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="social-panel-heading"><h2>{title}</h2>
      <button type="button" aria-label="Close" disabled={busy} onClick={onClose}><X size={17} /></button>
    </div>
    {children}
  </dialog>;
}

export function SocialContentView({
  workspaceId, canEdit, deliverables, tasks, getAuthToken, onCreateTask, onToggleTask, onOpenTask,
  onOpenProduction, onOpenCreativeWork,
}: Props) {
  const today = getColomboTodayDateStr();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [brief, setBrief] = useState<MonthlyBrief | null>(null);
  const [postsReady, setPostsReady] = useState(false);
  const [briefReady, setBriefReady] = useState(false);
  const [postsError, setPostsError] = useState("");
  const [briefError, setBriefError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [provider, setProvider] = useState<"gemini" | "openai">("gemini");
  const [mode, setMode] = useState<"calendar" | "list">("calendar");
  const [campaign, setCampaign] = useState<string>("All campaigns");
  const [brand, setBrand] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [briefEditor, setBriefEditor] = useState<(MonthlyBriefInput & { version: number }) | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftId, setDraftId] = useState("");
  const [queue, setQueue] = useState<"month" | "today" | "overdue">("month");

  useEffect(() => subscribeToSocialPosts(workspaceId, (rows) => {
    setPosts(rows);
    setPostsReady(true);
    setPostsError("");
  }, (failure) => setPostsError(message(failure))), [workspaceId]);

  useEffect(() => subscribeToMonthlyBrief(workspaceId, month, (row) => {
    setBrief(row);
    setBriefReady(true);
    setBriefError("");
  }, (failure) => setBriefError(message(failure))), [workspaceId, month]);

  const brands = [...new Set([...posts.map((post) => post.brand), ...(brief?.brand ? [brief.brand] : [])])]
    .sort((a, b) => a.localeCompare(b));
  const filtered = posts.filter((post) => (!brand || post.brand === brand) && (campaign === "All campaigns" || post.campaign === campaign))
    .sort((a, b) => a.publishDate.localeCompare(b.publishDate) || a.title.localeCompare(b.title));
  const artworkPending = (post: SocialPost) => post.status !== "Ready to publish"
    && deliverables.find((item) => item.id === post.deliverableId)?.status !== "Approved";
  const todayPosts = filtered.filter((post) => post.status !== "Published"
    && (post.publishDate === today || (post.artworkDue === today && artworkPending(post))));
  const overdue = filtered.filter((post) => post.status !== "Published"
    && (post.publishDate < today || (post.artworkDue < today && artworkPending(post))));
  const monthPosts = filtered.filter((post) => post.publishDate.startsWith(month) || post.artworkDue.startsWith(month));
  const visible = queue === "today" ? todayPosts : queue === "overdue" ? overdue : monthPosts;
  const active = visible.find((post) => post.id === selectedId) ?? visible[0];
  const linked = deliverables.find((item) => item.id === active?.deliverableId && item.status !== "Archived");
  const nextAction = active?.status === "Published" ? "" : active?.status === "Ready to publish" || linked?.status === "Approved"
    ? "Publish on the scheduled date"
    : linked?.status === "Ready for Review" ? "Review the submitted proof"
    : linked?.status === "Changes Requested" ? "Revise the artwork and submit a new proof"
    : "Prepare artwork and submit a proof";
  const selectedDraft = drafts.find((draft) => draft.id === draftId) ?? drafts[0];
  const selectedCount = drafts.filter((draft) => draft.checked).length;
  const deadlineWarnings = drafts.filter(({ input }) => input.artworkDue < today || input.artworkDue === input.publishDate);
  const displayStatus = (post: SocialPost) => {
    if (post.status === "Published" || post.status === "Ready to publish") return post.status;
    const stage = deliverables.find((item) => item.id === post.deliverableId)?.status;
    if (stage === "Approved" || stage === "Ready for Review" || stage === "Changes Requested") return stage;
    return post.status;
  };

  function changeMonth(next: string) {
    if (month === next) return;
    setMonth(next);
    setBriefReady(false);
    setBrief(null);
    setBriefError("");
    setQueue("month");
    setSelectedId("");
  }

  async function perform(label: string, action: () => Promise<void>) {
    setError("");
    setBusy(label);
    try {
      await action();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy("");
    }
  }

  function openBrief() {
    setError("");
    setBriefEditor(brief ?? { brand, objectives: "", campaigns: "", language: "English", version: 0 });
  }

  function generate() {
    if (!brief) { openBrief(); return; }
    void perform("generate", async () => {
      const token = await getAuthToken();
      if (!token) throw new Error("Sign in again to generate a plan.");
      const response = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          projectName: `Social content • ${monthTitle(month)}`,
          campaignBrand: brief.brand, deliverableType: "Social", outputType: "monthly_social_plan",
          provider, language: brief.language, brief: brief.objectives, creativeContext: brief.campaigns,
          colomboToday: getColomboTodayDateStr(), targetMonth: month,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Couldn't generate the monthly plan.");
      const ideas = parseContentPlan(data.socialPosts, month);
      if (!ideas.length) throw new Error("AI returned no usable posts for this month. Try again with more campaign details.");
      setDrafts(ideas.map((idea) => ({
        id: crypto.randomUUID(), input: { ...idea, brand: brief.brand, status: "Planned", deliverableId: "" }, checked: true,
      })));
    });
  }

  function openNew(date: string) {
    setError("");
    setEditor({
      kind: "new", id: crypto.randomUUID(), version: 0,
      input: { title: "", brand: brand || brief?.brand || "", campaign: CAMPAIGNS.find((item) => item === campaign) ?? "Awareness",
        format: "Static post", platform: "Facebook + Instagram", artworkDue: date, publishDate: date,
        direction: "", rationale: "", status: "Planned", deliverableId: "" },
    });
  }

  function savePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const input = { ...editor.input, title: editor.input.title.trim(), brand: editor.input.brand.trim() };
    if (!isSocialPost(input)) {
      setError("Check the title, brand and dates. Artwork must be due on or before publication.");
      return;
    }
    if (editor.kind === "draft") {
      if (!input.publishDate.startsWith(month + "-")) {
        setError("Choose a publish date inside the month being planned.");
        return;
      }
      setDrafts((rows) => rows.map((row) => row.id === editor.id ? { ...row, input } : row));
      setEditor(null);
      setError("");
      return;
    }
    void perform("post", async () => {
      if (editor.kind === "new") await addSocialPosts(workspaceId, [{ id: editor.id, input }]);
      else await updateSocialPost(workspaceId, editor.id, input, editor.version);
      setBrand(brand && brand !== input.brand ? "" : brand);
      if (campaign !== "All campaigns" && campaign !== input.campaign) setCampaign("All campaigns");
      changeMonth(input.publishDate.slice(0, 7));
      setQueue("month");
      setSelectedId(editor.id);
      setEditor(null);
    });
  }

  function addDrafts() {
    void perform("apply", async () => {
      const chosen = drafts.filter((row) => row.checked);
      await addSocialPosts(workspaceId, chosen);
      setSelectedId(chosen[0].id);
      if (brand && brand !== chosen[0].input.brand) setBrand("");
      setCampaign("All campaigns");
      setDrafts([]);
      setDraftId("");
      setQueue("month");
    });
  }

  function createTask(step: typeof steps[number]) {
    if (!active) return;
    void perform("task", () => onCreateTask({
      title: `${step.title} · ${active.title}`.slice(0, 160),
      description: active.direction,
      projectId: linked?.projectId ?? "", projectName: linked?.projectName ?? "",
      assigneeEmail: "", assigneeName: "", dueDate: active.artworkDue, scheduledDate: "",
      priority: "Medium", status: "Todo",
    }, productionTaskId(active.id, step.id)));
  }

  const statusMessage = postsError || briefError || (!editor && !briefEditor ? error : "");
  const draftMode = drafts.length > 0;

  return <section className="social-content">
    <header className="social-heading">
      <div><small>{draftMode ? "Social Content / AI plan" : "Workspace / Social Content"}</small>
        <h1>{draftMode ? "Review AI plan" : "Social Content"}</h1>
        <p>{draftMode ? `${brief?.brand ?? selectedDraft?.input.brand} · ${monthTitle(month)}` : "Plan campaigns, prepare artwork and track publication dates."}</p>
      </div>
      <div className="social-actions">
        {draftMode ? <>
          <button type="button" disabled={!!busy} onClick={() => { setDrafts([]); setDraftId(""); setError(""); }}>Back to calendar</button>
          <button type="button" className="social-primary" disabled={!selectedCount || !!busy || !canEdit} onClick={addDrafts}>
            <Sparkles size={16} />{busy === "apply" ? "Adding…" : `Add ${selectedCount} to calendar`}
          </button>
        </> : <>
          <button type="button" disabled={!briefReady || !!busy} onClick={openBrief}>Monthly brief</button>
          {canEdit && <select aria-label="AI provider" value={provider} disabled={!!busy}
            onChange={(event) => setProvider(event.target.value === "openai" ? "openai" : "gemini")}>
            <option value="gemini">Gemini</option><option value="openai">OpenAI</option>
          </select>}
          {canEdit && <button type="button" className="social-primary" disabled={!briefReady || !!busy} onClick={generate}>
            <Sparkles size={16} />{busy === "generate" ? "Generating…" : "Generate with AI"}
          </button>}
        </>}
      </div>
    </header>
    {statusMessage && <p role="alert" className="social-alert">{statusMessage}</p>}

    {draftMode ? <>
      {deadlineWarnings.length > 0 && <div className="social-summary social-overdue">
        <AlertTriangle size={23} /><span><strong>Check {deadlineWarnings.length} artwork {deadlineWarnings.length === 1 ? "deadline" : "deadlines"}</strong>
          <small>Artwork is overdue or falls on publication day. Allow enough time for review.</small></span>
      </div>}
      <div className="social-layout social-draft-layout">
        <div className="social-panel social-table-wrap">
          <table className="social-table"><thead><tr><th scope="col">Add</th><th scope="col">Content idea</th>
            <th scope="col">Campaign</th><th scope="col">Format</th><th scope="col">Artwork due</th><th scope="col">Publish</th><th scope="col">Edit</th>
          </tr></thead><tbody>{drafts.map(({ id, input, checked }) => <tr key={id} className={checked ? "social-chosen" : ""}>
            <td><input type="checkbox" checked={checked} disabled={!!busy} aria-label={`Add ${input.title}`} onChange={() =>
              setDrafts((rows) => rows.map((row) => row.id === id ? { ...row, checked: !checked } : row))} /></td>
            <td><button type="button" className="social-text-button" onClick={() => setDraftId(id)}>{input.title}</button></td>
            <td><span className="social-tag">{input.campaign}</span></td><td>{input.platform} · {input.format}</td>
            <td>{formatColomboDateShort(input.artworkDue)}</td><td>{formatColomboDateShort(input.publishDate)}</td>
            <td><button type="button" disabled={!!busy} onClick={() => { setError(""); setEditor({ kind: "draft", id, input, version: 0 }); }}>Edit</button></td>
          </tr>)}</tbody></table>
        </div>
        {selectedDraft && <aside className="social-panel social-detail">
          <h2>{selectedDraft.input.title}</h2><span className="social-tag social-lime">Draft idea</span>
          <p>{selectedDraft.input.direction}</p>
          {selectedDraft.input.rationale && <><h3>Why this fits</h3><p>{selectedDraft.input.rationale}</p></>}
        </aside>}
      </div>
    </> : <>
      <div className="social-filters">
        <select aria-label="Filter by brand" value={brand} onChange={(event) => setBrand(event.target.value)}>
          <option value="">All brands</option>{brands.map((name) => <option key={name}>{name}</option>)}
        </select>
        <div className="social-actions" aria-label="Filter by campaign">
          {["All campaigns", ...CAMPAIGNS].map((name) => <button type="button" key={name} aria-pressed={campaign === name}
            className={campaign === name ? "social-lime" : ""} onClick={() => setCampaign(name)}>{name}</button>)}
        </div>
      </div>

      <div className="social-summaries">
        <button type="button" className="social-summary social-today" aria-pressed={queue === "today"} onClick={() => setQueue(queue === "today" ? "month" : "today")}>
          <CalendarDays size={24} /><span><strong>Today · {formatColomboDateShort(today)}</strong>
            <small>{!postsReady ? "Loading…" : todayPosts.length ? `${todayPosts.length} due · ${todayPosts[0].title}` : "No artwork or posts due today"}</small></span>
        </button>
        <button type="button" className="social-summary social-overdue" aria-pressed={queue === "overdue"} onClick={() => setQueue(queue === "overdue" ? "month" : "overdue")}>
          <AlertTriangle size={24} /><span><strong>Overdue · {overdue.length}</strong>
            <small>{!postsReady ? "Loading…" : overdue.length ? overdue[0].title : "No overdue items"}</small></span>
        </button>
      </div>

      <div className="social-layout">
        <div className="social-panel">
          <div className="social-panel-heading">
            <h2>{queue === "month" ? monthTitle(month) : queue === "today" ? "Due today" : "Overdue"}</h2>
            <div className="social-actions">
              {queue === "month" ? <>
                <button type="button" aria-label="Previous month" disabled={!!busy} onClick={() => changeMonth(shiftMonth(month, -1))}><ChevronLeft size={16} /></button>
                <button type="button" aria-label="Next month" disabled={!!busy} onClick={() => changeMonth(shiftMonth(month, 1))}><ChevronRight size={16} /></button>
                <button type="button" aria-pressed={mode === "calendar"} className={mode === "calendar" ? "social-primary" : ""} onClick={() => setMode("calendar")}>Calendar</button>
                <button type="button" aria-pressed={mode === "list"} className={mode === "list" ? "social-primary" : ""} onClick={() => setMode("list")}>List</button>
              </> : <button type="button" onClick={() => setQueue("month")}>Back to month</button>}
              {canEdit && <button type="button" className="social-primary" disabled={!postsReady || !!busy} onClick={() => openNew(today.startsWith(month) ? today : month + "-01")}><Plus size={15} /> Post</button>}
            </div>
          </div>
          {queue === "month" && mode === "calendar" ? <div className="social-calendar">
            {weekdays.map((day) => <div className="social-weekday" key={day}>{day}</div>)}
            {calendarDates(month).map((date) => <div className={`social-day ${date === today ? "social-current-day" : ""} ${date.startsWith(month) ? "" : "social-other-month"}`} key={date}>
              <div className="social-day-heading"><time dateTime={date}>{Number(date.slice(-2))}</time>
                {canEdit && date.startsWith(month) && <button type="button" aria-label={`Add post on ${date}`} disabled={!postsReady || !!busy} onClick={() => openNew(date)}><Plus size={13} /></button>}</div>
              {monthPosts.flatMap((post) => {
                const events: ReactNode[] = [];
                if (post.artworkDue === date) events.push(<button type="button" key={post.id + "a"} className="social-event social-artwork" aria-pressed={active?.id === post.id}
                  onClick={() => setSelectedId(post.id)} title={`Artwork due · ${post.title}`}><small>Artwork</small>{post.title}</button>);
                if (post.publishDate === date) events.push(<button type="button" key={post.id + "p"} className="social-event social-publish" aria-pressed={active?.id === post.id}
                  onClick={() => setSelectedId(post.id)} title={`Publish · ${post.title}`}><small>Publish</small>{post.title}</button>);
                return events;
              })}
            </div>)}
          </div> : <ul className="social-list">{visible.length ? visible.map((post) => <li key={post.id}>
            <button type="button" aria-pressed={active?.id === post.id} onClick={() => setSelectedId(post.id)}>
              <span><strong>{post.title}</strong><small>{post.brand} · {post.platform} · {post.format}</small></span>
              <span><small>Artwork {formatColomboDateShort(post.artworkDue)}</small><small>Publish {formatColomboDateShort(post.publishDate)}</small></span>
              <span className="social-tag">{displayStatus(post)}</span>
            </button>
          </li>) : <li className="social-empty">{postsReady ? "No posts in this view." : "Loading content…"}</li>}</ul>}
        </div>

        <aside className="social-panel social-detail">
          {active ? <>
            <span className="social-tag social-status">{displayStatus(active)}</span>
            <h2>{active.title}</h2><p className="social-muted">{active.brand} · {active.campaign} · {active.platform} · {active.format}</p>
            <dl className="social-dates">
              <div className="social-artwork"><dt>Artwork due</dt><dd>{formatColomboDateShort(active.artworkDue)}</dd></div>
              <div className="social-publish"><dt>Publish</dt><dd>{formatColomboDateShort(active.publishDate)}</dd></div>
            </dl>
            {nextAction && <p className="social-muted"><strong>Next</strong> · {nextAction}</p>}
            {active.direction && <p className="social-direction">{active.direction}</p>}
            <h3>Production tasks</h3>
            <ul className="social-checklist">{steps.map((step) => {
              const task = tasks.find((item) => item.id === productionTaskId(active.id, step.id));
              return <li key={step.id}>
                <input type="checkbox" aria-label={step.title} checked={task?.status === "Done"} disabled={!task || task.archived || !canEdit || !!busy}
                  onChange={() => { if (task) void perform("task", () => onToggleTask(task)); }} />
                {task ? <button type="button" className="social-text-button" onClick={() => onOpenTask(task.id)}>{step.title}</button> : <span>{step.title}</span>}
                {task?.archived && <small>Archived</small>}
                {!task && canEdit && <button type="button" disabled={!!busy} onClick={() => createTask(step)} aria-label={`Create task: ${step.title}`}>Create</button>}
              </li>;
            })}</ul>
            <div className="social-actions social-detail-actions">
              {linked ? <button type="button" className="social-primary" onClick={() => onOpenProduction(linked.projectId, linked.id)}>
                {linked.status === "Ready for Review" || linked.status === "Approved" ? "Open proof" : canEdit ? "Submit proof" : "View proof"}
              </button> : canEdit && <button type="button" onClick={onOpenCreativeWork}>Open Creative Work</button>}
              {canEdit && <button type="button" disabled={!!busy} onClick={() => { setError(""); setEditor({ kind: "post", id: active.id, version: active.version, input: postInput(active) }); }}>Edit post</button>}
            </div>
            {!linked && canEdit && <small className="social-muted">Link a deliverable in Edit post to submit or review its proof.</small>}
          </> : <div className="social-empty"><h2>{postsReady ? "No post selected" : "Loading content…"}</h2>
            {postsReady && <p>{queue === "month" && canEdit ? "Add a post from the calendar or generate a monthly plan." : "Select a post to see artwork dates and production tasks."}</p>}</div>}
        </aside>
      </div>
    </>}

    {briefEditor && <Modal title={`Monthly brief · ${monthTitle(month)}`} busy={!!busy} onClose={() => { setBriefEditor(null); setError(""); }}>
      <form className="social-form" onSubmit={(event) => {
        event.preventDefault();
        const { version, brand, objectives, campaigns, language } = briefEditor;
        void perform("brief", async () => {
          const input = { brand: brand.trim(), objectives: objectives.trim(), campaigns: campaigns.trim(), language };
          await saveMonthlyBrief(workspaceId, month, input, version);
          setBrief({ ...input, version: version + 1 });
          setBriefEditor(null);
        });
      }}>
        <fieldset disabled={!canEdit || !!busy}>
          <label>Brand<input required maxLength={160} value={briefEditor.brand} onChange={(event) => setBriefEditor({ ...briefEditor, brand: event.target.value })} /></label>
          <label>Monthly objectives<textarea rows={3} required maxLength={3000} value={briefEditor.objectives} onChange={(event) => setBriefEditor({ ...briefEditor, objectives: event.target.value })} placeholder="Audience, objective and how many posts you want" /></label>
          <label>Campaigns, offers and key dates<textarea rows={4} maxLength={3000} value={briefEditor.campaigns} onChange={(event) => setBriefEditor({ ...briefEditor, campaigns: event.target.value })} placeholder="Campaign name, launch dates, channels and required formats" /></label>
          <label>AI output language<select value={briefEditor.language} onChange={(event) => setBriefEditor({ ...briefEditor, language: event.target.value === "Sinhala" ? "Sinhala" : "English" })}>
            <option>English</option><option>Sinhala</option></select></label>
        </fieldset>
        {error && <p role="alert" className="social-alert">{error}</p>}
        {canEdit && <button type="submit" className="social-primary" disabled={!!busy}>{busy ? "Saving…" : "Save monthly brief"}</button>}
      </form>
    </Modal>}
    {editor && <Modal title={editor.kind === "new" ? "Add post" : editor.kind === "draft" ? "Edit AI idea" : "Edit post"} busy={!!busy} onClose={() => { setEditor(null); setError(""); }}>
      <form className="social-form" onSubmit={savePost}>
        <fieldset disabled={!!busy || !canEdit}>
          <label>Content title<input required maxLength={160} value={editor.input.title}
            onChange={(event) => setEditor({ ...editor, input: { ...editor.input, title: event.target.value } })} /></label>
          <label>Brand<input required maxLength={160} value={editor.input.brand} list="social-brands"
            onChange={(event) => setEditor({ ...editor, input: { ...editor.input, brand: event.target.value } })} /></label>
          <datalist id="social-brands">{brands.map((name) => <option key={name} value={name} />)}</datalist>
          <div className="social-form-grid">
            <label>Campaign<select value={editor.input.campaign} onChange={(event) => setEditor({ ...editor, input: { ...editor.input, campaign: event.target.value as SocialPostInput["campaign"] } })}>{CAMPAIGNS.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Format<select value={editor.input.format} onChange={(event) => setEditor({ ...editor, input: { ...editor.input, format: event.target.value as SocialPostInput["format"] } })}>{FORMATS.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Platform<select value={editor.input.platform} onChange={(event) => setEditor({ ...editor, input: { ...editor.input, platform: event.target.value as SocialPostInput["platform"] } })}>{PLATFORMS.map((item) => <option key={item}>{item}</option>)}</select></label>
            {editor.kind !== "draft" && <label>Status<select value={editor.input.status} onChange={(event) => setEditor({ ...editor, input: { ...editor.input, status: event.target.value as SocialPostInput["status"] } })}>{POST_STATUSES.map((item) => <option key={item}>{item}</option>)}</select></label>}
            <label>Artwork due<input required type="date" max={editor.input.publishDate} value={editor.input.artworkDue} onChange={(event) => setEditor({ ...editor, input: { ...editor.input, artworkDue: event.target.value } })} /></label>
            <label>Publish date<input required type="date" min={editor.input.artworkDue} value={editor.input.publishDate} onChange={(event) => setEditor({ ...editor, input: { ...editor.input, publishDate: event.target.value } })} /></label>
          </div>
          <label>Creative direction<textarea rows={3} maxLength={3000} value={editor.input.direction} onChange={(event) => setEditor({ ...editor, input: { ...editor.input, direction: event.target.value } })} /></label>
          {editor.kind !== "draft" && <label>Proof deliverable<select value={editor.input.deliverableId}
            onChange={(event) => setEditor({ ...editor, input: { ...editor.input, deliverableId: event.target.value } })}>
            <option value="">Choose a deliverable</option>
            {editor.input.deliverableId && !deliverables.some((item) => item.id === editor.input.deliverableId && item.status !== "Archived") && <option value={editor.input.deliverableId}>Unavailable deliverable</option>}
            {deliverables.filter((item) => item.status !== "Archived").map((item) => <option value={item.id} key={item.id}>{item.projectName} · {item.title}</option>)}
          </select></label>}
        </fieldset>
        {error && <p role="alert" className="social-alert">{error}</p>}
        <button type="submit" className="social-primary" disabled={!!busy}>{busy ? "Saving…" : editor.kind === "draft" ? "Save idea" : "Save post"}</button>
      </form>
    </Modal>}
  </section>;
}
