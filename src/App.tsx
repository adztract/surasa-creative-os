import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays,
  CheckCircle2, ChevronRight, Circle, Clock3, Film, FolderKanban,
  Inbox, LayoutDashboard, Lightbulb, Megaphone, Package, Palette,
  Plus, Printer, Search, Settings2, Sparkles, Target, Video, X
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { demoInbox, demoTasks } from './data/demo';
import type { Priority, Task, WorkItem, WorkType } from './types';
import ProductProjectWizard, { type ProjectDraft } from './components/ProductProjectWizard';
import ProductLibrary from './components/ProductLibrary';
import { allProductVariants } from './data/productCatalog';

type View = 'daily' | 'inbox' | 'projects' | 'planner' | 'products';
const navItems = [
  { id: 'daily' as View, label: 'Daily Command', icon: LayoutDashboard },
  { id: 'inbox' as View, label: 'Work Inbox', icon: Inbox },
  { id: 'projects' as View, label: 'Projects & Tasks', icon: FolderKanban },
  { id: 'planner' as View, label: 'Weekly Planner', icon: CalendarDays },
  { id: 'products' as View, label: 'Product Library', icon: Package }
];
const domains = [
  { label: 'Campaigns & Promotions', icon: Megaphone },
  { label: 'Social Media & Paid Ads', icon: Target },
  { label: 'Video & Motion', icon: Film },
  { label: 'Events & Activations', icon: CalendarDays },
  { label: 'Graphic Design', icon: Palette },
  { label: 'Products & Packaging', icon: Package },
  { label: 'Print Production', icon: Printer }
];
const statusLabels: Record<string, string> = {
  inbox: 'Inbox', brief_required: 'Brief required', planned: 'Planned', ready: 'Ready',
  in_progress: 'In progress', internal_review: 'Internal review', pending_approval: 'Pending approval',
  revision: 'Revision', approved: 'Approved', delivered: 'Delivered', completed: 'Completed', archived: 'Archived'
};

interface ProjectSummary { id: string; title: string; project_type?: string; status: string; due_date?: string | null; source?: string; priority?: string; }

function App() {
  const [view, setView] = useState<View>('daily');
  const [tasks, setTasks] = useState<Task[]>(demoTasks);
  const [items, setItems] = useState<WorkItem[]>(demoInbox);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectWizardOpen, setProjectWizardOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authError, setAuthError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSource, setNewSource] = useState<'management' | 'self_initiated'>('management');
  const [newType, setNewType] = useState<WorkType>('graphic_design');
  const [newPriority, setNewPriority] = useState<Priority>('medium');
  const [newDescription, setNewDescription] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setUserEmail(data.session?.user.email ?? null);
      setUserId(data.session?.user.id ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user.email ?? null);
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !userEmail) return;
    let active = true;
    Promise.all([
      supabase.from('tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('work_items').select('*').order('created_at', { ascending: false }),
      supabase.from('projects').select('id,title,project_type,status,due_date,source,priority').order('created_at', { ascending: false })
    ]).then(([taskResult, itemResult, projectResult]) => {
      if (!active) return;
      if (!taskResult.error && taskResult.data) setTasks(taskResult.data as Task[]);
      if (!itemResult.error && itemResult.data) setItems(itemResult.data as WorkItem[]);
      if (!projectResult.error && projectResult.data) setProjects(projectResult.data as ProjectSummary[]);
      if (taskResult.error || itemResult.error || projectResult.error) setNotice('Some workspace tables are not ready. Apply Phase 01 and Phase 02 Supabase migrations.');
    });
    return () => { active = false; };
  }, [userEmail]);

  const completed = useMemo(() => tasks.filter(task => task.status === 'done').length, [tasks]);
  const remaining = tasks.length - completed;

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setAuthError('');
    const result = authMode === 'signin'
      ? await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword })
      : await supabase.auth.signUp({ email: authEmail, password: authPassword });
    if (result.error) setAuthError(result.error.message);
    else setNotice(authMode === 'signup' ? 'Account created. Check your email if confirmation is enabled.' : 'Signed in successfully.');
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut();
    setUserEmail(null);
  }

  async function toggleTask(task: Task) {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    if (supabase && userEmail) {
      const { error } = await supabase.from('tasks').update({ status: nextStatus }).eq('id', task.id);
      if (error) { setNotice(error.message); return; }
    }
    setTasks(current => current.map(item => item.id === task.id ? { ...item, status: nextStatus } : item));
  }

  async function createProject(draft: ProjectDraft) {
    const payload = {
      user_id: userId,
      title: draft.title,
      source: draft.source,
      category: draft.category,
      description: draft.notes,
      status: 'planned',
      priority: draft.priority,
      due_date: draft.due_date || null,
      project_type: draft.project_type,
      project_subtype: draft.project_subtype,
      scope_type: draft.scope_type,
      objective: draft.objective,
      target_audience: draft.target_audience,
      creative_direction: draft.creative_direction,
      deliverables: draft.deliverables,
      information_needed: draft.information_needed,
      project_details: { packaging: draft.packaging, catalogue: draft.catalogue, product_facts: draft.product_facts }
    };
    if (supabase && userId) {
      const { data, error } = await supabase.from('projects').insert(payload).select().single();
      if (error) { setNotice(`Could not create project: ${error.message}`); return; }
      if (draft.selected_variant_ids.length) {
        const selected = allProductVariants.filter(item => draft.selected_variant_ids.includes(item.id));
        const links = selected.map(item => ({
          user_id: userId, project_id: data.id, product_id: item.productId, variant_id: item.id
        }));
        const { error: linkError } = await supabase.from('project_product_variants').insert(links);
        if (linkError) setNotice(`Project created, but product links need attention: ${linkError.message}`);
        const productIds = [...new Set(selected.map(item => item.productId))];
        const facts = productIds.flatMap(product_id => draft.information_needed.map(fact_key => {
          const value = draft.product_facts[fact_key] || draft.packaging[fact_key] || (fact_key === 'pack_dimensions' ? [draft.packaging.label_width, draft.packaging.label_height].filter(Boolean).join(' × ') : '');
          return {
            user_id: userId, project_id: data.id, product_id, variant_id: null,
            fact_key, fact_value: value,
            verification_status: value.trim() ? 'supplied' : 'needs_verification',
            source_reference: value.trim() ? 'Project intake — source still requires verification' : 'Missing at project intake'
          };
        }));
        if (facts.length) {
          const { error: factsError } = await supabase.from('product_facts').insert(facts);
          if (factsError) setNotice(`Project saved, but product information records need attention: ${factsError.message}`);
        }
      }
      setProjects(current => [{ id: data.id, title: data.title, project_type: data.project_type, status: data.status, due_date: data.due_date, source: data.source, priority: data.priority }, ...current]);
      setNotice('Project created and saved to your workspace.');
    } else {
      const id = crypto.randomUUID();
      setProjects(current => [{ id, title: draft.title, project_type: draft.project_type, status: 'planned', due_date: draft.due_date || null, source: draft.source, priority: draft.priority }, ...current]);
      setNotice('Preview mode: project is held in this browser session only.');
    }
    setProjectWizardOpen(false);
    setView('projects');
  }

  async function createWorkItem(event: FormEvent) {
    event.preventDefault();
    if (!newTitle.trim()) return;
    const payload = {
      title: newTitle.trim(), source: newSource, work_type: newType,
      priority: newPriority, description: newDescription.trim(), user_id: userId,
      status: 'inbox' as const
    };
    if (supabase && userEmail) {
      const { data, error } = await supabase.from('work_items').insert(payload).select().single();
      if (error) { setNotice(error.message); return; }
      setItems(current => [data as WorkItem, ...current]);
    } else {
      setItems(current => [{ ...payload, id: crypto.randomUUID() }, ...current]);
      setNotice('Preview mode: this item is only stored in this browser session.');
    }
    setNewTitle(''); setNewDescription(''); setModalOpen(false);
  }

  if (isSupabaseConfigured && !userEmail) {
    return <div className="auth-screen"><form className="auth-card" onSubmit={signIn}>
      <div className="brand-mark">S</div><p className="eyebrow">SURASA CREATIVE OS</p>
      <h1>{authMode === 'signin' ? 'Welcome back' : 'Create your workspace account'}</h1>
      <p className="muted">Secure access for the Head Designer workspace.</p>
      <label>Email<input type="email" required value={authEmail} onChange={e => setAuthEmail(e.target.value)} /></label>
      <label>Password<input type="password" minLength={8} required value={authPassword} onChange={e => setAuthPassword(e.target.value)} /></label>
      {authError && <p className="error">{authError}</p>}
      <button className="primary full">{authMode === 'signin' ? 'Sign in' : 'Create account'}</button>
      <button type="button" className="text-button" onClick={() => setAuthMode(authMode === 'signin' ? 'signup' : 'signin')}>{authMode === 'signin' ? 'Create the first account' : 'Back to sign in'}</button>
    </form></div>;
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">S</div><div><strong>SURASA</strong><span>CREATIVE OPERATIONS OS</span></div></div>
      <div className="nav-label">DAILY COMMAND</div>
      <nav>{navItems.map(item => <button key={item.id} className={view === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setView(item.id)}><item.icon size={17}/>{item.label}</button>)}</nav>
      <div className="nav-label section-label">CREATIVE DOMAINS</div>
      <div className="domain-list">{domains.map(item => <div className="domain-item" key={item.label}><item.icon size={15}/>{item.label}</div>)}</div>
      <div className="sidebar-bottom"><div className="avatar">HD</div><div className="profile-copy"><b>Head Designer</b><span>{userEmail ?? 'Preview workspace'}</span></div>{userEmail && <button className="icon-button" title="Sign out" onClick={signOut}><Settings2 size={15}/></button>}</div>
    </aside>

    <main className="main">
      <header className="topbar"><div><p className="eyebrow">SURASA LANKA · PERSONAL WORKSPACE</p><h1>{view === 'daily' ? 'Daily Command Center' : navItems.find(item => item.id === view)?.label}</h1></div>
        <div className="top-actions"><div className="search"><Search size={14}/><span>Search your workspace</span><kbd>⌘ K</kbd></div><button className="icon-button" title="Notifications"><Bell size={17}/></button><button className="primary" onClick={() => setModalOpen(true)}><Plus size={15}/> Quick capture</button></div>
      </header>

      {!isSupabaseConfigured && <div className="preview-banner"><span><Activity size={14}/> Preview mode — connect Supabase to enable secure sign-in and persistent data.</span><a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Open Supabase <ArrowUpRight size={12}/></a></div>}
      {notice && <button className="notice" onClick={() => setNotice('')}>{notice}<X size={13}/></button>}

      {view === 'daily' && <div className="page">
        <section className="welcome-row"><div><h2>Good day, Head Designer.</h2><p>Here is your workload. Focus on what matters next.</p></div><div className="date-label"><CalendarDays size={15}/> Sunday · 13 December 2026</div></section>
        <section className="stat-grid">
          <Stat icon={<CheckCircle2/>} label="Today's tasks" value={String(remaining).padStart(2, '0')} hint={`${completed} completed`} />
          <Stat icon={<FolderKanban/>} label="Active projects" value="08" hint="Management + self-initiated" />
          <Stat icon={<Clock3/>} label="Pending approvals" value="04" hint="Needs a decision" />
          <Stat icon={<CalendarDays/>} label="Upcoming events" value="02" hint="Next 7 days" />
        </section>
        <div className="content-grid">
          <div className="stack">
            <section className="panel"><PanelHeader title="Today's focus" subtitle="The work that deserves your attention first" action="Manage tasks" onAction={() => setView('projects')}/>
              <div className="task-list">{tasks.map(task => <TaskRow key={task.id} task={task} onToggle={() => toggleTask(task)}/>)}</div>
              {tasks.length === 0 && <Empty text="No tasks yet. Capture a task to get started."/>}
            </section>
            <section className="panel"><PanelHeader title="Quick capture" subtitle="Get work out of your head and into the system"/>
              <div className="capture-grid">
                <Capture icon={<ArrowDownRight/>} title="Management request" subtitle="Incoming work" onClick={() => { setNewSource('management'); setModalOpen(true); }}/>
                <Capture icon={<Lightbulb/>} title="My idea" subtitle="Self-initiated" onClick={() => { setNewSource('self_initiated'); setModalOpen(true); }}/>
                <Capture icon={<Megaphone/>} title="Campaign / promotion" subtitle="Plan a campaign" onClick={() => { setNewType('campaign'); setModalOpen(true); }}/>
                <Capture icon={<Target/>} title="Social / paid ad" subtitle="Content or advertising" onClick={() => { setNewType('social_media'); setModalOpen(true); }}/>
                <Capture icon={<Video/>} title="Video / motion" subtitle="Editing work" onClick={() => { setNewType('video'); setModalOpen(true); }}/>
                <Capture icon={<CalendarDays/>} title="Event" subtitle="Event planning" onClick={() => { setNewType('event'); setModalOpen(true); }}/>
              </div>
            </section>
          </div>
          <div className="stack">
            <section className="panel"><PanelHeader title="Work inbox" subtitle="Requests and ideas waiting for attention" action="View all" onAction={() => setView('inbox')}/>
              <div className="inbox-list">{items.slice(0, 4).map(item => <div className="inbox-row" key={item.id}><div className="inbox-symbol"><Inbox size={15}/></div><div className="inbox-copy"><b>{item.title}</b><span>{item.source === 'management' ? 'Management request' : 'Self-initiated idea'} · {item.work_type.replace('_', ' ')}</span></div><span className={`status ${item.status}`}>{statusLabels[item.status]}</span></div>)}</div>
              {items.length === 0 && <Empty text="Your inbox is clear."/>}
            </section>
            <section className="panel"><PanelHeader title="Daily timeline" subtitle="A realistic sequence for your day"/>
              <div className="timeline">
                <Timeline time="09:00" title="Finalize Ice Coffee label" detail="Packaging · print preflight" color="purple"/>
                <Timeline time="11:30" title="Prepare paid-ad creatives" detail="Advertising · 3 variations" color="cyan"/>
                <Timeline time="14:00" title="Year-End event key visual" detail="Event · concept and layout" color="orange"/>
                <Timeline time="15:30" title="Social content planning" detail="Captions and publishing plan" color="purple"/>
              </div>
            </section>
            <section className="panel workload"><div className="workload-top"><div><p className="eyebrow">WEEKLY CAPACITY</p><h3>64% planned</h3><span>Keep space for urgent requests.</span></div><div className="capacity-ring">64%</div></div><div className="progress"><span/></div></section>
          </div>
        </div>
      </div>}

      {view === 'inbox' && <div className="page"><PageIntro title="Work Inbox" subtitle="Management requests and your own initiatives in one queue." onCreate={() => setModalOpen(true)}/><div className="panel"><div className="inbox-list">{items.map(item => <div className="inbox-row large" key={item.id}><div className="inbox-symbol"><Inbox size={16}/></div><div className="inbox-copy"><b>{item.title}</b><span>{item.description || 'No additional notes'} · {item.source === 'management' ? 'Management' : 'Self-initiated'}</span></div><span className={`status ${item.status}`}>{statusLabels[item.status]}</span></div>)}</div>{items.length === 0 && <Empty text="No work items. Use Quick capture to add one."/>}</div></div>}

      {view === 'projects' && <div className="page"><PageIntro title="Projects & Tasks" subtitle="Create projects with forms that adapt to the work type." actionLabel="New project" onCreate={() => setProjectWizardOpen(true)}/><div className="stat-grid"><Stat icon={<FolderKanban/>} label="Active projects" value={String(projects.filter(project => !['completed','archived'].includes(project.status)).length).padStart(2,'0')} hint="Management + self-initiated"/><Stat icon={<CheckCircle2/>} label="Open tasks" value={String(remaining)} hint="From your current task list"/><Stat icon={<Clock3/>} label="Waiting" value="04" hint="Approval or external input"/><Stat icon={<Target/>} label="Completed today" value={String(completed)} hint="Keep the momentum"/></div><section className="panel"><PanelHeader title="Project register" subtitle="Each project keeps its own brief, selected products and deliverables."/><div className="project-register">{projects.length ? projects.map(project => <article className="project-register-row" key={project.id}><div><b>{project.title}</b><span>{project.project_type || 'General'} · {project.source === 'self_initiated' ? 'Self-initiated' : 'Management'} · Due {project.due_date || 'Not set'}</span></div><span className="project-status">{project.status.replace('_',' ')}</span></article>) : <Empty text="No saved projects yet. Create your first project using the dynamic builder."/>}</div></section><section className="panel"><PanelHeader title="Task register" subtitle="Mark tasks complete from the Daily Command Center or here."/><div className="task-list">{tasks.map(task => <TaskRow key={task.id} task={task} onToggle={() => toggleTask(task)}/>)}</div></section></div>}

      {view === 'planner' && <div className="page"><PageIntro title="Weekly Planner" subtitle="Plan deadlines, publishing dates, campaigns and events." onCreate={() => setModalOpen(true)}/><section className="panel"><PanelHeader title="This week" subtitle="A weekly overview — calendar persistence arrives in the next increment."/><div className="week-grid">{['SUN 13','MON 14','TUE 15','WED 16','THU 17','FRI 18','SAT 19'].map((day, index) => <div className={index === 0 ? 'week-day today' : 'week-day'} key={day}><b>{day}</b><span>{index === 1 ? 'Social post' : index === 3 ? 'Packaging deadline' : index === 5 ? 'Year-End event' : '—'}</span></div>)}</div></section></div>}
      {view === 'products' && <ProductLibrary />}
      <footer>SURASA CREATIVE OS · PHASE 01 FOUNDATION · {isSupabaseConfigured && userEmail ? 'CONNECTED WORKSPACE' : 'PREVIEW BUILD'}</footer>
    </main>

    {projectWizardOpen && <ProductProjectWizard onClose={() => setProjectWizardOpen(false)} onSave={createProject} />}
    {modalOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setModalOpen(false); }}><form className="modal" onSubmit={createWorkItem}>
      <div className="modal-heading"><div><p className="eyebrow">WORK INTAKE</p><h2>Capture new work</h2></div><button type="button" className="icon-button" onClick={() => setModalOpen(false)}><X size={17}/></button></div>
      <label>Title<input autoFocus required value={newTitle} onChange={event => setNewTitle(event.target.value)} placeholder="e.g. New Year promotional banner"/></label>
      <div className="form-row"><label>Source<select value={newSource} onChange={event => setNewSource(event.target.value as typeof newSource)}><option value="management">Management request</option><option value="self_initiated">Self-initiated idea</option></select></label>
      <label>Work type<select value={newType} onChange={event => setNewType(event.target.value as WorkType)}><option value="graphic_design">Graphic design</option><option value="campaign">Campaign / promotion</option><option value="social_media">Social media</option><option value="paid_ads">Paid ads</option><option value="video">Video / motion</option><option value="event">Event</option><option value="packaging">Packaging</option><option value="print">Print production</option><option value="corporate">Corporate design</option></select></label></div>
      <div className="form-row"><label>Priority<select value={newPriority} onChange={event => setNewPriority(event.target.value as Priority)}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label><label>Due date<input type="date" /></label></div>
      <label>Brief / notes<textarea value={newDescription} onChange={event => setNewDescription(event.target.value)} placeholder="Deliverables, dimensions, platform, deadline or context..."/></label>
      <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button className="primary"><Plus size={14}/> Add to inbox</button></div>
    </form></div>}
  </div>;
}

function Stat({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint: string }) {
  return <div className="stat-card"><div className="stat-heading"><span>{label}</span><span className="stat-icon">{icon}</span></div><strong>{value}</strong><small>{hint}</small></div>;
}
function PanelHeader({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return <div className="panel-header"><div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>{action && <button className="link-button" onClick={onAction}>{action}<ChevronRight size={13}/></button>}</div>;
}
function TaskRow({ task, onToggle }: { task: Task; onToggle: () => void }) {
  return <div className={task.status === 'done' ? 'task-row done' : 'task-row'}><button className="check-button" onClick={onToggle} aria-label="Toggle task">{task.status === 'done' ? <CheckCircle2 size={17}/> : <Circle size={17}/>}</button><div className="task-copy"><b>{task.title}</b><span>Personal task · {task.due_date || 'No due date'}</span></div><span className={`priority ${task.priority}`}>{task.priority}</span></div>;
}
function Capture({ icon, title, subtitle, onClick }: { icon: ReactNode; title: string; subtitle: string; onClick: () => void }) {
  return <button className="capture-card" onClick={onClick}><span className="capture-icon">{icon}</span><span><b>{title}</b><small>{subtitle}</small></span><Plus size={13} className="capture-plus"/></button>;
}
function Timeline({ time, title, detail, color }: { time: string; title: string; detail: string; color: string }) {
  return <div className="timeline-row"><time>{time}</time><div className={`timeline-content ${color}`}><b>{title}</b><span>{detail}</span></div></div>;
}
function PageIntro({ title, subtitle, onCreate, actionLabel = 'Quick capture' }: { title: string; subtitle: string; onCreate: () => void; actionLabel?: string }) {
  return <div className="page-intro"><div><h2>{title}</h2><p>{subtitle}</p></div><button className="primary" onClick={onCreate}><Plus size={14}/> {actionLabel}</button></div>;
}
function Empty({ text }: { text: string }) { return <div className="empty-state"><Sparkles size={20}/><p>{text}</p></div>; }

export default App;
