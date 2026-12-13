import fs from "node:fs";

export type MemberRole = "owner" | "editor" | "viewer";

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

export interface VerifiedIdentity {
  uid: string;
  email: string;
  name: string;
  idToken: string;
}

export interface VerifiedMember {
  email: string;
  displayName: string;
  role: MemberRole;
  status: "active" | "revoked";
}

export interface DecodedTokenLike {
  uid?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
}

export type VerifyIdTokenFn = (token: string) => Promise<DecodedTokenLike>;

const EMAIL_PATTERN = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
const VALID_ROLES = new Set<MemberRole>(["owner", "editor", "viewer"]);

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 254) return null;
  if (!EMAIL_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function extractBearerToken(headerValue: unknown): string | null {
  if (typeof headerValue !== "string") return null;
  const match = headerValue.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

export function loadFirebaseAppletConfig(configPath: string): FirebaseAppletConfig | null {
  try {
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
    if (
      !parsed.projectId ||
      parsed.projectId === "remixed-project-id" ||
      !parsed.firestoreDatabaseId ||
      parsed.firestoreDatabaseId === "remixed-firestore-database-id"
    ) {
      return null;
    }
    return {
      projectId: parsed.projectId,
      firestoreDatabaseId: parsed.firestoreDatabaseId,
    };
  } catch {
    return null;
  }
}

export function matchesConfiguredOwnerEmail(
  verifiedEmail: string,
  configuredOwnerEnv: string | undefined
): boolean {
  const configured = normalizeEmail(configuredOwnerEnv);
  if (!configured) return false;
  return verifiedEmail === configured;
}

export async function verifyBearerIdentity(
  authHeader: unknown,
  verifyIdToken: VerifyIdTokenFn
): Promise<
  | { ok: true; identity: VerifiedIdentity }
  | { ok: false; status: number; code: string; message: string }
> {
  const token = extractBearerToken(authHeader);
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: "MISSING_AUTH_TOKEN",
      message: "Sign in with a verified Google account to access this workspace.",
    };
  }

  let decoded: DecodedTokenLike;
  try {
    decoded = await verifyIdToken(token);
  } catch {
    return {
      ok: false,
      status: 401,
      code: "INVALID_AUTH_TOKEN",
      message: "Your Google session token is invalid or expired. Sign in again.",
    };
  }

  if (decoded.email_verified !== true) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_NOT_VERIFIED",
      message: "A verified Google email address is required for workspace access.",
    };
  }

  const email = normalizeEmail(decoded.email);
  const uid = typeof decoded.uid === "string" ? decoded.uid.trim() : "";
  if (!email || !uid) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN_CLAIMS",
      message: "Token is missing required verified identity claims.",
    };
  }

  const name =
    typeof decoded.name === "string" && decoded.name.trim().length > 0
      ? decoded.name.trim().slice(0, 120)
      : email;

  return {
    ok: true,
    identity: { uid, email, name, idToken: token },
  };
}

interface FirestoreRestDoc {
  fields?: Record<string, { stringValue?: string }>;
}

export async function fetchWorkspaceMemberViaRest(params: {
  config: FirebaseAppletConfig;
  email: string;
  idToken: string;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; member: VerifiedMember }
  | { ok: false; status: number; code: string; message: string }
> {
  const { config, email, idToken, fetchImpl = fetch } = params;
  const docUrl =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}` +
    `/databases/${encodeURIComponent(config.firestoreDatabaseId)}` +
    `/documents/workspaces/surasa-primary/members/${encodeURIComponent(email)}`;

  let res: Response;
  try {
    res = await fetchImpl(docUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch {
    return {
      ok: false,
      status: 503,
      code: "FIRESTORE_UNREACHABLE",
      message: "Unable to verify workspace membership with Firestore. Check connectivity and retry.",
    };
  }

  if (res.status === 403 || res.status === 404) {
    return {
      ok: false,
      status: 403,
      code: "ACCESS_DENIED",
      message:
        "Your verified Google account is not an active member of this private Surasa workspace.",
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      code: "MEMBERSHIP_LOOKUP_FAILED",
      message: `Firestore membership verification failed (HTTP ${res.status}).`,
    };
  }

  const payload = (await res.json().catch(() => ({}))) as FirestoreRestDoc;
  const roleRaw = payload.fields?.role?.stringValue ?? "";
  const statusRaw = payload.fields?.status?.stringValue ?? "";
  const displayName = payload.fields?.displayName?.stringValue?.trim() || email;

  if (statusRaw !== "active" || !VALID_ROLES.has(roleRaw as MemberRole)) {
    return {
      ok: false,
      status: 403,
      code: "MEMBERSHIP_REVOKED",
      message: "Your workspace membership is inactive or revoked.",
    };
  }

  return {
    ok: true,
    member: {
      email,
      displayName,
      role: roleRaw as MemberRole,
      status: "active",
    },
  };
}

export async function authorizeWorkspaceRequest(params: {
  authHeader: unknown;
  requiredRoles?: MemberRole[];
  config: FirebaseAppletConfig | null;
  verifyIdToken: VerifyIdTokenFn | null;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; identity: VerifiedIdentity; member: VerifiedMember }
  | { ok: false; status: number; code: string; message: string; identity?: VerifiedIdentity }
> {
  const { authHeader, requiredRoles, config, verifyIdToken, fetchImpl } = params;

  if (!config || !verifyIdToken) {
    return {
      ok: false,
      status: 503,
      code: "FIREBASE_NOT_CONFIGURED",
      message: "Firebase Authentication and Firestore are not configured on the server.",
    };
  }

  const verified = await verifyBearerIdentity(authHeader, verifyIdToken);
  if (!verified.ok) {
    return verified;
  }

  const membership = await fetchWorkspaceMemberViaRest({
    config,
    email: verified.identity.email,
    idToken: verified.identity.idToken,
    fetchImpl,
  });

  if (!membership.ok) {
    return {
      ...membership,
      identity: verified.identity,
    };
  }

  if (requiredRoles && !requiredRoles.includes(membership.member.role)) {
    return {
      ok: false,
      status: 403,
      code: "INSUFFICIENT_ROLE",
      message: "Your workspace role is read-only for this action. Contact an owner for editor access.",
      identity: verified.identity,
    };
  }

  return {
    ok: true,
    identity: verified.identity,
    member: membership.member,
  };
}
