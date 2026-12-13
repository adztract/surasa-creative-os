import test from "node:test";
import assert from "node:assert/strict";
import {
  CREATIVE_WORKFLOW_PRESETS,
  getPresetById,
  getPresetsForDiscipline,
  mapDeliverableTypeToDiscipline,
} from "../src/utils/creativeWorkflows.ts";
import {
  MAX_FIRESTORE_PROOF_BYTES,
  evaluateDeterministicPreflightQa,
  validateProofFileMeta,
} from "../src/utils/preflightQa.ts";
import {
  buildAiSystemInstruction,
  buildAiUserPrompt,
  validateAiRequestPayload,
} from "../server/aiContract.ts";
import type { DeliverableVersion, ProductionSpec, Project } from "../src/types.ts";

function makeSampleProject(overrides: Partial<Project> = {}): Project {
  return {
    id: "proj-ice-coffee",
    name: "Pearly Feeds Ice Coffee Launch",
    campaignBrand: "Pearly Feeds",
    deliverableType: "Packaging",
    brief: "Launch 250ml iced coffee pouch with [Approved Ingredient List] and [Verified Nutrition Panel].",
    dueDate: "2026-05-15",
    priority: "High",
    stage: "In Design",
    updatedAt: "2026-05-01T09:00:00.000Z",
    checklist: [],
    assetLinks: [],
    reviews: [],
    ...overrides,
  };
}

function makeSampleSpec(overrides: Partial<ProductionSpec> = {}): ProductionSpec {
  return {
    id: "spec-1",
    projectId: "proj-ice-coffee",
    projectName: "Pearly Feeds Ice Coffee Launch",
    deliverableId: "deliv-1",
    deliverableTitle: "250ml Stand-up Pouch Die-Line",
    dimensions: "130mm x 210mm + 40mm gusset",
    bleed: "3mm all sides",
    colorMode: "CMYK + Spot",
    substrateFinish: "Matte BOPP + metallic silver",
    vendorNotes: "Check white ink underbase before cylinder engraving.",
    labelCopyStatus: "Placeholder Only",
    labelPlaceholdersNote: "Use [Approved Ingredient List] and [Verified Nutrition Panel].",
    bleedVerified: true,
    cmykVerified: true,
    fontsOutlined: true,
    barcodeQuietZone: true,
    foodLabelPlaceholdersOnly: true,
    version: 1,
    createdByUid: "u1",
    createdByName: "Owner",
    updatedByUid: "u1",
    updatedByName: "Owner",
    createdAt: "2026-05-01T09:00:00.000Z",
    updatedAt: "2026-05-01T09:00:00.000Z",
    ...overrides,
  };
}

test("Phase 03: creative workflow presets cover all 5 creative disciplines with step timelines", () => {
  assert.equal(CREATIVE_WORKFLOW_PRESETS.length, 5);
  assert.equal(getPresetsForDiscipline("Graphic Design")[0].id, "static_design");
  assert.equal(getPresetsForDiscipline("Advertising & Promotions")[0].id, "ad_campaign");
  assert.equal(getPresetsForDiscipline("Social & Paid Media")[0].id, "social_content");
  assert.equal(getPresetsForDiscipline("Video")[0].id, "video_production");
  assert.equal(getPresetsForDiscipline("Events")[0].id, "event_collateral");

  const videoPreset = getPresetById("video_production");
  assert.ok(videoPreset.steps.length >= 3);
  assert.ok(videoPreset.briefTemplate.includes("##"));
  assert.equal(mapDeliverableTypeToDiscipline("Social"), "Social & Paid Media");
  assert.equal(mapDeliverableTypeToDiscipline("Packaging"), "Graphic Design");
});

test("Phase 04: deterministic preflight QA catches missing dimensions/bleed, RGB color, and unflagged factual claims", () => {
  const project = makeSampleProject({
    brief: "Front panel nutrition facts 140 kcal sugar-free 100% natural coffee",
  });
  const badSpec = makeSampleSpec({
    dimensions: "",
    bleed: "",
    colorMode: "RGB",
    labelCopyStatus: "Placeholder Only",
    labelPlaceholdersNote: "none",
    bleedVerified: false,
    foodLabelPlaceholdersOnly: false,
  });

  const warnings = evaluateDeterministicPreflightQa({
    project,
    spec: badSpec,
    versions: [],
  }).filter((f) => f.severity === "warning");

  assert.ok(warnings.some((w) => w.check === "Food-Label Copy Compliance"));
  assert.ok(warnings.some((w) => w.check === "Trim / Die-Line Dimensions"));
  assert.ok(warnings.some((w) => w.check === "Bleed Margin"));
  assert.ok(warnings.some((w) => w.check === "Print Color Space"));
  assert.ok(warnings.some((w) => w.check === "Preflight Sign-Off Checklist"));

  const cleanVersion: DeliverableVersion = {
    id: "ver-1",
    projectId: project.id,
    projectName: project.name,
    deliverableId: "deliv-1",
    deliverableTitle: "Pouch",
    specId: "spec-1",
    versionTag: "v1.0",
    sourceKind: "https_link",
    externalUrl: "https://drive.google.com/file/d/example",
    proofFileId: "",
    proofFileName: "",
    proofMimeType: "",
    proofSizeBytes: 0,
    submissionNote: "Initial proof",
    specSummarySnapshot: "130x210mm",
    submittedByUid: "u1",
    submittedByName: "Owner",
    submittedByEmail: "owner@example.com",
    createdAt: "2026-05-02T10:00:00.000Z",
  };

  const cleanChecks = evaluateDeterministicPreflightQa({
    project: makeSampleProject(),
    spec: makeSampleSpec(),
    versions: [cleanVersion],
  });
  assert.equal(cleanChecks.filter((c) => c.severity === "warning").length, 0);
});

test("Phase 04: bounded proof validator blocks SVG/HTML, >300KB, and mismatched signatures, while allowing PNG & PDF", () => {
  const svgRejected = validateProofFileMeta({
    fileName: "logo.svg",
    mimeType: "image/svg+xml",
    sizeBytes: 1024,
  });
  assert.equal(svgRejected.ok, false);

  const htmlRejected = validateProofFileMeta({
    fileName: "evil.html",
    mimeType: "text/html",
    sizeBytes: 512,
  });
  assert.equal(htmlRejected.ok, false);

  const oversizedRejected = validateProofFileMeta({
    fileName: "master.pdf",
    mimeType: "application/pdf",
    sizeBytes: MAX_FIRESTORE_PROOF_BYTES + 1,
  });
  assert.equal(oversizedRejected.ok, false);

  const badMagicPng = validateProofFileMeta({
    fileName: "fake.png",
    mimeType: "image/png",
    sizeBytes: 2048,
    headerBytes: new Uint8Array([0x3c, 0x73, 0x76, 0x67]), // "<svg"
  });
  assert.equal(badMagicPng.ok, false);

  const validPng = validateProofFileMeta({
    fileName: "pack <proof> #1.png",
    mimeType: "image/png",
    sizeBytes: 120_000,
    headerBytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
  });
  assert.equal(validPng.ok, true);
  if (validPng.ok) {
    assert.equal(validPng.mimeType, "image/png");
    assert.equal(validPng.safeFileName, "pack _proof_ _1.png");
  }

  const validPdf = validateProofFileMeta({
    fileName: "dieline-proof.pdf",
    mimeType: "application/pdf",
    sizeBytes: 250_000,
    headerBytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
  });
  assert.equal(validPdf.ok, true);
});

test("Phase 05: server AI contract validates all 8 output types, bilingual modes, and grounded context prompts", () => {
  const modes = [
    "creative_brief",
    "social_caption",
    "shot_list",
    "creative_director",
    "campaign_planner",
    "brief_generator",
    "weekly_planner",
    "preflight_qa",
  ] as const;

  for (const outputType of modes) {
    const validated = validateAiRequestPayload({
      projectName: "Pearly Feeds Ice Coffee",
      campaignBrand: "Pearly Feeds",
      deliverableType: "Packaging",
      brief: "250ml Iced Coffee RTD pouch.",
      outputType,
      language: outputType === "social_caption" ? "Sinhala" : "English",
      colomboToday: "2026-05-04",
      creativeContext: "- [Graphic Design] Key Visual",
      productionSpecSummary: "CMYK + Spot | 130x210mm",
      openTasksSummary: "- Check barcode quiet zone",
    });
    assert.equal(validated.ok, true);
    if (validated.ok) {
      const sys = buildAiSystemInstruction(validated.data.language, validated.data.outputType);
      assert.ok(sys.includes("[Approved Ingredient List]"));
      const userPrompt = buildAiUserPrompt(validated.data);
      assert.ok(userPrompt.includes("Asia/Colombo Date: 2026-05-04"));
      assert.ok(userPrompt.includes("CMYK + Spot"));
    }
  }

  const invalidType = validateAiRequestPayload({
    projectName: "Test",
    deliverableType: "Packaging",
    outputType: "auto_publish_instagram",
    language: "English",
  });
  assert.equal(invalidType.ok, false);
});
