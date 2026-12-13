import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2, Menu, RefreshCw } from "lucide-react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { AIStudioView } from "./components/AIStudioView";
import { AuthGateView, type AuthGateStatus } from "./components/AuthGateView";
import { DashboardView } from "./components/DashboardView";
import { ProjectDetailView } from "./components/ProjectDetailView";
import { ProjectFormModal, type ProjectFormValues } from "./components/ProjectFormModal";
import { ProjectsView } from "./components/ProjectsView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import {
  StaleEditError,
  auth,
  googleProvider,
  isFirebaseConfigValid,
  testFirestoreConnection,
} from "./firebase";
import {
  actorFromSession,
  addSharedAssetLink,
  addSharedChecklistItem,
  appendToSharedProjectBrief,
  bindMemberUidIfEmpty,
  createSharedProject,
  deleteSharedProject,
  recordSharedReview,
  removeSharedAssetLink,
  removeSharedChecklistItem,
  subscribeToOwnMembership,
  subscribeToWorkspaceProjects,
  toggleSharedChecklistItem,
  updateSharedProjectMetadata,
  updateSharedProjectStage,
} from "./services/workspaceDb";
import type {
  AuthenticatedSession,
  DeliverableType,
  Project,
  ProjectStage,
  ReviewActionType,
  WorkspaceId,
  WorkspaceView,
} from "./types";

interface SessionResponsePayload {
  authorized?: boolean;
  code?: string;
  email?: string;
  projectId?: string;
  databaseId?: string;
  message?: string;
  member?: {
    email: string;
    displayName: string;
    role: AuthenticatedSession["role"];
    status: AuthenticatedSession["status"];
  };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [gateStatus, setGateStatus] = useState<AuthGateStatus>("loading");
  const [gateError, setGateError] = useState("");
  const [setupDetails, setSetupDetails] = useState<{
    projectId?: string;
    databaseId?: string;
    email?: string;
  }>();
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [session, setSession] = useState<AuthenticatedSession | null>(null);
  const [workspaceId, setWorkspaceId] = useState<WorkspaceId>("surasa-primary");

  const [primaryProjects, setPrimaryProjects] = useState<Project[]>([]);
  const [demoProjects, setDemoProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [connectionError, setConnectionError] = useState("");
  const [retryCounter, setRetryCounter] = useState(0);

  const [activeView, setActiveView] = useState<WorkspaceView>("dashboard");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [externalStaleError, setExternalStaleError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<ProjectStage | "All">("All");
  const [typeFilter, setTypeFilter] = useState<DeliverableType | "All">("All");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Startup Firestore connectivity check
  useEffect(() => {
    let active = true;
    testFirestoreConnection().then((res) => {
      if (!active) return;
      if (!res.connected && res.offlineError) {
        setConnectionError(res.offlineError);
      }
    });
    return () => {
      active = false;
    };
  }, [retryCounter]);

  // Auth Readiness Gate
  useEffect(() => {
    if (!isFirebaseConfigValid) {
      setGateStatus("connection_error");
      setGateError("Firebase configuration is missing or placeholder.");
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Verify server session + workspace membership whenever firebaseUser changes
  const verifySession = useCallback(async (user: User | null) => {
    setGateError("");
    setSetupDetails(undefined);

    if (!user) {
      setSession(null);
      setGateStatus("signed_out");
      return;
    }

    if (!user.emailVerified || !user.email) {
      setSession(null);
      setGateStatus("unverified_email");
      return;
    }

    setGateStatus("loading");
    try {
      const idToken = await user.getIdToken(true);
      const res = await fetch("/api/workspace/session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
      });
      const payload = (await res.json().catch(() => ({}))) as SessionResponsePayload;

      if (res.ok && payload.authorized && payload.member) {
        const authedSession: AuthenticatedSession = {
          uid: user.uid,
          email: payload.member.email,
          displayName: user.displayName?.trim() || payload.member.displayName || payload.member.email,
          role: payload.member.role,
          status: payload.member.status,
        };
        setSession(authedSession);
        await bindMemberUidIfEmpty(actorFromSession(authedSession));
        return;
      }

      setSession(null);
      if (payload.code === "OWNER_BOOTSTRAP_REQUIRES_ACTION") {
        setSetupDetails({
          projectId: payload.projectId,
          databaseId: payload.databaseId,
          email: payload.email,
        });
        setGateStatus("owner_setup_required");
        setGateError(payload.message || "");
      } else if (res.status === 502 || res.status === 503) {
        setGateStatus("connection_error");
        setGateError(payload.message || "Unable to verify membership with Firestore.");
      } else {
        setGateStatus("access_denied");
        setGateError(payload.message || "Access denied.");
      }
    } catch {
      setSession(null);
      setGateStatus("connection_error");
      setGateError("Unable to reach the workspace verification endpoint.");
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    verifySession(firebaseUser);
  }, [authReady, firebaseUser, retryCounter, verifySession]);

  // Live role/revocation sync: if owner revokes or changes role, update/deny immediately
  useEffect(() => {
    if (!authReady || !firebaseUser || !session) return;
    const unsub = subscribeToOwnMembership(
      session.email,
      (member) => {
        if (!member || member.status !== "active") {
          setSession(null);
          setGateStatus("access_denied");
          setGateError("Your workspace membership has been revoked or removed.");
          return;
        }
        setSession((prev) =>
          prev
            ? {
                ...prev,
                role: member.role,
                status: member.status,
                displayName: member.displayName || prev.displayName,
              }
            : prev
        );
      },
      () => {
        setSession(null);
        setGateStatus("access_denied");
        setGateError("Workspace membership could not be confirmed.");
      }
    );
    return unsub;
  }, [authReady, firebaseUser?.uid, session?.email]);

  // Subscribe to primary workspace projects once authenticated & authorized
  useEffect(() => {
    if (!authReady || !firebaseUser || !session) {
      setPrimaryProjects([]);
      setDemoProjects([]);
      return;
    }

    setProjectsLoading(true);
    setConnectionError("");
    const unsubPrimary = subscribeToWorkspaceProjects(
      "surasa-primary",
      (list) => {
        setPrimaryProjects(list);
        setProjectsLoading(false);
        setConnectionError("");
      },
      (err) => {
        setProjectsLoading(false);
        setConnectionError(
          err instanceof Error ? err.message : "Failed to load shared workspace projects."
        );
      }
    );

    return unsubPrimary;
  }, [authReady, firebaseUser?.uid, session?.email, retryCounter]);

  // Subscribe to isolated demo workspace projects only when selected
  useEffect(() => {
    if (!authReady || !firebaseUser || !session || workspaceId !== "surasa-demo") {
      return;
    }

    setProjectsLoading(true);
    const unsubDemo = subscribeToWorkspaceProjects(
      "surasa-demo",
      (list) => {
        setDemoProjects(list);
        setProjectsLoading(false);
      },
      (err) => {
        setProjectsLoading(false);
        setConnectionError(
          err instanceof Error ? err.message : "Failed to load isolated demo sandbox."
        );
      }
    );
    return unsubDemo;
  }, [authReady, firebaseUser?.uid, session?.email, workspaceId, retryCounter]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setGateError("");
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes("popup-closed-by-user")) {
        setGateError("Google sign-in failed. Allow popups for this site and try again.");
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setSession(null);
    setPrimaryProjects([]);
    setDemoProjects([]);
    setSelectedProjectId(null);
    setActiveView("dashboard");
  };

  const handleRetry = () => {
    setRetryCounter((c) => c + 1);
  };

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    if (!firebaseUser) return null;
    try {
      return await firebaseUser.getIdToken();
    } catch {
      return null;
    }
  }, [firebaseUser]);

  if (!authReady || !firebaseUser || !session) {
    return (
      <AuthGateView
        status={!authReady ? "loading" : gateStatus}
        userEmail={firebaseUser?.email}
        errorMessage={gateError}
        setupDetails={setupDetails}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onRetry={handleRetry}
        isSigningIn={isSigningIn}
      />
    );
  }

  const projects = workspaceId === "surasa-demo" ? demoProjects : primaryProjects;
  const canEdit =
    workspaceId === "surasa-primary"
      ? session.role === "owner" || session.role === "editor"
      : session.role === "owner";

  const actor = actorFromSession(session);
  const selectedProject =
    selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null;

  const handleNavigate = (view: WorkspaceView) => {
    setActiveView(view);
    if (view !== "project_detail") {
      setSelectedProjectId(null);
    }
  };

  const handleSwitchWorkspace = (nextWs: WorkspaceId) => {
    setWorkspaceId(nextWs);
    setSelectedProjectId(null);
    if (activeView === "project_detail") {
      setActiveView("projects");
    }
  };

  const handleOpenProject = (projectId: string) => {
    setExternalStaleError("");
    setSelectedProjectId(projectId);
    setActiveView("project_detail");
  };

  const handleFilterByStage = (stage: ProjectStage) => {
    setStageFilter(stage);
    setActiveView("projects");
  };

  const handleOpenCreateModal = () => {
    if (!canEdit) return;
    setEditingProject(null);
    setModalOpen(true);
  };

  const handleOpenEditModal = (project: Project) => {
    if (!canEdit) return;
    setEditingProject(project);
    setModalOpen(true);
  };

  const handleSaveProjectForm = async (values: ProjectFormValues) => {
    if (!canEdit) return;
    if (editingProject) {
      try {
        await updateSharedProjectMetadata(
          workspaceId,
          editingProject.id,
          editingProject.version ?? 1,
          values,
          actor
        );
        setModalOpen(false);
        setEditingProject(null);
      } catch (err) {
        if (err instanceof StaleEditError) {
          setExternalStaleError(err.message);
        }
        throw err;
      }
    } else {
      const createdId = await createSharedProject(workspaceId, values, actor);
      setModalOpen(false);
      setSelectedProjectId(createdId);
      setActiveView("project_detail");
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!canEdit) return;
    await deleteSharedProject(workspaceId, projectId);
    setSelectedProjectId(null);
    setActiveView("projects");
  };

  const handleChangeStage = async (
    projectId: string,
    expectedVersion: number,
    nextStage: ProjectStage
  ) => {
    if (!canEdit) return;
    await updateSharedProjectStage(workspaceId, projectId, expectedVersion, nextStage, actor);
  };

  const handleToggleChecklistItem = async (
    projectId: string,
    itemId: string,
    completed: boolean
  ) => {
    if (!canEdit) return;
    await toggleSharedChecklistItem(workspaceId, projectId, itemId, completed, actor);
  };

  const handleAddChecklistItem = async (
    projectId: string,
    label: string,
    order: number
  ) => {
    if (!canEdit) return;
    await addSharedChecklistItem(workspaceId, projectId, label, order, actor);
  };

  const handleRemoveChecklistItem = async (projectId: string, itemId: string) => {
    if (!canEdit) return;
    await removeSharedChecklistItem(workspaceId, projectId, itemId);
  };

  const handleAddAssetLink = async (
    projectId: string,
    input: { label: string; url: string; version: string }
  ) => {
    if (!canEdit) return;
    await addSharedAssetLink(workspaceId, projectId, input, actor);
  };

  const handleRemoveAssetLink = async (projectId: string, assetId: string) => {
    if (!canEdit) return;
    await removeSharedAssetLink(workspaceId, projectId, assetId);
  };

  const handleRecordReview = async (
    projectId: string,
    expectedVersion: number,
    input: { action: ReviewActionType; note: string }
  ) => {
    if (!canEdit) return;
    await recordSharedReview(workspaceId, projectId, expectedVersion, input, actor);
  };

  const handleAppendToBrief = async (projectId: string, addition: string) => {
    if (!canEdit) return;
    await appendToSharedProjectBrief(workspaceId, projectId, addition, actor);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-slate-900 lg:flex">
      <Sidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        projectCount={projects.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        session={session}
        workspaceId={workspaceId}
        onSwitchWorkspace={handleSwitchWorkspace}
        onSignOut={handleSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Bar */}
        <header className="flex items-center justify-between border-b border-slate-900/15 bg-[#0B132B] px-4 py-3 text-white lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open workspace navigation"
            className="rounded p-1.5 text-slate-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-indigo-400"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="text-sm font-semibold tracking-tight whitespace-nowrap">
            Surasa Creative OS
          </span>
          <div className="w-8" aria-hidden="true" />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {workspaceId === "surasa-demo" && (
            <div
              role="status"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-950"
            >
              <span>
                Viewing <strong>Isolated Demo Sandbox</strong> (
                <code className="font-mono">surasa-demo</code>). Changes here do not affect the live Surasa team workspace.
              </span>
              <button
                type="button"
                onClick={() => handleSwitchWorkspace("surasa-primary")}
                className="font-medium text-indigo-800 underline hover:text-indigo-950"
              >
                Return to Surasa Workspace
              </button>
            </div>
          )}

          {connectionError && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{connectionError}</span>
              </div>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1.5 rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {projectsLoading && projects.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center justify-center rounded-lg border border-[#E5E1D8] bg-white py-16 text-center"
            >
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-800">
                Loading shared workspace records...
              </p>
            </div>
          ) : (
            <>
              {activeView === "dashboard" && (
                <DashboardView
                  projects={projects}
                  canEdit={canEdit}
                  workspaceId={workspaceId}
                  onOpenProject={handleOpenProject}
                  onFilterByStage={handleFilterByStage}
                  onOpenCreateModal={handleOpenCreateModal}
                  onGoToProjects={() => handleNavigate("projects")}
                />
              )}

              {activeView === "projects" && (
                <ProjectsView
                  projects={projects}
                  canEdit={canEdit}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  stageFilter={stageFilter}
                  onStageFilterChange={setStageFilter}
                  typeFilter={typeFilter}
                  onTypeFilterChange={setTypeFilter}
                  onOpenProject={handleOpenProject}
                  onOpenCreateModal={handleOpenCreateModal}
                />
              )}

              {activeView === "project_detail" && selectedProject && (
                <ProjectDetailView
                  project={selectedProject}
                  workspaceId={workspaceId}
                  session={session}
                  canEdit={canEdit}
                  externalStaleError={externalStaleError}
                  onClearExternalStaleError={() => setExternalStaleError("")}
                  onBackToProjects={() => handleNavigate("projects")}
                  onEditProject={() => handleOpenEditModal(selectedProject)}
                  onDeleteProject={handleDeleteProject}
                  onChangeStage={handleChangeStage}
                  onToggleChecklistItem={handleToggleChecklistItem}
                  onAddChecklistItem={handleAddChecklistItem}
                  onRemoveChecklistItem={handleRemoveChecklistItem}
                  onAddAssetLink={handleAddAssetLink}
                  onRemoveAssetLink={handleRemoveAssetLink}
                  onRecordReview={handleRecordReview}
                />
              )}

              {activeView === "project_detail" && !selectedProject && (
                <div className="rounded-lg border border-[#E5E1D8] bg-white p-8 text-center">
                  <p className="text-sm font-medium text-slate-800">Project not found</p>
                  <button
                    type="button"
                    onClick={() => handleNavigate("projects")}
                    className="mt-4 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                  >
                    Back to Projects
                  </button>
                </div>
              )}

              {activeView === "ai_studio" && (
                <AIStudioView
                  projects={projects}
                  canEdit={canEdit}
                  getAuthToken={getAuthToken}
                  onAppendToBrief={handleAppendToBrief}
                  onOpenProject={handleOpenProject}
                />
              )}

              {activeView === "settings" && (
                <SettingsView
                  projects={projects}
                  primaryProjects={primaryProjects}
                  session={session}
                  workspaceId={workspaceId}
                  onSwitchWorkspace={handleSwitchWorkspace}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ProjectFormModal
        open={modalOpen}
        initialProject={editingProject}
        onClose={() => {
          setModalOpen(false);
          setEditingProject(null);
        }}
        onSubmit={handleSaveProjectForm}
      />
    </div>
  );
}
