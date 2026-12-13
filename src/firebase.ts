import { initializeApp } from "firebase/app";
import { GoogleAuthProvider, getAuth } from "firebase/auth";
import { doc, getDocFromServer, getFirestore } from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";

import { sanitizeFirestoreErrorMessage } from "./utils/errorSanitizer";

const isPlaceholderConfig =
  !firebaseConfig?.projectId ||
  firebaseConfig.projectId === "remixed-project-id" ||
  !firebaseConfig?.firestoreDatabaseId ||
  firebaseConfig.firestoreDatabaseId === "remixed-firestore-database-id";

export const isFirebaseConfigValid = !isPlaceholderConfig;

const app = initializeApp(firebaseConfig);

// Pass firestoreDatabaseId explicitly — never rely on (default)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export class StaleEditError extends Error {
  readonly latestVersion: number;
  readonly updatedByName: string;

  constructor(latestVersion: number, updatedByName: string) {
    super(
      `This project was updated by ${updatedByName} (version ${latestVersion}) while you were editing. Reload the latest version before saving.`
    );
    this.name = "StaleEditError";
    this.latestVersion = latestVersion;
    this.updatedByName = updatedByName;
  }
}

export function toSafeFirestoreError(
  error: unknown,
  operationType: OperationType
): Error {
  if (error instanceof StaleEditError) {
    return error;
  }
  return new Error(sanitizeFirestoreErrorMessage(error, operationType));
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  _path: string | null
): never {
  if (error instanceof StaleEditError) {
    throw error;
  }

  const safeError = toSafeFirestoreError(error, operationType);
  console.error("Firestore operation failed:", operationType, safeError.message);
  throw safeError;
}

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  offlineError?: string;
}> {
  if (!isFirebaseConfigValid) {
    return {
      connected: false,
      offlineError: "Firebase configuration contains placeholder values.",
    };
  }
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    return { connected: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("client is offline")) {
      console.error("Please check your Firebase configuration.");
      return {
        connected: false,
        offlineError: "Firestore client is offline. Verify network connectivity and Firebase configuration.",
      };
    }
    // Expected permission-denied on default-deny test/connection proves server connectivity
    return { connected: true };
  }
}
