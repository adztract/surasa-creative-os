import { SEED_PROJECTS } from "../data/seedProjects";
import type { Project } from "../types";

const STORAGE_KEY = "surasa_creative_os_projects_v1";

export function loadProjects(): Project[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      saveProjects(SEED_PROJECTS);
      return SEED_PROJECTS;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      saveProjects(SEED_PROJECTS);
      return SEED_PROJECTS;
    }
    return parsed as Project[];
  } catch {
    return SEED_PROJECTS;
  }
}

export function saveProjects(projects: Project[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors silently in restricted environments
  }
}

export function resetSampleProjects(): Project[] {
  const fresh = SEED_PROJECTS.map((project) => ({
    ...project,
    checklist: project.checklist.map((item) => ({ ...item })),
    assetLinks: project.assetLinks.map((link) => ({ ...link })),
    reviews: project.reviews.map((rev) => ({ ...rev })),
  }));
  saveProjects(fresh);
  return fresh;
}
