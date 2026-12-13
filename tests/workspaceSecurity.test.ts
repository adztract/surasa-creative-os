import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeWorkspaceRequest,
  extractBearerToken,
  matchesConfiguredOwnerEmail,
  normalizeEmail,
  verifyBearerIdentity,
  type VerifyIdTokenFn,
} from "../server/authGuard.js";
import {
  buildImportPreview,
  sanitizeFirestoreId,
  validateLegacyImportJson,
} from "../src/services/legacyImport.js";
import type { Project } from "../src/types.js";

const MOCK_CONFIG = {
  projectId: "demo-project",
  firestoreDatabaseId: "demo-db",
};

function makeFetchMock(status: number, role = "editor", memberStatus = "active"): typeof fetch {
  return (async () =>
    new Response(
      JSON.stringify({
        fields: {
          role: { stringValue: role },
          status: { stringValue: memberStatus },
          displayName: { stringValue: "Test User" },
        },
      }),
      { status, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;
}

test("extractBearerToken and normalizeEmail validate inputs strictly", () => {
  assert.equal(extractBearerToken("Bearer abc.def.ghi"), "abc.def.ghi");
  assert.equal(extractBearerToken("Basic abc"), null);
  assert.equal(extractBearerToken(undefined), null);

  assert.equal(normalizeEmail("  Designer@Surasa.lk "), "designer@surasa.lk");
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeEmail(""), null);
});

test("matchesConfiguredOwnerEmail only matches exact configured email and never opens domains", () => {
  assert.equal(matchesConfiguredOwnerEmail("owner@surasa.lk", "Owner@Surasa.lk"), true);
  assert.equal(matchesConfiguredOwnerEmail("stranger@gmail.com", "owner@surasa.lk"), false);
  assert.equal(matchesConfiguredOwnerEmail("stranger@gmail.com", ""), false);
  assert.equal(matchesConfiguredOwnerEmail("stranger@gmail.com", undefined), false);
});

test("verifyBearerIdentity rejects missing tokens, invalid tokens, and unverified emails", async () => {
  const validVerifier: VerifyIdTokenFn = async () => ({
    uid: "uid-1",
    email: "User@Surasa.lk",
    email_verified: true,
    name: "Studio User",
  });

  const missing = await verifyBearerIdentity(undefined, validVerifier);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 401);

  const failingVerifier: VerifyIdTokenFn = async () => {
    throw new Error("expired");
  };
  const invalid = await verifyBearerIdentity("Bearer bad-token", failingVerifier);
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.status, 401);

  const unverifiedVerifier: VerifyIdTokenFn = async () => ({
    uid: "uid-2",
    email: "unverified@gmail.com",
    email_verified: false,
  });
  const unverified = await verifyBearerIdentity("Bearer valid-token", unverifiedVerifier);
  assert.equal(unverified.ok, false);
  if (!unverified.ok) assert.equal(unverified.status, 403);

  const ok = await verifyBearerIdentity("Bearer good-token", validVerifier);
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.identity.email, "user@surasa.lk");
    assert.equal(ok.identity.uid, "uid-1");
  }
});

test("authorizeWorkspaceRequest enforces membership and owner/editor/viewer role boundaries", async () => {
  const verifier: VerifyIdTokenFn = async () => ({
    uid: "uid-1",
    email: "member@surasa.lk",
    email_verified: true,
    name: "Member",
  });

  // Uninvited user -> 403 ACCESS_DENIED
  const uninvited = await authorizeWorkspaceRequest({
    authHeader: "Bearer tok",
    config: MOCK_CONFIG,
    verifyIdToken: verifier,
    fetchImpl: makeFetchMock(403),
  });
  assert.equal(uninvited.ok, false);
  if (!uninvited.ok) {
    assert.equal(uninvited.status, 403);
    assert.equal(uninvited.code, "ACCESS_DENIED");
  }

  // Revoked member -> 403 MEMBERSHIP_REVOKED
  const revoked = await authorizeWorkspaceRequest({
    authHeader: "Bearer tok",
    config: MOCK_CONFIG,
    verifyIdToken: verifier,
    fetchImpl: makeFetchMock(200, "editor", "revoked"),
  });
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.code, "MEMBERSHIP_REVOKED");

  // Viewer denied on editor-required route (/api/ai/generate)
  const viewerWrite = await authorizeWorkspaceRequest({
    authHeader: "Bearer tok",
    requiredRoles: ["owner", "editor"],
    config: MOCK_CONFIG,
    verifyIdToken: verifier,
    fetchImpl: makeFetchMock(200, "viewer", "active"),
  });
  assert.equal(viewerWrite.ok, false);
  if (!viewerWrite.ok) assert.equal(viewerWrite.code, "INSUFFICIENT_ROLE");

  // Viewer allowed on read/session route
  const viewerSession = await authorizeWorkspaceRequest({
    authHeader: "Bearer tok",
    config: MOCK_CONFIG,
    verifyIdToken: verifier,
    fetchImpl: makeFetchMock(200, "viewer", "active"),
  });
  assert.equal(viewerSession.ok, true);

  // Editor allowed on AI generation route
  const editorWrite = await authorizeWorkspaceRequest({
    authHeader: "Bearer tok",
    requiredRoles: ["owner", "editor"],
    config: MOCK_CONFIG,
    verifyIdToken: verifier,
    fetchImpl: makeFetchMock(200, "editor", "active"),
  });
  assert.equal(editorWrite.ok, true);
});

test("legacyImport validates JSON, rejects unsafe URLs, and detects collisions safely", () => {
  const invalidJson = validateLegacyImportJson("{bad");
  assert.equal(invalidJson.projects.length, 0);
  assert.ok(invalidJson.errors.length > 0);

  const rawBackup = JSON.stringify([
    {
      id: "proj-101",
      name: "Ginger Biscuit Carton",
      campaignBrand: "Surasa Bakery",
      deliverableType: "Packaging",
      brief: "Warm craft finish",
      dueDate: "2026-12-30",
      priority: "High",
      stage: "In Design",
      checklist: [{ id: "c1", label: "Check bleed", completed: true }],
      assetLinks: [
        { id: "a1", label: "Valid", url: "https://example.com/spec", version: "v1.0" },
        { id: "a2", label: "XSS", url: "javascript:alert(1)", version: "v1.0" },
      ],
      reviews: [{ id: "r1", action: "Comment", author: "Lead", note: "Looks good" }],
    },
  ]);

  const validated = validateLegacyImportJson(rawBackup);
  assert.equal(validated.projects.length, 1);
  // Unsafe javascript: URL rejected while valid project & safe link kept
  assert.equal(validated.projects[0].assetLinks.length, 1);
  assert.ok(validated.errors.some((e) => e.includes("safe http(s) URL")));

  const existing: Project[] = [
    {
      ...validated.projects[0],
      updatedAt: "2026-12-10T00:00:00.000Z",
    },
  ];
  const preview = buildImportPreview(validated.projects, existing);
  assert.equal(preview[0].status, "id_collision");
  assert.equal(preview[0].action, "skip");

  assert.equal(sanitizeFirestoreId("proj/../../bad id!", "fallback", 0), "proj-bad-id");
});
