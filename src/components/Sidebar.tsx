import {
  LayoutDashboard,
  CheckSquare,
  CalendarDays,
  Inbox,
  FolderKanban,
  Bell,
  Sparkles,
  Settings,
  X,
  LogOut,
} from "lucide-react";
import type { AuthenticatedSession, WorkspaceId, WorkspaceView } from "../types";

interface SidebarProps {
  activeView: WorkspaceView;
  onNavigate: (view: WorkspaceView) => void;
  projectCount: number;
  openTaskCount: number;
  inboxPendingCount: number;
  unreadNotificationCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  session: AuthenticatedSession;
  workspaceId: WorkspaceId;
  onSwitchWorkspace: (workspaceId: WorkspaceId) => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: WorkspaceView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "tasks", label: "Tasks", icon: CheckSquare },
  { id: "planner", label: "Planner", icon: CalendarDays },
  { id: "inbox", label: "Work Inbox", icon: Inbox },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "activity", label: "Activity & Alerts", icon: Bell },
  { id: "ai_studio", label: "AI Studio", icon: Sparkles },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar({
  activeView,
  onNavigate,
  projectCount,
  openTaskCount,
  inboxPendingCount,
  unreadNotificationCount,
  mobileOpen,
  onCloseMobile,
  session,
  workspaceId,
  onSwitchWorkspace,
  onSignOut,
}: SidebarProps) {
  const effectiveActive = activeView === "project_detail" ? "projects" : activeView;

  const content = (
    <div className="flex h-full flex-col bg-[#0B132B] text-slate-100">
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-5">
        <div>
          <span className="block text-base font-semibold tracking-tight text-white whitespace-nowrap">
            Surasa Creative OS
          </span>
          <span className="mt-0.5 block text-xs text-slate-400 whitespace-nowrap">
            Surasa Lanka (Pvt) Ltd
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-indigo-400 lg:hidden"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Workspace Mode Switcher */}
      <div className="border-b border-white/10 px-4 py-3">
        <label htmlFor="workspace-switcher" className="block text-[11px] font-medium text-slate-400">
          Active Workspace
        </label>
        <select
          id="workspace-switcher"
          value={workspaceId}
          onChange={(e) => {
            onSwitchWorkspace(e.target.value as WorkspaceId);
            onCloseMobile();
          }}
          className="mt-1.5 w-full rounded-md border border-white/15 bg-white/8 px-2.5 py-1.5 text-xs font-medium text-white focus:border-indigo-400 focus:outline-none"
        >
          <option value="surasa-primary" className="bg-[#0B132B] text-white">
            Surasa Workspace (Shared)
          </option>
          <option value="surasa-demo" className="bg-[#0B132B] text-white">
            Demo Sandbox (Isolated)
          </option>
        </select>
      </div>

      <nav aria-label="Primary Workspace Navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = effectiveActive === item.id;

          let countBadge: number | null = null;
          let highlightBadge = false;
          if (item.id === "projects") countBadge = projectCount;
          if (item.id === "tasks") countBadge = openTaskCount;
          if (item.id === "inbox" && inboxPendingCount > 0) countBadge = inboxPendingCount;
          if (item.id === "activity" && unreadNotificationCount > 0) {
            countBadge = unreadNotificationCount;
            highlightBadge = true;
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? "page" : undefined}
              className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-400 ${
                isActive
                  ? "bg-indigo-600 text-white"
                  : "text-slate-300 hover:bg-white/8 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3 whitespace-nowrap">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              {countBadge !== null && (
                <span
                  aria-label={
                    item.id === "activity" ? `${countBadge} unread notifications` : undefined
                  }
                  className={
                    highlightBadge
                      ? "rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums text-slate-950"
                      : `text-xs font-mono tabular-nums ${
                          isActive ? "text-indigo-100" : "text-slate-400"
                        }`
                  }
                >
                  {countBadge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 px-5 py-4 text-xs leading-relaxed text-slate-400 space-y-2.5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium text-slate-200">{session.displayName}</span>
            <span className="font-mono uppercase text-[10px] text-indigo-300 shrink-0">
              {session.role}
            </span>
          </div>
          <p className="truncate font-mono text-[11px] text-slate-400">{session.email}</p>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-indigo-400"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:border-r lg:border-slate-900/20">
        <div className="sticky top-0 h-screen">{content}</div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace Navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-xl">{content}</div>
        </div>
      )}
    </>
  );
}
