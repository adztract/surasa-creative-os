import { strict as assert } from "node:assert";
import { test } from "node:test";
import { gmailArtworkFailure, readGmailArtworkConfig, readLatestGmailArtwork } from "../server/gmailArtwork.ts";

const config = {
  mailbox: "artwork@example.test",
  sender: "designer@example.test",
  clientId: "id",
  clientSecret: "secret",
  refreshToken: "refresh",
};
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function fakeGmail({ account = config.mailbox, sender = config.sender, size = png.length } = {}) {
  const requests: string[] = [];
  const request: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push(url.pathname);
    if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "test" });
    assert.deepEqual(init?.headers, { Authorization: "Bearer test" });
    if (url.pathname.endsWith("/profile")) return Response.json({ emailAddress: account });
    if (url.pathname.includes("/attachments/")) return Response.json({ data: png.toString("base64url") });
    if (url.searchParams.get("format") === "full") return Response.json({
      labelIds: ["INBOX"],
      payload: {
        headers: [{ name: "From", value: `Designer <${sender}>` }, { name: "Subject", value: "Pearly Feeds label" }],
        parts: [
          { mimeType: "text/plain", body: { data: Buffer.from("Final artwork").toString("base64url") } },
          { mimeType: "image/png", filename: "label.png", body: { size, attachmentId: "asset" } },
          { mimeType: "image/png", filename: "signature.png", headers: [{ name: "Content-Disposition", value: "inline" }] },
        ],
      },
    });
    assert.equal(url.searchParams.get("labelIds"), "INBOX");
    return Response.json({ messages: [{ id: "message-1" }] });
  };
  return { request, requests };
}

test("imports attachment bytes and skips inline images", async () => {
  const { request } = fakeGmail();
  assert.deepEqual(await readLatestGmailArtwork(config, request), {
    id: "message-1",
    subject: "Pearly Feeds label",
    text: "Final artwork",
    images: [{ name: "label.png", mimeType: "image/png", data: png.toString("base64") }],
  });
});

test("checks the configured mailbox before searching it", async () => {
  const { request, requests } = fakeGmail({ account: "other@example.test" });
  await assert.rejects(readLatestGmailArtwork(config, request), (error) => gmailArtworkFailure(error).status === 503);
  assert.equal(requests.length, 2);
});

test("rejects a wrong sender or oversized attachment before downloading bytes", async () => {
  for (const options of [
    { sender: "unlisted@example.test", status: 403 },
    { size: 5 * 1024 * 1024, status: 422 },
  ]) {
    const { request, requests } = fakeGmail(options);
    await assert.rejects(readLatestGmailArtwork(config, request), (error) => gmailArtworkFailure(error).status === options.status);
    assert.equal(requests.some((path) => path.includes("/attachments/")), false);
  }
});

test("leaves import disabled without complete Gmail configuration", () => {
  assert.equal(readGmailArtworkConfig({}), null);
});
