import { useMemo, useState } from "react";
import { ArrowRight, Bell, Check, History, Info } from "lucide-react";
import type { ActivityEvent, WorkspaceNotification } from "../types";
import { formatTimestamp } from "./StageText";

interface ActivityNotificationsViewProps {
  notifications: WorkspaceNotification[];
  activityEvents: ActivityEvent[];
  unreadCount: number;
  onMarkNotificationRead: (notificationId: string, read: boolean) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenTask: (taskId: string) => void;
  onOpenProject: (projectId: string) => void;
  onOpenInbox: () => void;
}

const NOTIF_TYPE_LABELS: Record<WorkspaceNotification["type"], string> = {
  assignment: "Assignment",
  reassignment: "Reassignment",
  due_soon: "Due Soon",
  overdue: "Overdue",
};

export function ActivityNotificationsView({
  notifications,
  activityEvents,
  unreadCount,
  onMarkNotificationRead,
  onMarkAllRead,
  onOpenTask,
  onOpenProject,
  onOpenInbox,
}: ActivityNotificationsViewProps) {
  const [notifFilter, setNotifFilter] = useState<"all" | "unread">("all");
  const [activityFilter, setActivityFilter] = useState<"all" | "task" | "project" | "inbox">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [opError, setOpError] = useState("");

  const visibleNotifications = useMemo(() => {
    if (notifFilter === "unread") {
      return notifications.filter((n) => !n.read);
    }
    return notifications;
  }, [notifications, notifFilter]);

  const visibleActivity = useMemo(() => {
    if (activityFilter === "all") return activityEvents;
    return activityEvents.filter((ev) => ev.entityType === activityFilter);
  }, [activityEvents, activityFilter]);

  const handleToggleRead = async (n: WorkspaceNotification) => {
    if (busyId) return;
    setOpError("");
    setBusyId(n.id);
    try {
      await onMarkNotificationRead(n.id, !n.read);
    } catch (err) {
      setOpError(err instanceof Error ? err.message : "Could not update notification.");
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
    if (busyId || unreadCount === 0) return;
    setOpError("");
    setBusyId("all");
    try {
      await onMarkAllRead();
    } catch (err) {
      setOpError(err instanceof Error ? err.message : "Could not mark all notifications read.");
    } finally {
      setBusyId(null);
    }
  };

  const handleNotificationJump = async (n: WorkspaceNotification) => {
    if (!n.read) {
      onMarkNotificationRead(n.id, true).catch(() => {});
    }
    if (n.targetType === "task") {
      onOpenTask(n.targetId);
    } else {
      onOpenProject(n.targetId);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5E1D8] pb-6">
        <p className="text-xs font-medium text-slate-500">
          Private Alerts & Shared Audit Trail
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Activity & Notifications
        </h1>
      </div>

      {opError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {opError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Private In-App Notifications */}
        <section
          aria-labelledby="notifications-heading"
          className="rounded-lg border border-[#E5E1D8] bg-white lg:col-span-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] px-5 py-4">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              <h2 id="notifications-heading" className="text-sm font-semibold text-slate-900">
                My Notifications ({unreadCount} unread)
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Filter notifications"
                value={notifFilter}
                onChange={(e) => setNotifFilter(e.target.value as "all" | "unread")}
                className="rounded border border-[#D6D2C9] bg-white px-2 py-1 text-xs text-slate-800"
              >
                <option value="all">All ({notifications.length})</option>
                <option value="unread">Unread ({unreadCount})</option>
              </select>

              <button
                type="button"
                disabled={unreadCount === 0 || busyId === "all"}
                onClick={handleMarkAll}
                className="inline-flex items-center gap-1 rounded border border-[#D6D2C9] bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            </div>
          </div>

          <div className="border-b border-[#EFECE4] bg-[#FAF8F5] px-5 py-2.5 text-xs text-slate-600 flex items-start gap-2">
            <Info className="h-3.5 w-3.5 shrink-0 text-indigo-600 mt-0.5" aria-hidden="true" />
            <span>
              In-app notifications are strictly private to your account. Due-soon and overdue task reminders are computed on app open (Asia/Colombo calendar) with deduplication; no external emails or push alerts are sent.
            </span>
          </div>

          {visibleNotifications.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                {notifFilter === "unread" ? "All caught up" : "No notifications yet"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Task assignments, reassignments, and app-open due/overdue alerts appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EFECE4]">
              {visibleNotifications.map((n) => (
                <li
                  key={n.id}
                  className={`px-5 py-3.5 transition-colors ${
                    n.read ? "bg-white" : "bg-indigo-50/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {!n.read && (
                          <span
                            className="h-2 w-2 rounded-full bg-indigo-600 shrink-0"
                            aria-label="Unread"
                          />
                        )}
                        <span
                          className={`font-semibold ${
                            n.type === "overdue"
                              ? "text-red-700"
                              : n.type === "due_soon"
                                ? "text-amber-800"
                                : "text-indigo-800"
                          }`}
                        >
                          {NOTIF_TYPE_LABELS[n.type]}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatTimestamp(n.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-slate-900">{n.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleNotificationJump(n)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
                      >
                        <span>{n.targetType === "task" ? "Open Task" : "Open Project"}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === n.id}
                        onClick={() => handleToggleRead(n)}
                        className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                      >
                        {n.read ? "Mark unread" : "Mark read"}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Right: Workspace-Wide Activity History */}
        <section
          aria-labelledby="activity-heading"
          className="rounded-lg border border-[#E5E1D8] bg-white lg:col-span-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] px-5 py-4">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-slate-700" aria-hidden="true" />
              <h2 id="activity-heading" className="text-sm font-semibold text-slate-900">
                Workspace Activity History
              </h2>
            </div>

            <select
              aria-label="Filter workspace activity"
              value={activityFilter}
              onChange={(e) =>
                setActivityFilter(e.target.value as "all" | "task" | "project" | "inbox")
              }
              className="rounded border border-[#D6D2C9] bg-white px-2 py-1 text-xs text-slate-800"
            >
              <option value="all">All Activity</option>
              <option value="task">Tasks</option>
              <option value="project">Projects & Reviews</option>
              <option value="inbox">Work Inbox</option>
            </select>
          </div>

          {visibleActivity.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800">No workspace activity logged yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Task updates, inbox triage/conversions, and project changes appear here chronologically.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EFECE4]">
              {visibleActivity.map((ev) => (
                <li key={ev.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-medium text-slate-900">{ev.actorName}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-[11px] uppercase text-slate-500">
                          {ev.entityType}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {formatTimestamp(ev.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700">
                        {ev.summary}
                      </p>
                    </div>

                    <div className="shrink-0">
                      {ev.entityType === "task" && (
                        <button
                          type="button"
                          onClick={() => onOpenTask(ev.entityId)}
                          className="text-xs font-medium text-indigo-700 hover:underline"
                        >
                          View Task
                        </button>
                      )}
                      {ev.entityType === "project" && ev.eventType !== "project_deleted" && (
                        <button
                          type="button"
                          onClick={() => onOpenProject(ev.entityId)}
                          className="text-xs font-medium text-indigo-700 hover:underline"
                        >
                          View Project
                        </button>
                      )}
                      {ev.entityType === "inbox" && (
                        <button
                          type="button"
                          onClick={() =>
                            ev.projectId ? onOpenProject(ev.projectId) : onOpenInbox()
                          }
                          className="text-xs font-medium text-indigo-700 hover:underline"
                        >
                          {ev.projectId ? "View Project" : "Open Inbox"}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
