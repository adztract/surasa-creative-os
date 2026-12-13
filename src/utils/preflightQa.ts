import type {
  AIQaFinding,
  DeliverableVersion,
  ProductionSpec,
  Project,
  ProofMimeType,
} from "../types";
import { PROOF_ALLOWED_MIME_TYPES } from "../types";

export const MAX_FIRESTORE_PROOF_BYTES = 300 * 1024; // 307,200 bytes (strictly matches firestore.rules)
export const MAX_FIRESTORE_PROOF_BASE64_CHARS = 420_000;

export function getProductionSpecContextKey(
  projectId: string,
  deliverableId: string
): string {
  return `${projectId.trim()}::${deliverableId.trim()}`;
}

export function resolveActiveProductionSpec(
  specs: ProductionSpec[],
  projectId: string,
  deliverableId: string,
  pendingSavedSpecs: Record<string, ProductionSpec> = {}
): ProductionSpec | null {
  const pid = projectId.trim();
  const did = deliverableId.trim();
  if (!pid) return null;

  const liveMatch = did
    ? specs.find((s) => s.projectId === pid && s.deliverableId === did) ?? null
    : specs.find((s) => s.projectId === pid && !s.deliverableId) ?? null;

  const pending = pendingSavedSpecs[getProductionSpecContextKey(pid, did)] ?? null;
  if (!pending) return liveMatch;
  if (!liveMatch) return pending;

  return liveMatch.version >= pending.version ? liveMatch : pending;
}

const FACTUAL_FOOD_CLAIM_TERMS = [
  /\b\d+\s*(?:kcal|calories|kj)\b/i,
  /\b(?:ingredients\s*:|nutrition\s*facts|nutritional\s*information)\b/i,
  /\b(?:100%\s*natural|sugar[\s-]*free|zero\s*sugar|preservative[\s-]*free|certified\s*organic)\b/i,
  /\b(?:halal\s*certified|sls\s*\d+|iso\s*\d{4,5}|gmp\s*certified)\b/i,
];

const PLACEHOLDER_MARKERS = [
  /\[approved/i,
  /\[verified/i,
  /\[regulatory/i,
  /\[placeholder/i,
  /pending\s*qa/i,
];

export function evaluateDeterministicPreflightQa(params: {
  project: Project | null;
  spec: ProductionSpec | null;
  versions?: DeliverableVersion[];
}): AIQaFinding[] {
  const { project, spec, versions = [] } = params;
  const findings: AIQaFinding[] = [];

  if (!project) {
    findings.push({
      severity: "info",
      check: "Project Context",
      detail: "Select a project to evaluate packaging, print, and label QA readiness.",
    });
    return findings;
  }

  const isPrintOrPackaging =
    project.deliverableType === "Packaging" || project.deliverableType === "Print";

  const combinedBriefAndNotes = `${project.brief}\n${spec?.vendorNotes ?? ""}\n${spec?.labelPlaceholdersNote ?? ""}`;
  const hasFactualClaimPattern = FACTUAL_FOOD_CLAIM_TERMS.some((re) =>
    re.test(combinedBriefAndNotes)
  );
  const hasPlaceholderMarker = PLACEHOLDER_MARKERS.some((re) =>
    re.test(combinedBriefAndNotes)
  );

  if (hasFactualClaimPattern && !hasPlaceholderMarker && spec?.labelCopyStatus !== "Approved Copy Attached") {
    findings.push({
      severity: "warning",
      check: "Food-Label Copy Compliance",
      detail:
        "Detected factual ingredient, nutrition, or certification wording without an approved placeholder marker (e.g. [Approved Ingredient List]) or Approved Copy status.",
    });
  } else {
    findings.push({
      severity: "pass",
      check: "Food-Label Placeholder Discipline",
      detail:
        spec?.labelCopyStatus === "Approved Copy Attached"
          ? "Spec marked Approved Copy Attached."
          : "No unverified food-label claims detected without explicit QA placeholders.",
    });
  }

  if (isPrintOrPackaging) {
    if (!spec) {
      findings.push({
        severity: "warning",
        check: "Production Spec Missing",
        detail:
          "Packaging/Print project has no Production Spec saved yet (dimensions, bleed, color mode, and vendor notes).",
      });
    } else {
      if (!spec.dimensions.trim()) {
        findings.push({
          severity: "warning",
          check: "Trim / Die-Line Dimensions",
          detail: "Dimensions are blank. Record exact width × height (mm) or die-line code.",
        });
      } else {
        findings.push({
          severity: "pass",
          check: "Trim / Die-Line Dimensions",
          detail: `Recorded dimensions: ${spec.dimensions}`,
        });
      }

      if (!spec.bleed.trim()) {
        findings.push({
          severity: "warning",
          check: "Bleed Margin",
          detail: "Bleed margin is blank (recommend >= 3 mm all sides for Packaging/Print).",
        });
      } else {
        findings.push({
          severity: "pass",
          check: "Bleed Margin",
          detail: `Bleed specified: ${spec.bleed}`,
        });
      }

      if (spec.colorMode === "RGB") {
        findings.push({
          severity: "warning",
          check: "Print Color Space",
          detail: "Color mode is set to RGB on a Packaging/Print project; convert to CMYK or CMYK + Spot before press.",
        });
      } else {
        findings.push({
          severity: "pass",
          check: "Print Color Space",
          detail: `Color mode set to ${spec.colorMode}.`,
        });
      }

      const unchecked: string[] = [];
      if (!spec.bleedVerified) unchecked.push("Bleed verified");
      if (!spec.cmykVerified) unchecked.push("CMYK/Spot verified");
      if (!spec.fontsOutlined) unchecked.push("Fonts outlined/embedded");
      if (!spec.barcodeQuietZone) unchecked.push("Barcode quiet zone");
      if (!spec.foodLabelPlaceholdersOnly) unchecked.push("Food-label QA discipline");

      if (unchecked.length > 0) {
        findings.push({
          severity: "warning",
          check: "Preflight Sign-Off Checklist",
          detail: `Remaining unchecked preflight items: ${unchecked.join(", ")}.`,
        });
      } else {
        findings.push({
          severity: "pass",
          check: "Preflight Sign-Off Checklist",
          detail: "All 5 mechanical preflight checkboxes are verified.",
        });
      }
    }
  }

  if (versions.length === 0) {
    findings.push({
      severity: "info",
      check: "Submitted Proof Versions",
      detail: "No immutable deliverable version submitted to the Approval Queue yet.",
    });
  } else {
    findings.push({
      severity: "pass",
      check: "Submitted Proof Versions",
      detail: `${versions.length} immutable version snapshot${versions.length === 1 ? "" : "s"} logged (latest: ${versions[0].versionTag}).`,
    });
  }

  return findings;
}

export function validateProofFileMeta(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  headerBytes?: Uint8Array;
}): { ok: true; mimeType: ProofMimeType; safeFileName: string } | { ok: false; error: string } {
  const mime = params.mimeType.trim().toLowerCase();
  if (!PROOF_ALLOWED_MIME_TYPES.includes(mime as ProofMimeType)) {
    return {
      ok: false,
      error:
        "Only PNG, JPEG, WEBP images or PDF files are permitted for bounded proofs. SVG and HTML files are blocked for security.",
    };
  }

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes < 1) {
    return { ok: false, error: "Selected proof file appears empty." };
  }

  if (params.sizeBytes > MAX_FIRESTORE_PROOF_BYTES) {
    return {
      ok: false,
      error:
        "File exceeds the 300 KB bounded Firestore proof limit. Upload the master file to Drive/Cloud storage and submit its Versioned HTTPS Link instead.",
    };
  }

  if (params.headerBytes && params.headerBytes.length >= 4) {
    const h = params.headerBytes;
    const isPng = h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47;
    const isJpg = h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
    const isPdf = h[0] === 0x25 && h[1] === 0x50 && h[2] === 0x44 && h[3] === 0x46; // %PDF
    const isWebp =
      h.length >= 12 &&
      h[0] === 0x52 &&
      h[1] === 0x49 &&
      h[2] === 0x46 &&
      h[3] === 0x46 &&
      h[8] === 0x57 &&
      h[9] === 0x45 &&
      h[10] === 0x42 &&
      h[11] === 0x50;

    if (
      (mime === "image/png" && !isPng) ||
      (mime === "image/jpeg" && !isJpg) ||
      (mime === "application/pdf" && !isPdf) ||
      (mime === "image/webp" && !isWebp)
    ) {
      return {
        ok: false,
        error: "File content signature does not match the declared PNG, JPEG, WEBP, or PDF type.",
      };
    }
  }

  const safeFileName =
    params.fileName
      .trim()
      .replace(/[^a-zA-Z0-9._\- ]/g, "_")
      .slice(0, 180) || "proof-file";

  return {
    ok: true,
    mimeType: mime as ProofMimeType,
    safeFileName,
  };
}
