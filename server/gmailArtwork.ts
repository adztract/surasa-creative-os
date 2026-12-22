import { MAX_FINAL_IMAGES } from "../src/archive/model.ts";

const gmailBase = "https://gmail.googleapis.com/gmail/v1/users/me";
const maxFileBytes = 4 * 1024 * 1024;
const maxTotalBytes = 12 * 1024 * 1024;
const supportedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

interface MessageBody {
  size?: number;
  data?: string;
  attachmentId?: string;
}

interface MessagePart {
  filename?: string;
  mimeType?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: MessageBody;
  parts?: MessagePart[];
}

interface MailMessage {
  payload?: MessagePart;
  labelIds?: string[];
}

export interface GmailInbox {
  mailbox: string;
  sender: string;
}

export interface GmailArtworkConfig extends GmailInbox {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

class GmailArtworkError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function readGmailInbox(env: NodeJS.ProcessEnv): GmailInbox | null {
  const mailbox = env.GMAIL_ARTWORK_MAILBOX?.trim().toLowerCase();
  const sender = env.GMAIL_ARTWORK_SENDER?.trim().toLowerCase();
  const emailPattern = /^[a-z0-9_.+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  return mailbox && sender && emailPattern.test(mailbox) && emailPattern.test(sender) ? { mailbox, sender } : null;
}

export function readGmailArtworkConfig(env: NodeJS.ProcessEnv): GmailArtworkConfig | null {
  const inbox = readGmailInbox(env);
  const clientId = env.GMAIL_ARTWORK_CLIENT_ID?.trim();
  const clientSecret = env.GMAIL_ARTWORK_CLIENT_SECRET?.trim();
  const refreshToken = env.GMAIL_ARTWORK_REFRESH_TOKEN?.trim();
  return inbox && clientId && clientSecret && refreshToken
    ? { ...inbox, clientId, clientSecret, refreshToken } : null;
}

function header(part: MessagePart, name: string) {
  return part.headers?.find((item) => item.name.toLowerCase() === name)?.value ?? "";
}

function collectParts(part: MessagePart): MessagePart[] {
  return [part, ...(part.parts ?? []).flatMap(collectParts)];
}

async function requestJson<T>(url: string, init: RequestInit, request: typeof fetch): Promise<T> {
  const response = await request(url, { ...init, signal: AbortSignal.timeout(15_000) });
  if (response.status === 401) throw new GmailArtworkError(401, "Gmail access expired. Connect the artwork inbox again.");
  if (response.status === 403) throw new GmailArtworkError(403, "Check Gmail API access and allow read-only access to the artwork inbox.");
  if (!response.ok) throw new GmailArtworkError(502, "Gmail could not be read. Check the inbox authorization.");
  return await response.json() as T;
}

export interface GmailScanOptions {
  skipIds?: readonly string[];

}

export async function readLatestGmailArtwork(config: GmailArtworkConfig, request = fetch, options: GmailScanOptions = {}) {
  const token = await requestJson<{ access_token?: string }>("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
    }),
  }, request);
  if (!token.access_token) throw new GmailArtworkError(502, "Gmail did not return an access token.");
  return readGmailWithToken(config, token.access_token, request, options);
}

function canonicalMailbox(value: string) {
  const normal = value.toLowerCase();
  return normal.endsWith("@gmail.com") ? normal.split("@")[0].replaceAll(".", "") + "@gmail.com" : normal;
}

export async function readGmailWithToken(config: GmailInbox, accessToken: string, request = fetch, options: GmailScanOptions = {}) {
  if (!accessToken || accessToken.length > 8192 || /\s/.test(accessToken)) {
    throw new GmailArtworkError(401, "Connect the dedicated Gmail inbox first.");
  }
  function gmail<T>(endpoint: string) {
    return requestJson<T>(gmailBase + endpoint, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }, request);
  }

  const profile = await gmail<{ emailAddress?: string }>("/profile");
  if (!profile.emailAddress || canonicalMailbox(profile.emailAddress) !== canonicalMailbox(config.mailbox)) {
    throw new GmailArtworkError(503, "The connected Google account is not the configured artwork inbox.");
  }

  const query = new URLSearchParams({
    q: `from:${config.sender} has:attachment newer_than:7d`,
    labelIds: "INBOX",
    maxResults: "50",
  });
  const listing = await gmail<{ messages?: Array<{ id: string }> }>(`/messages?${query}`);
  let id = "";
  for (const entry of listing.messages ?? []) {
    if (!/^[a-zA-Z0-9_-]{1,96}$/.test(entry.id) || options.skipIds?.includes(entry.id)) continue;
    id = entry.id;
    break;
  }
  if (!id) throw new GmailArtworkError(404, "No new artwork in the latest 50 matching emails from the last seven days.");
  const message = await gmail<MailMessage>(`/messages/${id}?format=full`);
  const root = message.payload;
  if (!root || !message.labelIds?.includes("INBOX")) {
    throw new GmailArtworkError(404, "The artwork email is no longer in the inbox.");
  }
  const from = header(root, "from").trim().toLowerCase();
  const sender = from.match(/^(?:"[^"]*"|[^<>,"]*)\s*<([^<>]+)>$/)?.[1] ?? from;
  if (root.headers?.filter((field) => field.name.toLowerCase() === "from").length !== 1 || sender !== config.sender) throw new GmailArtworkError(403, "This email does not match the configured sender.");

  const auth = (root.headers ?? []).find(({ name, value }) =>
    name.toLowerCase() === "authentication-results" && /^mx\.google\.com[;\s]/i.test(value.trim()))?.value;
  if (auth && /\bdmarc=fail\b/i.test(auth)) {
    throw new GmailArtworkError(403, "Gmail could not authenticate the sender.");
  }

  const parts = collectParts(root);
  const attachments = parts.filter((part) => part.filename && !/^inline\b/i.test(header(part, "content-disposition")));
  if (!attachments.length || attachments.length > MAX_FINAL_IMAGES
    || attachments.some((part) => !supportedMimeTypes.has(part.mimeType ?? ""))) {
    throw new GmailArtworkError(422, "Send one to four PNG, JPEG or WebP attachments to import this message.");
  }
  const sizes = attachments.map(({ body }) => body?.size ?? 0);
  if (sizes.some((size) => !Number.isInteger(size) || size < 1 || size > maxFileBytes)
    || sizes.reduce((sum, size) => sum + size, 0) > maxTotalBytes) {
    throw new GmailArtworkError(422, "Use images up to 4 MB each and 12 MB total. Original files remain in Gmail.");
  }
  const images = await Promise.all(attachments.map(async (part) => {
    const body = part.body!;
    const attachment = body.attachmentId
      ? await gmail<MessageBody>(`/messages/${id}/attachments/${encodeURIComponent(body.attachmentId)}`)
      : body;
    if (!attachment.data || attachment.data.length > Math.ceil(maxFileBytes / 3) * 4
      || !/^[A-Za-z0-9_-]+={0,2}$/.test(attachment.data)) {
      throw new GmailArtworkError(422, "An attachment was missing or invalid.");
    }
    const bytes = Buffer.from(attachment.data, "base64url");
    if (bytes.length !== body.size) throw new GmailArtworkError(422, "An attachment size did not match.");
    return { name: part.filename!.slice(0, 180), mimeType: part.mimeType!, data: bytes.toString("base64") };
  }));
  const plainText = parts.find((part) => part.mimeType === "text/plain" && !part.filename)?.body?.data;
  return {
    id,
    subject: header(root, "subject").trim().slice(0, 500),
    text: plainText ? Buffer.from(plainText.slice(0, 16_000), "base64url").toString("utf8").trim().slice(0, 3000) : "",
    images,
  };
}

export function gmailArtworkFailure(error: unknown) {
  return error instanceof GmailArtworkError
    ? { status: error.status, message: error.message }
    : { status: 502, message: "Gmail artwork could not be imported. Retry after checking the inbox connection." };
}
