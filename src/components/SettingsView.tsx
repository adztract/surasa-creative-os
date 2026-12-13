import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Download,
  FileUp,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  buildImportPreview,
  readLegacyBrowserBackupRaw,
  validateLegacyImportJson,
  type ImportPreviewItem,
} from "../services/legacyImport";
import {
  actorFromSession,
  importProjectsToWorkspace,
  removeWorkspaceMember,
  revokeWorkspaceMember,
  seedIsolatedDemoWorkspace,
  subscribeToWorkspaceMembers,
  syncPrimaryRosterFromMembers,
  upsertWorkspaceMember,
} from "../services/workspaceDb";
import {
  MEMBER_ROLES,
  type AuthenticatedSession,
  type MemberRole,
  type Project,
  type RosterEntry,
  type WorkspaceId,
  type WorkspaceMember,
} from "../types";

interface SettingsViewProps {
  projects: Project[];
  primaryProjects: Project[];
  roster: RosterEntry[];
  session: AuthenticatedSession;
  workspaceId: WorkspaceId;
  onSwitchWorkspace: (workspaceId: WorkspaceId) => void;
}

export function SettingsView({
  projects,
  primaryProjects,
  roster,
  session,
  workspaceId,
  onSwitchWorkspace,
}: SettingsViewProps) {
  const isOwner = session.role === "owner";
  const actor = actorFromSession(session);

  const [aiStatus, setAiStatus] = useState<"checking" | "ready" | "unconfigured" | "unreachable">(
    "checking"
  );

  // Owner-only membership state
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [memberEmail, setMemberEmail] = useState("");
  const [memberDisplayName, setMemberDisplayName] = useState("");
  const [memberRole, setMemberRole] = useState<MemberRole>("editor");
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberError, setMemberError] = useState("");
  const [memberNotice, setMemberNotice] = useState("");

  // Owner-only legacy JSON migration state
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importPreview, setImportPreview] = useState<ImportPreviewItem[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<string>("");
  const [legacyStatusNote, setLegacyStatusNote] = useState<string>("");

  // Owner-only isolated demo sandbox state
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoNotice, setDemoNotice] = useState("");
  const [demoError, setDemoError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then(async (res) => {
        if (!res.ok) throw new Error("Health check failed");
        return (await res.json()) as { aiConfigured?: boolean };
      })
      .then((data) => {
        if (!active) return;
        setAiStatus(data.aiConfigured ? "ready" : "unconfigured");
      })
      .catch(() => {
        if (!active) return;
        setAiStatus("unreachable");
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isOwner) {
      setMembers([]);
      return;
    }
    const unsub = subscribeToWorkspaceMembers(
      (list) => setMembers(list),
      (err) => {
        setMemberError(
          err instanceof Error ? err.message : "Unable to load workspace members."
        );
      }
    );
    return unsub;
  }, [isOwner]);

  useEffect(() => {
    if (!isOwner || members.length === 0) return;
    syncPrimaryRosterFromMembers(members, roster);
  }, [isOwner, members, roster]);

  const activeOwnerCount = members.filter(
    (m) => m.role === "owner" && m.status === "active"
  ).length;

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(projects, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `surasa-creative-os-${workspaceId}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleAddOrUpdateMember = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOwner || memberBusy) return;
    setMemberError("");
    setMemberNotice("");
    setMemberBusy(true);
    try {
      await upsertWorkspaceMember(
        {
          email: memberEmail,
          displayName: memberDisplayName,
          role: memberRole,
        },
        actor
      );
      setMemberNotice(`Saved membership for ${memberEmail.trim().toLowerCase()} (${memberRole}).`);
      setMemberEmail("");
      setMemberDisplayName("");
      setMemberRole("editor");
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : "Failed to save member.");
    } finally {
      setMemberBusy(false);
    }
  };

  const handleChangeMemberRole = async (member: WorkspaceMember, nextRole: MemberRole) => {
    if (!isOwner || memberBusy) return;
    setMemberError("");
    setMemberNotice("");
    setMemberBusy(true);
    try {
      await upsertWorkspaceMember(
        {
          email: member.email,
          displayName: member.displayName,
          role: nextRole,
        },
        actor
      );
      setMemberNotice(`Updated ${member.email} to ${nextRole}.`);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : "Failed to update role.");
    } finally {
      setMemberBusy(false);
    }
  };

  const handleRevokeMember = async (member: WorkspaceMember) => {
    if (!isOwner || memberBusy) return;
    setMemberError("");
    setMemberNotice("");
    setMemberBusy(true);
    try {
      await revokeWorkspaceMember(member.email, actor);
      setMemberNotice(`Revoked access for ${member.email}.`);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : "Failed to revoke member.");
    } finally {
      setMemberBusy(false);
    }
  };

  const handleReactivateMember = async (member: WorkspaceMember) => {
    if (!isOwner || memberBusy) return;
    setMemberError("");
    setMemberNotice("");
    setMemberBusy(true);
    try {
      await upsertWorkspaceMember(
        {
          email: member.email,
          displayName: member.displayName,
          role: member.role,
        },
        actor
      );
      setMemberNotice(`Reactivated ${member.email} as ${member.role}.`);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : "Failed to reactivate member.");
    } finally {
      setMemberBusy(false);
    }
  };

  const handleRemoveMember = async (member: WorkspaceMember) => {
    if (!isOwner || memberBusy) return;
    setMemberError("");
    setMemberNotice("");
    setMemberBusy(true);
    try {
      await removeWorkspaceMember(member.email);
      setMemberNotice(`Removed ${member.email} from membership list.`);
    } catch (err) {
      setMemberError(err instanceof Error ? err.message : "Failed to remove member.");
    } finally {
      setMemberBusy(false);
    }
  };

  const processRawImportJson = (rawText: string) => {
    setImportErrors([]);
    setImportResult("");
    setLegacyStatusNote("");
    const validated = validateLegacyImportJson(rawText);
    if (validated.errors.length > 0 && validated.projects.length === 0) {
      setImportErrors(validated.errors);
      setImportPreview([]);
      return;
    }
    setImportErrors(validated.errors);
    setImportPreview(buildImportPreview(validated.projects, primaryProjects));
  };

  const handleJsonFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImportErrors(["File exceeds 2 MB limit."]);
      setImportPreview([]);
      return;
    }
    const text = await file.text();
    processRawImportJson(text);
    event.target.value = "";
  };

  const handleInspectLegacyBrowser = () => {
    const raw = readLegacyBrowserBackupRaw();
    if (!raw) {
      setImportErrors([]);
      setImportPreview([]);
      setLegacyStatusNote("No legacy browser-local Surasa records found on this browser.");
      return;
    }
    processRawImportJson(raw);
  };

  const handleTogglePreviewAction = (projectId: string, action: ImportPreviewItem["action"]) => {
    setImportPreview((prev) =>
      prev.map((item) => (item.project.id === projectId ? { ...item, action } : item))
    );
  };

  const handleExecuteImport = async () => {
    if (!isOwner || importBusy || importPreview.length === 0) return;
    setImportBusy(true);
    setImportResult("");
    setImportErrors([]);
    try {
      const result = await importProjectsToWorkspace("surasa-primary", importPreview, actor);
      setImportResult(
        `Import complete: ${result.created} created, ${result.updated} updated, ${result.skipped} skipped.`
      );
      setImportPreview([]);
    } catch (err) {
      setImportErrors([err instanceof Error ? err.message : "Failed to import projects."]);
    } finally {
      setImportBusy(false);
    }
  };

  const handleSeedDemoSandbox = async () => {
    if (!isOwner || demoBusy) return;
    setDemoBusy(true);
    setDemoNotice("");
    setDemoError("");
    try {
      await seedIsolatedDemoWorkspace(actor);
      setDemoNotice("Seeded 3 sample projects into the isolated Demo Sandbox.");
      onSwitchWorkspace("surasa-demo");
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : "Failed to seed demo sandbox.");
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="border-b border-[#E5E1D8] pb-6">
        <p className="text-xs font-medium text-slate-500">Workspace Configuration & Access</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Settings & Security
        </h1>
      </div>

      {/* Shared Storage & Backup */}
      <section
        aria-labelledby="shared-data-heading"
        className="rounded-lg border border-[#E5E1D8] bg-white p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="shared-data-heading" className="text-sm font-semibold text-slate-900">
            Shared Firestore Workspace
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Verified Google Sign-In Active</span>
          </span>
        </div>

        <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
          <p>
            Signed in as <span className="font-medium text-slate-900">{session.displayName}</span> (
            <span className="font-mono text-xs">{session.email}</span>) with{" "}
            <span className="font-mono text-xs uppercase text-indigo-700">{session.role}</span>{" "}
            access.
          </p>
          <p className="font-mono text-xs tabular-nums text-slate-500">
            Active workspace: {workspaceId} · {projects.length} shared record
            {projects.length === 1 ? "" : "s"}.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#EFECE4] pt-4">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON Backup</span>
          </button>
        </div>
      </section>

      {/* Owner-Only Team Membership Management */}
      {isOwner && (
        <section
          aria-labelledby="members-heading"
          className="rounded-lg border border-[#E5E1D8] bg-white p-5 space-y-5"
        >
          <div>
            <h2 id="members-heading" className="text-sm font-semibold text-slate-900">
              Team Membership & Roles (Owner Only)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Add or revoke exact verified Google email addresses. The sole active owner is protected against accidental demotion or removal.
            </p>
          </div>

          <form onSubmit={handleAddOrUpdateMember} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="member-email-input" className="block text-xs font-medium text-slate-700">
                Verified Google Email
              </label>
              <input
                id="member-email-input"
                type="email"
                required
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="teammate@surasa.lk"
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="member-name-input" className="block text-xs font-medium text-slate-700">
                Display Name
              </label>
              <input
                id="member-name-input"
                type="text"
                value={memberDisplayName}
                onChange={(e) => setMemberDisplayName(e.target.value)}
                placeholder="Designer Name"
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="member-role-select" className="block text-xs font-medium text-slate-700">
                Role
              </label>
              <select
                id="member-role-select"
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as MemberRole)}
                className="mt-1 w-full rounded-md border border-[#D6D2C9] bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600"
              >
                {MEMBER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={memberBusy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-indigo-600 whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Member</span>
              </button>
            </div>
          </form>

          {memberError && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
            >
              {memberError}
            </div>
          )}

          {memberNotice && (
            <div
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800"
            >
              {memberNotice}
            </div>
          )}

          <div className="overflow-x-auto border-t border-[#EFECE4] pt-4">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E7E4DC] bg-[#FAF8F5] text-slate-600">
                  <th scope="col" className="py-2 pl-3 pr-2 font-medium">
                    Member
                  </th>
                  <th scope="col" className="px-2 py-2 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-2 py-2 font-medium">
                    Role
                  </th>
                  <th scope="col" className="py-2 pl-2 pr-3 text-right font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {members.map((member) => {
                  const isSoleOwner =
                    member.role === "owner" &&
                    member.status === "active" &&
                    activeOwnerCount <= 1;
                  return (
                    <tr key={member.email}>
                      <td className="py-2.5 pl-3 pr-2">
                        <div className="font-medium text-slate-900">{member.displayName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{member.email}</div>
                      </td>
                      <td className="px-2 py-2.5">
                        <span
                          className={
                            member.status === "active"
                              ? "font-medium text-emerald-800"
                              : "font-medium text-red-700"
                          }
                        >
                          {member.status}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <label htmlFor={`role-${member.email}`} className="sr-only">
                          Role for {member.email}
                        </label>
                        <select
                          id={`role-${member.email}`}
                          value={member.role}
                          disabled={memberBusy || isSoleOwner}
                          onChange={(e) =>
                            handleChangeMemberRole(member, e.target.value as MemberRole)
                          }
                          className="rounded border border-[#D6D2C9] bg-white px-2 py-1 text-xs text-slate-800 disabled:bg-slate-50 disabled:text-slate-500"
                        >
                          {MEMBER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pl-2 pr-3 text-right space-x-2 whitespace-nowrap">
                        {member.status === "active" ? (
                          <button
                            type="button"
                            disabled={memberBusy || isSoleOwner}
                            onClick={() => handleRevokeMember(member)}
                            title={
                              isSoleOwner
                                ? "Sole active owner cannot be revoked"
                                : "Revoke workspace access"
                            }
                            className="rounded border border-[#D6D2C9] bg-white px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Revoke
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={memberBusy}
                            onClick={() => handleReactivateMember(member)}
                            className="rounded border border-[#D6D2C9] bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            Restore
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={memberBusy || isSoleOwner}
                          onClick={() => handleRemoveMember(member)}
                          aria-label={`Remove ${member.email}`}
                          title={
                            isSoleOwner ? "Sole active owner cannot be removed" : "Remove member"
                          }
                          className="inline-flex items-center rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Owner-Only Legacy JSON Migration / Import */}
      {isOwner && (
        <section
          aria-labelledby="migration-heading"
          className="rounded-lg border border-[#E5E1D8] bg-white p-5 space-y-4"
        >
          <div>
            <h2 id="migration-heading" className="text-sm font-semibold text-slate-900">
              Legacy Backup Migration & JSON Import (Owner Only)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Import a JSON backup exported from the previous browser-only MVP into the shared{" "}
              <code className="font-mono">surasa-primary</code> workspace. Records are validated, previewed for ID/title collisions, and skipped by default to avoid accidental overwrites.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-within:outline-2 focus-within:outline-indigo-600">
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload Legacy JSON File</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleJsonFileUpload}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={handleInspectLegacyBrowser}
              className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span>Inspect Legacy Browser Storage</span>
            </button>
          </div>

          {legacyStatusNote && (
            <p role="status" className="text-xs text-slate-600">
              {legacyStatusNote}
            </p>
          )}

          {importErrors.length > 0 && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 space-y-1"
            >
              {importErrors.map((err, i) => (
                <p key={i}>{err}</p>
              ))}
            </div>
          )}

          {importResult && (
            <div
              role="status"
              className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
            >
              {importResult}
            </div>
          )}

          {importPreview.length > 0 && (
            <div className="space-y-3 border-t border-[#EFECE4] pt-4">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E7E4DC] bg-[#FAF8F5] text-slate-600">
                      <th scope="col" className="py-2 pl-3 pr-2 font-medium">
                        Project & ID
                      </th>
                      <th scope="col" className="px-2 py-2 font-medium">
                        Collision Check
                      </th>
                      <th scope="col" className="py-2 pl-2 pr-3 text-right font-medium">
                        Import Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {importPreview.map((item) => (
                      <tr key={item.project.id}>
                        <td className="py-2.5 pl-3 pr-2">
                          <div className="font-medium text-slate-900">{item.project.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {item.project.id} · {item.project.campaignBrand}
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          {item.status === "new" && (
                            <span className="font-medium text-emerald-800">New record</span>
                          )}
                          {item.status === "id_collision" && (
                            <span className="font-medium text-amber-800">
                              ID collision with existing record
                            </span>
                          )}
                          {item.status === "title_collision" && (
                            <span className="font-medium text-amber-800">
                              Title/Brand matches existing ({item.existingProject?.id})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pl-2 pr-3 text-right">
                          <select
                            aria-label={`Import action for ${item.project.name}`}
                            value={item.action}
                            onChange={(e) =>
                              handleTogglePreviewAction(
                                item.project.id,
                                e.target.value as ImportPreviewItem["action"]
                              )
                            }
                            className="rounded border border-[#D6D2C9] bg-white px-2 py-1 text-xs text-slate-800"
                          >
                            <option value="skip">Skip</option>
                            <option value="overwrite">
                              {item.status === "new" ? "Create" : "Update existing"}
                            </option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setImportPreview([])}
                  className="rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel Preview
                </button>
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={handleExecuteImport}
                  className="rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {importBusy ? "Importing..." : "Import Selected Records"}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Isolated Demo Sandbox */}
      <section
        aria-labelledby="demo-sandbox-heading"
        className="rounded-lg border border-[#E5E1D8] bg-white p-5 space-y-3"
      >
        <h2 id="demo-sandbox-heading" className="text-sm font-semibold text-slate-900">
          Isolated Demo Sandbox
        </h2>
        <p className="text-xs leading-relaxed text-slate-600">
          Demo sample records (including Pearly Feeds Ice Coffee) never auto-seed the live{" "}
          <code className="font-mono">surasa-primary</code> workspace. Use the isolated{" "}
          <code className="font-mono">surasa-demo</code> workspace to explore or test sample campaigns safely.
        </p>

        {demoError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
          >
            {demoError}
          </div>
        )}

        {demoNotice && (
          <div
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800"
          >
            {demoNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() =>
              onSwitchWorkspace(
                workspaceId === "surasa-primary" ? "surasa-demo" : "surasa-primary"
              )
            }
            className="rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
          >
            {workspaceId === "surasa-primary"
              ? "Switch to Demo Sandbox"
              : "Return to Surasa Workspace"}
          </button>

          {isOwner && (
            <button
              type="button"
              disabled={demoBusy}
              onClick={handleSeedDemoSandbox}
              className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {demoBusy ? "Seeding Demo Sandbox..." : "Seed / Reset Demo Sandbox (3 Samples)"}
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Server AI Connection Info */}
      <section
        aria-labelledby="ai-service-heading"
        className="rounded-lg border border-[#E5E1D8] bg-white p-5"
      >
        <h2 id="ai-service-heading" className="text-sm font-semibold text-slate-900">
          Server-Side Gemini AI Integration
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          AI Studio routes prompts through the Node server endpoint (
          <code className="font-mono text-xs text-slate-800">/api/ai/generate</code>) with server-verified Google ID token and active Editor/Owner membership checks.
        </p>
        <p className="mt-3 text-xs font-medium text-slate-700">
          Server AI Status:{" "}
          <span className="font-mono">
            {aiStatus === "checking" && "Checking server..."}
            {aiStatus === "ready" && "Configured (server key active)"}
            {aiStatus === "unconfigured" && "Awaiting GEMINI_API_KEY in Settings > Secrets"}
            {aiStatus === "unreachable" && "Server health check unavailable"}
          </span>
        </p>
      </section>
    </div>
  );
}
