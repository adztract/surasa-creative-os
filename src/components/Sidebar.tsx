import { useEffect, useRef, useState } from "react";
import {
  ArrowRight, Bell, CalendarDays, CheckSquare, ChevronDown, FileCheck2, FolderKanban, Inbox, Layers, Menu, Search,
  LayoutDashboard, LogOut, PanelLeftClose, PanelLeftOpen, Settings, Sparkles, X,
} from "lucide-react";
import type { AuthenticatedSession, Project, WorkspaceId, WorkspaceTask, WorkspaceView } from "../types";

interface SidebarProps {
  activeView: WorkspaceView;
  onNavigate: (view: WorkspaceView) => void;
  projectCount: number;
  openTaskCount: number;
  inboxPendingCount: number;
  creativeCount: number;
  pendingApprovalCount: number;
  unreadNotificationCount: number;
  memberCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  session: AuthenticatedSession;
  workspaceId: WorkspaceId;
  onSwitchWorkspace: (workspaceId: WorkspaceId) => void;
  onSignOut: () => void;
}

const groups: { label: string; items: { id: WorkspaceView; label: string; icon: typeof LayoutDashboard }[] }[] = [
  { label: "Overview", items: [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "tasks", label: "Tasks", icon: CheckSquare },
    { id: "planner", label: "Planner", icon: CalendarDays },
  ] },
  { label: "Production", items: [
    { id: "inbox", label: "Work Inbox", icon: Inbox },
    { id: "projects", label: "Projects", icon: FolderKanban },
    { id: "creative_work", label: "Creative Work", icon: Layers },
    { id: "production", label: "Print & Approvals", icon: FileCheck2 },
    { id: "ai_studio", label: "AI Studio", icon: Sparkles },
  ] },
  { label: "Workspace", items: [
    { id: "activity", label: "Activity & alerts", icon: Bell },
    { id: "settings", label: "Settings", icon: Settings },
  ] },
];

export function Sidebar({
  activeView, onNavigate, projectCount, openTaskCount, inboxPendingCount, unreadNotificationCount,
  creativeCount, pendingApprovalCount, memberCount, mobileOpen, onCloseMobile, collapsed, onToggleCollapsed, session, workspaceId,
  onSwitchWorkspace, onSignOut,
}: SidebarProps) {
  const mobile = useRef<HTMLDialogElement>(null);
  const effectiveActive = activeView === "project_detail" ? "projects" : activeView;
  const initials = session.displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const counts: Partial<Record<WorkspaceView, number>> = {
    tasks: openTaskCount, inbox: inboxPendingCount, projects: projectCount, activity: unreadNotificationCount,
    creative_work: creativeCount, production: pendingApprovalCount,
  };

  useEffect(() => {
    const dialog = mobile.current;
    if (!dialog) return;
    if (!mobileOpen) {
      if (dialog.open) dialog.close();
      return;
    }
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => {
      if (desktop.matches) onCloseMobile();
    };
    if (desktop.matches) {
      closeOnDesktop();
      return;
    }
    if (!dialog.open) dialog.showModal();
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [mobileOpen, onCloseMobile]);

  function sidebarContent(small: boolean, isMobile: boolean) {
    const ToggleIcon = small ? PanelLeftOpen : PanelLeftClose;
    return (
      <div className={`workspace-sidebar-content${small ? " is-collapsed" : ""}`}>
        <div className="workspace-brand">
          <span className="workspace-brand-mark" aria-hidden="true"><i /><i /><i /></span>
          <div className="workspace-sidebar-label"><strong>Surasa Creative OS</strong><small>Creative operations</small></div>
          <button type="button" className="workspace-sidebar-toggle"
            onClick={isMobile ? onCloseMobile : onToggleCollapsed}
            aria-label={isMobile ? "Close sidebar" : small ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={isMobile ? undefined : !small}>
            {isMobile ? <X size={17} aria-hidden="true" /> : <ToggleIcon size={17} aria-hidden="true" />}
          </button>
        </div>

        {!small && (
          <label className="workspace-switcher">
            <span className="workspace-eyebrow">Active workspace</span>
            <span className="workspace-switcher-row">
              <span className="workspace-switcher-mark" aria-hidden="true">{workspaceId === "surasa-demo" ? "D" : "S"}</span>
              <span>
                <select aria-label="Active workspace" value={workspaceId} onChange={(event) => {
                  onSwitchWorkspace(event.target.value as WorkspaceId);
                  if (isMobile) onCloseMobile();
                }}>
                  <option value="surasa-primary">Surasa Shared</option>
                  <option value="surasa-demo">Demo Sandbox</option>
                </select>
                <small>{workspaceId === "surasa-demo" ? "Isolated workspace" : `${memberCount} ${memberCount === 1 ? "member" : "members"}`}</small>
              </span>
              <ChevronDown size={15} aria-hidden="true" />
            </span>
          </label>
        )}

        <nav aria-label="Workspace navigation" className="workspace-navigation">
          {groups.map((group) => (
            <div className="workspace-nav-group" key={group.label}>
              <p className="workspace-eyebrow workspace-sidebar-label">{group.label}</p>
              {group.items.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" aria-label={small ? label : undefined} title={small ? label : undefined}
                  aria-current={effectiveActive === id ? "page" : undefined}
                  onClick={() => { onNavigate(id); if (isMobile) onCloseMobile(); }}>
                  <Icon size={18} aria-hidden="true" />
                  <span className="workspace-sidebar-label">{label}</span>
                  {!!counts[id] && <span className={`workspace-nav-count ${id === "activity" ? "is-alert" : ""}`}>{counts[id]}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="workspace-account">
          <span className="workspace-account-avatar" aria-hidden="true">{initials || "S"}</span>
          <span className="workspace-sidebar-label"><strong title={session.email}>{session.displayName || session.email}</strong><small>Workspace {session.role}</small></span>
          <button type="button" aria-label="Sign out" title="Sign out" onClick={onSignOut}>
            <LogOut size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <aside className={`workspace-sidebar${collapsed ? " is-collapsed" : ""}`}>{sidebarContent(collapsed, false)}</aside>
      <dialog className="workspace-mobile-sidebar" ref={mobile} aria-label="Workspace navigation"
        onCancel={onCloseMobile} onClick={(event) => { if (event.target === event.currentTarget) onCloseMobile(); }}>
        {mobileOpen && sidebarContent(false, true)}
      </dialog>
    </>
  );
}

interface WorkspaceHeaderProps {
  projects: Project[];
  tasks: WorkspaceTask[];
  unreadCount: number;
  syncState: "syncing" | "ready" | "error";
  onOpenMenu: () => void;
  onOpenActivity: () => void;
  onOpenProject: (id: string) => void;
  onOpenTask: (id: string) => void;
}

export function WorkspaceHeader({
  projects, tasks, unreadCount, syncState, onOpenMenu, onOpenActivity, onOpenProject, onOpenTask,
}: WorkspaceHeaderProps) {
  const search = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const key = query.trim().toLowerCase();
  const matches = key ? [
    ...projects.filter((p) => `${p.name} ${p.campaignBrand} ${p.deliverableType}`.toLowerCase().includes(key)).slice(0, 5)
      .map((p) => ({ id: p.id, name: p.name, label: p.deliverableType, Icon: FolderKanban, open: onOpenProject })),
    ...tasks.filter((t) => !t.archived && `${t.title} ${t.projectName} ${t.assigneeName}`.toLowerCase().includes(key)).slice(0, 5)
      .map((t) => ({ id: t.id, name: t.title, label: t.projectName || "Task", Icon: CheckSquare, open: onOpenTask })),
  ] : [];

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        if (document.querySelector("dialog[open], [role=dialog][aria-modal=true]")) return;
        event.preventDefault();
        search.current?.showModal();
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const syncLabels = { ready: "Workspace synced", syncing: "Syncing workspace…", error: "Sync issue" };

  return (
    <header className="workspace-topbar">
      <button type="button" className="workspace-icon-button workspace-mobile-toggle" onClick={onOpenMenu} aria-label="Open sidebar">
        <Menu size={20} aria-hidden="true" />
      </button>
      <button type="button" className="workspace-search-trigger" onClick={() => search.current?.showModal()}>
        <Search size={19} aria-hidden="true" /><span>Search projects and tasks…</span><kbd aria-hidden="true">⌘ / Ctrl K</kbd>
      </button>
      <span className={`workspace-sync is-${syncState}`} role="status"><i className="workspace-status-dot" aria-hidden="true" />{syncLabels[syncState]}</span>
      <button type="button" className="workspace-icon-button workspace-notifications" onClick={onOpenActivity}
        aria-label={`Open activity and notifications (${unreadCount} unread)`}>
        <Bell size={20} aria-hidden="true" />{!!unreadCount && <i className="workspace-status-dot" aria-hidden="true" />}
      </button>

      <dialog className="workspace-search-dialog" ref={search} aria-label="Search projects and tasks" onClose={() => setQuery("")}>
        <div className="workspace-search-field">
          <Search size={19} aria-hidden="true" />
          <input type="search" autoFocus value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label="Search projects and tasks" placeholder="Search projects and tasks…" />
          <button type="button" className="workspace-icon-button" onClick={() => search.current?.close()} aria-label="Close search"><X size={17} aria-hidden="true" /></button>
        </div>
        {key && (matches.length ? (
          <ul className="workspace-search-results">
            {matches.map(({ id, name, label, Icon, open }) => (
              <li key={`${Icon === FolderKanban ? "project" : "task"}-${id}`}>
                <button type="button" onClick={() => { search.current?.close(); open(id); }}>
                  <Icon size={17} aria-hidden="true" /><span>{name}<small>{label}</small></span><ArrowRight size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="workspace-empty" role="status">No matching projects or tasks.</p>)}
      </dialog>
    </header>
  );
}
