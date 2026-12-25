import type { Project } from "../types";
import { allProductVariants } from "../data/productCatalog";

export function projectToMarkdown(project: Project): string {
  const lines: string[] = [];

  lines.push(`# ${project.name}`);
  lines.push("");
  lines.push(`- **Campaign / Brand:** ${project.campaignBrand}`);
  lines.push(`- **Project Type:** ${project.projectType ?? project.deliverableType}`);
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
  if (project.projectDetails) {
    const details = project.projectDetails;
    lines.push("");
    lines.push("## Project Requirements");
    lines.push("");
    lines.push(`- **Scope:** ${details.scopeType.replace(/_/g, " ")}`);
    if (details.objective) lines.push(`- **Objective:** ${details.objective}`);
    if (details.targetAudience) lines.push(`- **Target Audience:** ${details.targetAudience}`);
    if (details.creativeDirection) lines.push(`- **Creative Direction:** ${details.creativeDirection}`);
    if (details.deliverables.length) {
      lines.push("");
      lines.push("### Required Deliverables");
      for (const item of details.deliverables) lines.push(`- ${item.replace(/_/g, " ")}`);
    }
    const selectedVariants = allProductVariants.filter((item) => details.selectedVariantIds.includes(item.id));
    if (selectedVariants.length) {
      lines.push("");
      lines.push("### Selected Products & Pack Variants");
      for (const item of selectedVariants) lines.push(`- ${item.productName} — ${item.label} (${item.category}, catalogue p.${item.cataloguePage})`);
    }
    if (details.informationNeeded.length && selectedVariants.length) {
      lines.push("");
      lines.push("### Product Information Verification");
      for (const item of selectedVariants) {
        const facts = details.productFacts[item.id] ?? {};
        lines.push(`#### ${item.productName} — ${item.label}`);
        for (const key of details.informationNeeded) {
          const value = facts[key] || "";
          lines.push(`- **${key.replace(/_/g, " ")}:** ${value.trim() ? "supplied, verification required" : "needs information"}`);
        }
      }
    }
    const sections = [
      ["Packaging Specifications", details.packaging],
      ["Catalogue Specifications", details.catalogue],
      ["Project-specific Fields", details.creativeFields],
    ] as const;
    for (const [heading, fields] of sections) {
      const entries = Object.entries(fields).filter(([, value]) => Boolean(value));
      if (!entries.length) continue;
      lines.push("");
      lines.push(`### ${heading}`);
      for (const [key, value] of entries) lines.push(`- **${key.replace(/([A-Z])/g, " $1")}:** ${value}`);
    }
  }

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
  lines.push("Exported from Surasa Creative OS (Shared Team Workspace)");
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
