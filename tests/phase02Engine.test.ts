import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysToDateStr,
  diffCalendarDays,
  getColomboTodayDateStr,
  getColomboWeekDates,
  isValidDateOnly,
} from "../src/utils/colomboTime.js";
import { rankWorkspaceTasks } from "../src/utils/priorityEngine.js";
import {
  buildDraftProjectFromInboxRequest,
  buildDueNotificationCandidates,
  makeDeterministicConvertedProjectId,
  makeDueNotificationId,
} from "../src/services/operationsDb.js";
import type { InboxRequest, WorkspaceTask } from "../src/types.js";

function makeTask(overrides: Partial<WorkspaceTask> = {}): WorkspaceTask {
  return {
    id: overrides.id ?? "task-1",
    title: overrides.title ?? "Sample Task",
    description: "",
    projectId: "",
    projectName: "",
    assigneeEmail: "designer@surasa.lk",
    assigneeName: "Designer",
    dueDate: "",
    scheduledDate: "",
    priority: "Medium",
    status: "Todo",
    archived: false,
    version: 1,
    createdByUid: "u1",
    createdByName: "Lead",
    updatedByUid: "u1",
    updatedByName: "Lead",
    createdAt: "2026-12-10T06:00:00.000Z",
    updatedAt: "2026-12-10T06:00:00.000Z",
    ...overrides,
  };
}

test("Asia/Colombo date utilities handle UTC+05:30 midnight rollover accurately", () => {
  // 2026-12-12T18:29:59Z == 2026-12-12 23:59:59 Asia/Colombo
  const beforeMidnightColombo = new Date("2026-12-12T18:29:59.000Z");
  assert.equal(getColomboTodayDateStr(beforeMidnightColombo), "2026-12-12");

  // 2026-12-12T18:30:00Z == 2026-12-13 00:00:00 Asia/Colombo
  const atMidnightColombo = new Date("2026-12-12T18:30:00.000Z");
  assert.equal(getColomboTodayDateStr(atMidnightColombo), "2026-12-13");

  assert.equal(diffCalendarDays("2026-12-15", "2026-12-13"), 2);
  assert.equal(diffCalendarDays("2026-12-11", "2026-12-13"), -2);
  assert.equal(diffCalendarDays("2026-12-13", "2026-12-13"), 0);

  assert.equal(addDaysToDateStr("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysToDateStr("2026-01-01", -1), "2025-12-31");

  assert.equal(isValidDateOnly("2026-02-28"), true);
  assert.equal(isValidDateOnly("2026-02-30"), false);
  assert.equal(isValidDateOnly("bad-date"), false);

  // 2026-12-13 is a Sunday; week Monday..Sunday is Dec 7..Dec 13
  assert.deepEqual(getColomboWeekDates("2026-12-13"), [
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-12",
    "2026-12-13",
  ]);
});

test("Smart Priority Engine ranks deterministically by overdue/due, manual priority, blocked/done status, and stable tie-break", () => {
  const today = "2026-12-13";
  const overdueHigh = makeTask({
    id: "t-overdue-high",
    title: "Overdue Print Proof",
    priority: "High",
    dueDate: "2026-12-11",
    status: "In Progress",
  });
  const dueTodayMed = makeTask({
    id: "t-today-med",
    title: "Due Today Social Cut",
    priority: "Medium",
    dueDate: "2026-12-13",
    status: "Todo",
  });
  const blockedSameUrgency = makeTask({
    id: "t-blocked",
    title: "Blocked Spec Check",
    priority: "Medium",
    dueDate: "2026-12-13",
    status: "Blocked",
  });
  const doneUrgent = makeTask({
    id: "t-done",
    title: "Completed Overdue Task",
    priority: "High",
    dueDate: "2026-12-10",
    status: "Done",
  });
  const tieA = makeTask({
    id: "t-tie-a",
    title: "Tie A",
    priority: "Low",
    dueDate: "2026-12-20",
    status: "Todo",
    createdAt: "2026-12-10T06:00:00.000Z",
  });
  const tieB = makeTask({
    id: "t-tie-b",
    title: "Tie B",
    priority: "Low",
    dueDate: "2026-12-20",
    status: "Todo",
    createdAt: "2026-12-10T06:00:00.000Z",
  });

  const forward = rankWorkspaceTasks(
    [doneUrgent, tieB, blockedSameUrgency, dueTodayMed, tieA, overdueHigh],
    today
  );
  const reversed = rankWorkspaceTasks(
    [overdueHigh, tieA, dueTodayMed, blockedSameUrgency, tieB, doneUrgent],
    today
  );

  // Order must be identical regardless of input order (stable tie-break)
  assert.deepEqual(
    forward.map((r) => r.task.id),
    reversed.map((r) => r.task.id)
  );
  assert.deepEqual(
    forward.map((r) => r.task.id),
    ["t-overdue-high", "t-today-med", "t-blocked", "t-tie-a", "t-tie-b", "t-done"]
  );

  assert.match(forward[0].rankReason, /2d overdue/);
  assert.match(forward[0].rankReason, /High priority/);
  assert.match(forward[2].rankReason, /Blocked/);
  assert.match(forward[5].rankReason, /Completed/);
});

test("Work Inbox reversible draft preview and deterministic project conversion ID prevent duplicate conversions", () => {
  const req: InboxRequest = {
    id: "req-123",
    title: "Pearly Feeds Festive Sleeve",
    requesterName: "Brand Team",
    campaignBrand: "Pearly Feeds",
    deliverableType: "Packaging",
    summary: "Need festive carton sleeve before January retail drop.",
    requestedDueDate: "2026-12-28",
    priority: "High",
    triageStatus: "Triaged",
    triageNote: "Include barcode quiet zone check",
    convertedProjectId: "",
    version: 2,
    createdByUid: "u1",
    createdByName: "Lead",
    updatedByUid: "u1",
    updatedByName: "Lead",
    createdAt: "2026-12-12T05:00:00.000Z",
    updatedAt: "2026-12-12T05:00:00.000Z",
  };

  const draft = buildDraftProjectFromInboxRequest(req);
  assert.equal(draft.values.name, "Pearly Feeds Festive Sleeve");
  assert.equal(draft.values.stage, "Brief");
  assert.equal(draft.checklistLabels.length, 3);
  assert.match(draft.values.brief, /Requester: Brand Team/);
  // Building draft does not mutate source request
  assert.equal(req.triageStatus, "Triaged");
  assert.equal(req.convertedProjectId, "");

  // Deterministic conversion ID ensures idempotency across retries/concurrent clicks
  assert.equal(makeDeterministicConvertedProjectId(req.id), "from-req-req-123");
  assert.equal(makeDeterministicConvertedProjectId(req.id), "from-req-req-123");
});

test("Notifications filter strictly to recipient, skip archived/done tasks, and generate deterministic deduplication IDs", () => {
  const today = "2026-12-13";
  const tasks: WorkspaceTask[] = [
    makeTask({
      id: "t-ovd",
      title: "Late Dieline",
      assigneeEmail: "editor@surasa.lk",
      dueDate: "2026-12-11",
      status: "In Progress",
    }),
    makeTask({
      id: "t-soon",
      title: "Tomorrow Cutdown",
      assigneeEmail: "editor@surasa.lk",
      dueDate: "2026-12-14",
      status: "Todo",
    }),
    makeTask({
      id: "t-other-user",
      title: "Other Teammate Task",
      assigneeEmail: "other@surasa.lk",
      dueDate: "2026-12-11",
      status: "Todo",
    }),
    makeTask({
      id: "t-done",
      title: "Finished Task",
      assigneeEmail: "editor@surasa.lk",
      dueDate: "2026-12-11",
      status: "Done",
    }),
    makeTask({
      id: "t-archived",
      title: "Archived Task",
      assigneeEmail: "editor@surasa.lk",
      dueDate: "2026-12-11",
      archived: true,
    }),
  ];

  const editorAlerts = buildDueNotificationCandidates(
    tasks,
    today,
    "Editor@Surasa.lk",
    "surasa-primary"
  );
  assert.equal(editorAlerts.length, 2);
  assert.deepEqual(
    editorAlerts.map((a) => a.type).sort(),
    ["due_soon", "overdue"]
  );
  assert.ok(editorAlerts.every((a) => a.recipientEmail === "editor@surasa.lk"));

  // Same inputs yield identical dedupe IDs; different dates/users/workspaces yield distinct IDs
  const id1 = makeDueNotificationId("surasa-primary", "t-ovd", today, "overdue", "editor@surasa.lk");
  const id2 = makeDueNotificationId("surasa-primary", "t-ovd", today, "overdue", "Editor@Surasa.lk");
  const idNextDay = makeDueNotificationId("surasa-primary", "t-ovd", "2026-12-14", "overdue", "editor@surasa.lk");
  const idDemo = makeDueNotificationId("surasa-demo", "t-ovd", today, "overdue", "editor@surasa.lk");

  assert.equal(id1, id2);
  assert.notEqual(id1, idNextDay);
  assert.notEqual(id1, idDemo);
  assert.match(id1, /^[a-zA-Z0-9_\-]+$/);
  assert.ok(id1.length <= 128);
});
