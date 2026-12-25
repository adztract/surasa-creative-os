import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { productCatalog, allProductVariants } from "./src/data/productCatalog";

const rulesPath = path.resolve(process.cwd(), "firestore.rules");
const rules = fs.readFileSync(rulesPath, "utf8");

test("firestore.rules starts with default-deny catch-all and rules_version 2", () => {
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/);
});

test("Dirty Dozen #1 & #2: verified Google email and active membership gate every workspace read/write", () => {
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /primaryMemberData\(\)\.status\s*==\s*'active'/);
  assert.doesNotMatch(rules, /allow\s+(read|list|get|write)\s*:\s*if\s+true/);
  assert.doesNotMatch(rules, /allow\s+(read|list|get|write)\s*:\s*if\s+isSignedIn\(\)\s*;/);
});

test("Dirty Dozen #3, #4, #5: private single-workspace membership, PII isolation, and sole-owner protection", () => {
  assert.match(rules, /function\s+isValidWorkspaceId\(workspaceId\)\s*\{\s*return\s+workspaceId\s+in\s+\['surasa-primary',\s*'surasa-demo'\]/);
  assert.match(rules, /allow\s+list:\s*if\s+isVerifiedUser\(\)\s*&&\s*workspaceId\s*==\s*'surasa-primary'\s*&&\s*isWorkspaceOwner\(\)/);
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/surasa-primary\)\.data\.ownerCount\s*>=\s*1/);
});

test("Dirty Dozen #6, #7, #8, #9: strict schema blueprints, optimistic version lock, server timestamps, ID validation", () => {
  assert.match(rules, /isValidProject\(incoming\(\)\)/);
  assert.match(rules, /incoming\(\)\.version\s*==\s*existing\(\)\.version\s*\+\s*1/);
  assert.match(rules, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rules, /incoming\(\)\.createdByUid\s*==\s*request\.auth\.uid/);
  assert.match(rules, /function\s+isValidId\(id\)/);
});

test("Dirty Dozen #10, #11, #12: safe http(s) URLs, immutable reviews, atomic review+stage transitions", () => {
  assert.match(rules, /isValidHttpUrl\(data\.url\)/);
  assert.match(rules, /url\.matches\('\^https\?:\/\/\.\+'\)/);
  assert.match(rules, /allow\s+update,\s*delete:\s*if\s+false;/);
  assert.match(rules, /incoming\(\)\.action\s*==\s*'Approve'\s*&&\s*getAfter\(.*\)\.data\.stage\s*==\s*'Approved'/s);
  assert.match(rules, /incoming\(\)\.action\s*==\s*'Request Changes'\s*&&\s*getAfter\(.*\)\.data\.stage\s*==\s*'Changes Requested'/s);
});

test("Phase 02 #13: tasks enforce RBAC (editor/owner write, demo owner-only), version lock, and valid project link", () => {
  assert.match(rules, /match\s+\/tasks\/\{taskId\}/);
  assert.match(rules, /isValidTask\(incoming\(\)\)/);
  assert.match(rules, /incoming\(\)\.projectId\s*==\s*''\s*\|\|\s*existsAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/projects\/\$\(incoming\(\)\.projectId\)\)/);
});

test("Phase 02 #14: inboxRequests lock conversion after Converted and enforce atomic project creation", () => {
  assert.match(rules, /match\s+\/inboxRequests\/\{requestId\}/);
  assert.match(rules, /existing\(\)\.triageStatus\s*!=\s*'Converted'/);
  assert.match(rules, /incoming\(\)\.convertedProjectId\s*==\s*'from-req-'\s*\+\s*requestId/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/projects\/\$\(incoming\(\)\.convertedProjectId\)\)/);
});

test("Phase 02 #15 & #16: activityEvents are immutable and notifications enforce strict recipient privacy + self-only app-open due reminders", () => {
  assert.match(rules, /match\s+\/activityEvents\/\{eventId\}/);
  assert.match(rules, /match\s+\/notifications\/\{notificationId\}/);
  assert.match(rules, /existing\(\)\.recipientEmail\s*==\s*authEmail\(\)/);
  assert.match(rules, /incoming\(\)\.type\s+in\s+\['due_soon',\s*'overdue'\]\s*&&\s*incoming\(\)\.recipientEmail\s*==\s*authEmail\(\)\s*&&\s*isActiveMember\(\)/);
  assert.match(rules, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['read',\s*'updatedAt'\]\)/);
  assert.match(rules, /match\s+\/roster\/\{rosterId\}/);
});

test("Phase 03 #17: creativeDeliverables enforce discipline enum, RBAC, version lock, and linked project existence", () => {
  assert.match(rules, /match\s+\/creativeDeliverables\/\{deliverableId\}/);
  assert.match(rules, /isValidCreativeDeliverable\(incoming\(\)\)/);
  assert.match(rules, /data\.category\s+in\s+\['Graphic Design',\s*'Advertising & Promotions',\s*'Social & Paid Media',\s*'Video',\s*'Events'\]/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/projects\/\$\(incoming\(\)\.projectId\)\)/);
});

test("Phase 04 #18: productionSpecs, immutable deliverableVersions/versionReviews, and bounded non-script proofFiles", () => {
  assert.match(rules, /match\s+\/productionSpecs\/\{specId\}/);
  assert.match(rules, /isValidProductionSpec\(incoming\(\)\)/);
  assert.match(rules, /match\s+\/deliverableVersions\/\{versionId\}/);
  assert.match(rules, /isValidDeliverableVersion\(incoming\(\)\)/);
  assert.match(rules, /match\s+\/versionReviews\/\{reviewId\}/);
  assert.match(rules, /isValidVersionReview\(incoming\(\)\)/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/deliverableVersions\/\$\(incoming\(\)\.versionId\)\)/);
  assert.match(rules, /match\s+\/proofFiles\/\{proofId\}/);
  assert.match(rules, /isValidProofFile\(incoming\(\)\)/);
  assert.match(rules, /data\.sizeBytes\s+is\s+int\s+&&\s+data\.sizeBytes\s*>=\s*1\s+&&\s+data\.sizeBytes\s*<=\s*307200/);
  assert.match(rules, /data\.contentBase64\.size\(\)\s*<=\s*420000/);
  assert.match(rules, /isValidProofMimeType\(data\.mimeType\)/);
  assert.match(rules, /mime\s+in\s+\['image\/png',\s*'image\/jpeg',\s*'image\/webp',\s*'application\/pdf'\]/);
});

test("Phase 04 #19: assetLinks supports dual schema (legacy HTTPS 6-key and typed proof 8-key) and owner deletion cascade", () => {
  // Dual schema
  assert.match(rules, /data\.keys\(\)\.hasAll\(\['label',\s*'url',\s*'version',\s*'createdByUid',\s*'createdByName',\s*'createdAt'\]\)/);
  assert.match(rules, /data\.keys\(\)\.hasAll\(\['label',\s*'url',\s*'version',\s*'proofFileId',\s*'mimeType',\s*'createdByUid',\s*'createdByName',\s*'createdAt'\]\)/);
  assert.match(rules, /data\.url\s*==\s*'https:\/\/surasa\.local\/proof'/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/proofFiles\/\$\(data\.proofFileId\)\)/);
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/proofFiles\/\$\(data\.proofFileId\)\)\.data\.projectId\s*==\s*projectId/);
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/workspaces\/\$\(workspaceId\)\/proofFiles\/\$\(data\.proofFileId\)\)\.data\.mimeType\s*==\s*data\.mimeType/);

  // Owner cascade project deletion rules intact
  assert.match(rules, /allow\s+delete:\s*if\s+isVerifiedUser\(\)\s*&&\s*isValidWorkspaceId\(workspaceId\)\s*&&\s*isValidId\(projectId\)\s*&&\s*isWorkspaceOwner\(\);/);
});



test("Dynamic Project Builder validates typed project metadata and bounded product details", () => {
  assert.match(rules, /function\s+isValidProjectDetails\(details\)/);
  assert.match(rules, /data\.projectType\s+in\s+\[/);
  assert.match(rules, /details\.selectedVariantIds\.size\(\)\s*<=\s*34/);
  assert.match(rules, /'projectType',\s*'projectDetails'/);
  assert.match(rules, /'deliverableType',\s*'projectType',\s*'projectDetails',\s*'brief'/);
});

test("Product catalogue reference contains 34 pack options across the three catalogue categories", () => {
  assert.equal(productCatalog.length, 27);
  assert.equal(allProductVariants.length, 34);
  assert.deepEqual(
    [...new Set(productCatalog.map((product) => product.category))].sort(),
    ["Bottled Drinks", "Chilled Desserts", "Frozen Foods"].sort()
  );
  const pendingPackPhotos = allProductVariants.filter((variant) => variant.packPhotoPending);
  assert.deepEqual(pendingPackPhotos.map((variant) => variant.label).sort(), ["2 kg / Foil tray", "4 kg / Foil tray"]);
});
