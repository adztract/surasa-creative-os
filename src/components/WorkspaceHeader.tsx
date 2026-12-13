import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bell, CheckSquare, FolderKanban, Menu, Search, X } from "lucide-react";
import type { Project, WorkspaceTask } from "../types";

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
