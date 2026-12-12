import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { AIStudioView } from "./components/AIStudioView";
import { DashboardView } from "./components/DashboardView";
import { ProjectDetailView } from "./components/ProjectDetailView";
import { ProjectFormModal, type ProjectFormValues } from "./components/ProjectFormModal";
import { ProjectsView } from "./components/ProjectsView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import type { DeliverableType, Project, ProjectStage, WorkspaceView } from "./types";
import { loadProjects, resetSampleProjects, saveProjects } from "./utils/storage";

export default function App() {
  const [projects, setProjects] = useState<Project[]>(() => loadProjects());
  const [activeView, setActiveView] = useState<WorkspaceView>("dashboard");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<ProjectStage | "All">("All");
  const [typeFilter, setTypeFilter] = useState<DeliverableType | "All">("All");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  const selectedProject =
    selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null;

  const handleNavigate = (view: WorkspaceView) => {
    setActiveView(view);
    if (view !== "project_detail") {
      setSelectedProjectId(null);
    }
  };

  const handleOpenProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    setActiveView("project_detail");
  };

  const handleFilterByStage = (stage: ProjectStage) => {
    setStageFilter(stage);
    setActiveView("projects");
  };

  const handleOpenCreateModal = () => {
    setEditingProject(null);
    setModalOpen(true);
  };

  const handleOpenEditModal = (project: Project) => {
    setEditingProject(project);
    setModalOpen(true);
  };

  const handleSaveProjectForm = (values: ProjectFormValues) => {
    const now = new Date().toISOString();
    if (editingProject) {
      const updated: Project = {
        ...editingProject,
        ...values,
        updatedAt: now,
      };
      setProjects((prev) => prev.map((p) => (p.id === editingProject.id ? updated : p)));
      setModalOpen(false);
      setEditingProject(null);
    } else {
      const created: Project = {
        id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...values,
        isSample: false,
        checklist:
          values.deliverableType === "Packaging"
            ? [
                {
                  id: `chk-${Date.now()}-1`,
                  label: "Verify die-line, bleed margins, and barcode quiet zone",
                  completed: false,
                },
                {
                  id: `chk-${Date.now()}-2`,
                  label: "Confirm [Approved Ingredient List] & [Verified Nutrition Panel] placeholders",
                  completed: false,
                },
                {
                  id: `chk-${Date.now()}-3`,
                  label: "Run print-ready PDF/X-4 preflight check",
                  completed: false,
                },
              ]
            : [
                {
                  id: `chk-${Date.now()}-1`,
                  label: "Confirm creative brief & format dimensions",
                  completed: false,
                },
                {
                  id: `chk-${Date.now()}-2`,
                  label: "Internal design QA & final export check",
                  completed: false,
                },
              ],
        assetLinks: [],
        reviews: [],
        updatedAt: now,
      };
      setProjects((prev) => [created, ...prev]);
      setModalOpen(false);
      setSelectedProjectId(created.id);
      setActiveView("project_detail");
    }
  };

  const handleUpdateProject = (updated: Project) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleDeleteProject = (projectId: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    setSelectedProjectId(null);
    setActiveView("projects");
  };

  const handleAppendToBrief = (projectId: string, addition: string) => {
    const now = new Date().toISOString();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const separator = p.brief.trim() ? "\n\n---\n\n" : "";
        return {
          ...p,
          brief: `${p.brief.trim()}${separator}${addition.trim()}`,
          updatedAt: now,
        };
      })
    );
  };

  const handleResetSampleData = () => {
    const fresh = resetSampleProjects();
    setProjects(fresh);
    setSelectedProjectId(null);
    if (activeView === "project_detail") {
      setActiveView("projects");
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-slate-900 lg:flex">
      <Sidebar
        activeView={activeView}
        onNavigate={handleNavigate}
        projectCount={projects.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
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
          {activeView === "dashboard" && (
            <DashboardView
              projects={projects}
              onOpenProject={handleOpenProject}
              onFilterByStage={handleFilterByStage}
              onOpenCreateModal={handleOpenCreateModal}
              onGoToProjects={() => handleNavigate("projects")}
            />
          )}

          {activeView === "projects" && (
            <ProjectsView
              projects={projects}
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
              onBackToProjects={() => handleNavigate("projects")}
              onEditProject={() => handleOpenEditModal(selectedProject)}
              onDeleteProject={handleDeleteProject}
              onUpdateProject={handleUpdateProject}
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
              onAppendToBrief={handleAppendToBrief}
              onOpenProject={handleOpenProject}
            />
          )}

          {activeView === "settings" && (
            <SettingsView
              projects={projects}
              onResetSampleData={handleResetSampleData}
            />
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
