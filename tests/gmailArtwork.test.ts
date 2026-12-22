import { strict as assert } from "node:assert";
import { test } from "node:test";
import { gmailArtworkFailure, readGmailArtworkConfig, readLatestGmailArtwork, readGmailWithToken, readGmailInbox } from "../server/gmailArtwork.ts";

import { MAX_PDF_BYTES, previewPages } from "../src/archive/model.ts";

const config = {
  mailbox: "artwork@example.test",
  sender: "designer@example.test",
  clientId: "id",
  clientSecret: "secret",
  refreshToken: "refresh",
};
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function fakeGmail({ account = config.mailbox, sender = config.sender, bytes = png, size = png.length, mimeType = "image/png", filename = "label.png" } = {}) {
  const requests: string[] = [];
  const request: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    requests.push(url.pathname);
    if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "test" });
    assert.deepEqual(init?.headers, { Authorization: "Bearer test" });
    if (url.pathname.endsWith("/profile")) return Response.json({ emailAddress: account });
    if (url.pathname.includes("/attachments/")) return Response.json({ data: bytes.toString("base64url") });
    if (url.searchParams.get("format") === "full") return Response.json({
      labelIds: ["INBOX"],
      payload: {
        headers: [{ name: "From", value: `Designer <${sender}>` }, { name: "Subject", value: "Pearly Feeds label" }],
        parts: [
          { mimeType: "text/plain", body: { data: Buffer.from("Final artwork").toString("base64url") } },
          { mimeType, filename, body: { size, attachmentId: "asset" } },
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

test("never returns a provider error body to the app", async () => {
  const fake: typeof fetch = async () => Response.json({ detail: "hidden-credential" }, { status: 401 });
  await assert.rejects(readLatestGmailArtwork(config, fake), (error) => {
    const result = gmailArtworkFailure(error);
    return !result.message.includes("hidden-credential") && [401,502].includes(result.status);
  });
});

test("an empty inbox is distinct from a failed authorization", async () => {
  const { request } = fakeGmail();
  await assert.rejects(readLatestGmailArtwork(config, (input, init) =>
    String(input).includes("/messages?") ? Promise.resolve(Response.json({})) : request(input, init)
  ), (error) => gmailArtworkFailure(error).status === 404);
});

test("ignores saved and skipped messages without fetching their attachments", async () => {
  const { request, requests } = fakeGmail();
  const result = await readLatestGmailArtwork(config, (input, init) =>
    String(input).includes("/messages?") ? Promise.resolve(Response.json({
      messages: [{ id: "saved" }, { id: "skip" }, { id: "pending" }],
    })) : request(input, init), {
    skipIds: ["saved", "skip"],
  });
  assert.equal(result.id, "pending");
  assert.equal(requests.some((path) => path.includes("/saved") || path.includes("/skip")), false);
});

test("the separate inbox session checks the profile before searching, without a stored refresh token", async () => {
  const { request, requests } = fakeGmail({ account: "dedicatedinbox@gmail.com" });
  const inbox = readGmailInbox({ GMAIL_ARTWORK_MAILBOX: "dedicated.inbox@gmail.com", GMAIL_ARTWORK_SENDER: config.sender });
  assert.ok(inbox);
  assert.equal((await readGmailWithToken(inbox, "test", request)).subject, "Pearly Feeds label");
  assert.ok(requests[0].endsWith("/profile"));
  assert.ok(!requests.includes("/token"));
  assert.equal(readGmailInbox({ GMAIL_ARTWORK_MAILBOX: config.mailbox, GMAIL_ARTWORK_SENDER: "anyone OR another" }), null);
});

test("a message with multiple senders or failed domain authentication never reaches the attachment step", async () => {
  for (const extra of [{ name: "From", value: "other@example.test" }, { name: "Authentication-Results", value: "mx.google.com; dmarc=fail" }]) {
    const { request, requests } = fakeGmail();
    await assert.rejects(readGmailWithToken(config, "test", async (input, init) => {
      const response = await request(input, init);
      if (!String(input).includes("format=full")) return response;
      const obj = await response.json();
      obj.payload.headers.push(extra);
      return Response.json(obj);
    }), (error) => gmailArtworkFailure(error).status === 403);
    assert.ok(!requests.some((path) => path.includes("/attachments/")));
  }
});

test("imports PDF artwork above the image limit without including the inline signature", async () => {
  const bytes = Buffer.alloc(15 * 1024 * 1024, 32);
  bytes.write("%PDF-1.7");
  const { request } = fakeGmail({ bytes, size: bytes.length, mimeType: "application/pdf", filename: "catalogue.pdf" });
  const result = await readGmailWithToken(config, "test", request);
  assert.equal(result.images.length, 1);
  const [file] = result.images;
  assert.equal(file.mimeType, "application/pdf");
  assert.equal(file.name, "catalogue.pdf");
  assert.ok(Buffer.from(file.data, "base64").equals(bytes));
});

test("rejects an oversized PDF before transfer and validates the PDF header after transfer", async () => {
  for (const size of [MAX_PDF_BYTES + 1, png.length]) {
    const { request, requests } = fakeGmail({ size, mimeType: "application/pdf", filename: "bad.pdf" });
    await assert.rejects(readGmailWithToken(config, "test", request), error => gmailArtworkFailure(error).status === 422);
    assert.equal(requests.some(path => path.includes("/attachments/")), size === png.length);
  }
});

test("the combined PDF and image budget is enforced before any download", async () => {
  const { request, requests } = fakeGmail({ size: MAX_PDF_BYTES, mimeType: "application/pdf", filename: "catalogue.pdf" });
  await assert.rejects(readGmailWithToken(config, "test", async (input, init) => {
    const response = await request(input, init);
    if (!String(input).includes("format=full")) return response;
    const msg = await response.json();
    msg.payload.parts.push({ mimeType: "image/png", filename: "logo.png", body: { size: png.length, attachmentId: "logo" } });
    return Response.json(msg);
  }), error => gmailArtworkFailure(error).status === 422);
  assert.ok(!requests.some(path => path.includes("/attachments/")));
});

test("selects representative pages within the available preview slots", () => {
  assert.deepEqual(previewPages(1, 4), [1]);
  assert.deepEqual(previewPages(2, 4), [1, 2]);
  assert.deepEqual(previewPages(8, 8), [1, 3, 6, 8]);
  assert.deepEqual(previewPages(13, 4), [1, 5, 9, 13]);
  assert.deepEqual(previewPages(13, 2), [1, 13]);
  assert.deepEqual(previewPages(13, 1), [1]);
  assert.throws(() => previewPages(0, 2));
  assert.throws(() => previewPages(3, 0));
});
