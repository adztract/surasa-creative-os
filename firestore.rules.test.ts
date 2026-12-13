import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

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
  assert.match(rules, /data\.url\.matches\('\^https\?:\/\/\.\+'\)/);
  assert.match(rules, /allow\s+update,\s*delete:\s*if\s+false;/);
  assert.match(rules, /incoming\(\)\.action\s*==\s*'Approve'\s*&&\s*getAfter\(.*\)\.data\.stage\s*==\s*'Approved'/s);
  assert.match(rules, /incoming\(\)\.action\s*==\s*'Request Changes'\s*&&\s*getAfter\(.*\)\.data\.stage\s*==\s*'Changes Requested'/s);
});
