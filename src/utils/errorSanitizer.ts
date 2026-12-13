export type FirestoreOpType = "create" | "update" | "delete" | "list" | "get" | "write";

function extractErrorCodeAndMessage(error: unknown): { code: string; message: string } {
  if (!error || typeof error !== "object") {
    return { code: "", message: String(error ?? "") };
  }
  const errObj = error as { code?: unknown; message?: unknown };
  return {
    code: typeof errObj.code === "string" ? errObj.code.toLowerCase() : "",
    message: typeof errObj.message === "string" ? errObj.message : String(error),
  };
}

/**
 * Maps raw Firebase/Firestore SDK errors into user-safe messages that never
 * expose internal authInfo payloads, UIDs, emails, tokens, or raw document paths.
 */
export function sanitizeFirestoreErrorMessage(
  error: unknown,
  operationType: FirestoreOpType
): string {
  const { code, message } = extractErrorCodeAndMessage(error);
  const lowerMsg = message.toLowerCase();

  if (
    code === "permission-denied" ||
    code === "firestore/permission-denied" ||
    lowerMsg.includes("missing or insufficient permissions") ||
    lowerMsg.includes("permission_denied")
  ) {
    if (operationType === "delete") {
      return "You do not have permission to delete this record. Only active workspace owners can delete projects.";
    }
    if (operationType === "get" || operationType === "list") {
      return "You do not have permission to view this workspace data. Verify your active membership or refresh and retry.";
    }
    return "You do not have permission to save this change. Verify your workspace role or refresh and retry.";
  }

  if (
    code === "unauthenticated" ||
    code === "firestore/unauthenticated" ||
    lowerMsg.includes("unauthenticated")
  ) {
    return "Your Google sign-in session has expired. Sign in again to continue.";
  }

  if (
    code === "unavailable" ||
    code === "firestore/unavailable" ||
    code === "deadline-exceeded" ||
    lowerMsg.includes("client is offline") ||
    lowerMsg.includes("network")
  ) {
    return "Unable to reach the workspace database right now. Check your connection and retry.";
  }

  if (
    code === "failed-precondition" ||
    code === "firestore/failed-precondition" ||
    lowerMsg.includes("requires an index")
  ) {
    return "This workspace operation could not be completed because the database state or query index needs an update. Refresh and retry.";
  }

  if (code === "not-found" || code === "firestore/not-found") {
    return "The requested workspace record could not be found. It may have already been removed.";
  }

  // If this is a known non-PII domain validation message (does not look like JSON / authInfo / path)
  if (
    error instanceof Error &&
    message.trim().length > 0 &&
    !message.includes("{") &&
    !lowerMsg.includes("authinfo") &&
    !lowerMsg.includes("workspaces/") &&
    !/@/.test(message) &&
    message.length <= 220
  ) {
    return message;
  }

  return "Unable to complete the workspace database operation. Please refresh and try again.";
}
