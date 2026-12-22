import { collection, documentId, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../firebase";

export type MailConnection = { mailbox: string; sender: string; serverConnected: boolean; clientId: string };
export type MailArtwork = {
  id: string;
  subject: string;
  text: string;
  images: { name: string; mimeType: string; data: string }[];
};

export function watchGmailReceipts(receive: (ids: string[]) => void, onError: () => void) {
  const events = collection(db, "workspaces", "surasa-primary", "activityEvents");
  const prefix = "final-gmail-";
  return onSnapshot(query(events, where(documentId(), ">=", prefix), where(documentId(), "<", "final-gmail."),
    orderBy(documentId(), "desc"), limit(400)), { includeMetadataChanges: true }, (snapshot) => {
    if (!snapshot.metadata.fromCache) receive(snapshot.docs.map((entry) => entry.id.slice(prefix.length)));
  }, onError);
}

export class MailError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function mailRequest<T>(getAuthToken: () => Promise<string | null>, data: object): Promise<T> {
  const token = await getAuthToken();
  if (!token) throw new MailError(401, "Sign in again to import artwork.");
  const response = await fetch("/api/completed-work/import-gmail", {
    method: "POST", cache: "no-store", redirect: "error",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(75_000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new MailError(response.status, result?.error || "Gmail could not be imported.");
  return result as T;
}

type TokenResult = { access_token?: string; scope?: string; error?: string };
type GoogleIdentity = {
  accounts?: {
    oauth2?: {
      initTokenClient(options: {
        client_id: string; scope: string; login_hint: string; include_granted_scopes: boolean;
        prompt: string; callback: (result: TokenResult) => void; error_callback: () => void;
      }): { requestAccessToken(): void }
    }
  }
};

const gis = () => (window as Window & { google?: GoogleIdentity }).google?.accounts?.oauth2;
const gmailScope = "https://www.googleapis.com/auth/gmail.readonly";
let loading: Promise<void> | null = null;

export function prepareGoogleSignIn() {
  if (gis()) return Promise.resolve();
  if (!loading) loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    const fail = () => {
      loading = null;
      script.remove();
      reject(new Error("Google sign-in could not load. Check the browser connection and try again."));
    };
    script.onload = () => gis() ? resolve() : fail();
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

// Called directly from a click. This never switches the workspace's Firebase identity.
export function authorizeInbox(connection: MailConnection): Promise<string> {
  return new Promise((resolve, reject) => {
    const oauth = gis();
    if (!oauth) return reject(new Error("Google sign-in is still loading. Try again."));
    const client = oauth.initTokenClient({
      client_id: connection.clientId,
      scope: gmailScope,
      include_granted_scopes: false,
      login_hint: connection.mailbox,
      prompt: "select_account",
      error_callback: () => reject(new Error("Google sign-in was closed or blocked. Allow the pop-up and try again.")),
      callback: (result) => {
        if (result.error || !result.access_token || !result.scope?.split(" ").includes(gmailScope)) {
          reject(new Error("To import artwork, allow Gmail read access on the dedicated inbox."));
        } else resolve(result.access_token);
      },
    });
    client.requestAccessToken();
  });
}
