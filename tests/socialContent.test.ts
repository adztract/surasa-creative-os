import test from "node:test";
import assert from "node:assert/strict";
import { buildAiUserPrompt, validateAiRequestPayload } from "../server/aiContract.ts";
import { calendarDates, isSocialPost, parseContentPlan, productionTaskId, shiftMonth, type ContentIdea } from "../src/social/content.ts";

const idea: ContentIdea = {
  title: "Ice coffee teaser",
  campaign: "Awareness",
  format: "Reel",
  platform: "Instagram",
  artworkDue: "2026-12-30",
  publishDate: "2027-01-03",
  direction: "Open with the sound of ice.",
  rationale: "Build interest ahead of launch.",
};

test("calendar keeps complete Monday–Sunday weeks across month and year boundaries", () => {
  const dates = calendarDates("2027-01");
  assert.equal(dates[0], "2026-12-28");
  assert.equal(dates.at(-1), "2027-01-31");
  assert.equal(dates.length % 7, 0);
  assert.ok(calendarDates("2028-02").includes("2028-02-29"));
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
});

test("AI plans accept prior-month artwork and discard duplicate, invalid or off-month posts", () => {
  assert.deepEqual(parseContentPlan([
    idea, { ...idea, title: " Ice Coffee Teaser " },
    { ...idea, publishDate: "2027-02-01" },
    { ...idea, artworkDue: "2027-01-05" },
    { ...idea, publishDate: "2027-01-33" },
    { ...idea, platform: "Unknown platform" }, null,
  ], "2027-01"), [idea]);
  assert.ok(isSocialPost({ ...idea, brand: "Pearly Feeds", status: "Planned", deliverableId: "" }));
  assert.equal(isSocialPost({ ...idea, brand: "", status: "Planned", deliverableId: "" }), false);
});

test("monthly AI requests require a valid planning month and preserve brief context", () => {
  const raw = {
    projectName: "January social content", campaignBrand: "Pearly Feeds", deliverableType: "Social",
    outputType: "monthly_social_plan", brief: "Build awareness", creativeContext: "Launch on January 10",
    language: "Sinhala", targetMonth: "2027-01",
  };
  assert.equal(validateAiRequestPayload({ ...raw, targetMonth: "2027-13" }).ok, false);
  assert.equal(validateAiRequestPayload({ ...raw, brief: "" }).ok, false);
  const result = validateAiRequestPayload(raw);
  if (!result.ok) assert.fail(result.error);
  assert.match(buildAiUserPrompt(result.data), /Target month: 2027-01/);
  assert.match(buildAiUserPrompt(result.data), /Launch on January 10/);
});

test("each post and production step has a stable, unique workspace task ID", () => {
  assert.equal(productionTaskId("post1", "proof"), productionTaskId("post1", "proof"));
  assert.notEqual(productionTaskId("post1", "proof"), productionTaskId("post2", "proof"));
  assert.notEqual(productionTaskId("post1", "proof"), productionTaskId("post1", "copy"));
});
