import type { Project } from "../types";

export function projectToMarkdown(project: Project): string {
  const lines: string[] = [];

  lines.push(`# ${project.name}`);
  lines.push("");
  lines.push(`- **Campaign / Brand:** ${project.campaignBrand}`);
  lines.push(`- **Deliverable Type:** ${project.deliverableType}`);
  lines.push(`- **Stage:** ${project.stage}`);
  lines.push(`- **Priority:** ${project.priority}`);
  lines.push(`- **Due Date:** ${project.dueDate}`);
  if (project.isSample) {
    lines.push(`- **Record Type:** Fictional Demo / Sample Record`);
  }
  lines.push("");
  lines.push("## Creative Brief");
  lines.push("");
  lines.push(project.brief.trim() || "_No brief entered._");
  lines.push("");
  lines.push("## Deliverable Checklist");
  lines.push("");
  if (project.checklist.length === 0) {
    lines.push("_No checklist items._");
  } else {
    for (const item of project.checklist) {
      lines.push(`- [${item.completed ? "x" : " "}] ${item.label}`);
    }
  }

  if (project.assetLinks.length > 0) {
    lines.push("");
    lines.push("## Asset Reference Links");
    lines.push("");
    for (const asset of project.assetLinks) {
      lines.push(`- **${asset.label}** (${asset.version}) — ${asset.url}`);
    }
  }

  if (project.reviews.length > 0) {
    lines.push("");
    lines.push("## Review Log");
    lines.push("");
    for (const review of project.reviews) {
      lines.push(`- **${review.action}** · ${review.author} · ${review.timestamp}`);
      if (review.note.trim()) {
        lines.push(`  ${review.note.trim()}`);
      }
    }
  }

  lines.push("");
  lines.push("---");
  lines.push("Exported from Surasa Creative OS (Local Browser Workspace)");
  return lines.join("\n");
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const safeName =
    filename
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "project-brief";

  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safeName}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
