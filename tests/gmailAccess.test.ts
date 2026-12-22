import { strict as assert } from "node:assert";
import { test } from "node:test";
import { authorizeWorkspaceRequest } from "../server/authGuard.ts";

const config = { projectId: "example", firestoreDatabaseId: "example" };

test("only verified active workspace owners can import artwork", async () => {
  for (const [role,status,email_verified,expected] of [
    ["owner","active",true,true], ["editor","active",true,false], ["viewer","active",true,false],
    ["owner","revoked",true,false], ["owner","active",false,false],
  ] as const) {
    const result = await authorizeWorkspaceRequest({
      authHeader: "Bearer testing", config, requiredRoles: ["owner"],
      verifyIdToken: async () => ({ uid: "example", email: "test@example.org", email_verified }),
      fetchImpl: async () => Response.json({ fields: { role: { stringValue: role }, status: { stringValue: status } } }),
    });
    assert.equal(result.ok, expected);
  }
});
