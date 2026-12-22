import assert from "node:assert/strict";
import test from "node:test";
import { readArchiveAnalysisInput } from "../server/archiveAnalysis.ts";

const png = {
  mimeType: "image/png",
  data: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
};

test("final-work analysis keeps valid image inputs and bounded project metadata", () => {
  const input = readArchiveAnalysisInput({
    notes: "Finished a poster",
    images: [png],
    projects: [
      { id: "proj-123", brand: "Pearly Feeds", name: "Poster", category: "Print", brief: "Private project brief" },
      { id: "../bad-id", name: "Invalid" },
    ],
  });
  assert.deepEqual(input?.parts, [{ inlineData: png }]);
  assert.deepEqual(input?.candidates, [{ id: "proj-123", brand: "Pearly Feeds", name: "Poster", category: "Print" }]);
});

test("final-work analysis rejects missing, excessive and mismatched image inputs", () => {
  assert.equal(readArchiveAnalysisInput({ projects: [], images: [] }), null);
  assert.equal(readArchiveAnalysisInput({ projects: [], images: Array(5).fill(png) }), null);
  assert.equal(readArchiveAnalysisInput({ projects: [], images: [{ ...png, mimeType: "image/jpeg" }] }), null);
  assert.equal(readArchiveAnalysisInput({ projects: [], images: [{ ...png, data: "bad?base64" }] }), null);
});
