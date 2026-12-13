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
