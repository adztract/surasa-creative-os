import { AlertTriangle, Loader2, LogOut, RefreshCw, ShieldAlert } from "lucide-react";

export type AuthGateStatus =
  | "loading"
  | "signed_out"
  | "unverified_email"
  | "access_denied"
  | "owner_setup_required"
  | "connection_error";

interface AuthGateViewProps {
  status: AuthGateStatus;
  userEmail?: string | null;
  errorMessage?: string;
  setupDetails?: {
    projectId?: string;
    databaseId?: string;
    email?: string;
  };
  onSignIn: () => void;
  onSignOut: () => void;
  onRetry: () => void;
  isSigningIn?: boolean;
}

export function AuthGateView({
  status,
  userEmail,
  errorMessage,
  setupDetails,
  onSignIn,
  onSignOut,
  onRetry,
  isSigningIn = false,
}: AuthGateViewProps) {
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-slate-900 flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-lg rounded-lg border border-[#E5E1D8] bg-white shadow-sm overflow-hidden">
        <div className="bg-[#0B132B] px-6 py-5 text-white">
          <p className="text-base font-semibold tracking-tight">Surasa Creative OS</p>
          <p className="mt-0.5 text-xs text-slate-300">
            Surasa Lanka (Pvt) Ltd · Private Internal Workspace
          </p>
        </div>

        <div className="p-6">
          {status === "loading" && (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center py-8 text-center"
            >
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-800">
                Verifying Google identity and workspace access...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Checking verified email and role membership.
              </p>
            </div>
          )}

          {status === "signed_out" && (
            <div className="space-y-5">
              <div>
                <h1 className="text-lg font-semibold text-slate-900">Sign in to continue</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  This workspace is restricted to authorized Surasa Lanka team members. Sign in with an invited, verified Google account.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800"
                >
                  {errorMessage}
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              >
                {isSigningIn ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <span>Sign in with Google</span>
                )}
              </button>

              <p className="text-xs leading-relaxed text-slate-500">
                Public sign-ups and domain auto-enrollment are disabled. Workspace owners manage member roles in Settings.
              </p>
            </div>
          )}

          {status === "unverified_email" && (
            <div role="alert" className="space-y-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                <div>
                  <h1 className="text-base font-semibold text-slate-900">
                    Verified Google email required
                  </h1>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    Your Google account ({userEmail || "unknown"}) does not report a verified email address. Verify your email with Google and sign in again.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 rounded-md border border-[#D6D2C9] bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          )}

          {status === "access_denied" && (
            <div role="alert" className="space-y-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="h-5 w-5 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
                <div>
                  <h1 className="text-base font-semibold text-slate-900">Access denied</h1>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    Signed in as{" "}
                    <span className="font-mono text-xs text-slate-900">
                      {userEmail || "unknown"}
                    </span>
                    , which is not an active member of this private Surasa workspace.
                  </p>
                  {errorMessage && (
                    <p className="mt-2 text-xs text-slate-500">{errorMessage}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Check Access Again</span>
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Switch Google Account</span>
                </button>
              </div>
            </div>
          )}

          {status === "owner_setup_required" && (
            <div role="alert" className="space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                <div>
                  <h1 className="text-base font-semibold text-slate-900">
                    Initial Owner Onboarding Requires One-Time Setup
                  </h1>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    Verified owner identity{" "}
                    <span className="font-mono text-xs text-slate-900">
                      {setupDetails?.email || userEmail}
                    </span>{" "}
                    matched <code className="font-mono text-xs">WORKSPACE_OWNER_EMAIL</code>, but the server runtime cannot write the initial Firestore document automatically under Starter Tier IAM restrictions.
                  </p>
                </div>
              </div>

              <div className="rounded-md border border-[#E5E1D8] bg-[#FAF8F5] p-3.5 text-xs leading-relaxed text-slate-700 space-y-2">
                <p className="font-semibold text-slate-900">
                  Option A (Free Starter Tier — Firebase Console):
                </p>
                <p>
                  In Firebase Console ({setupDetails?.projectId ?? "your project"} → Firestore database{" "}
                  <code className="font-mono">{setupDetails?.databaseId ?? "configured DB"}</code>), create:
                </p>
                <ol className="list-decimal pl-4 space-y-1 font-mono text-[11px] text-slate-800">
                  <li>
                    workspaces/surasa-primary → {"{"} name: &quot;Surasa Lanka Creative Studio&quot;, ownerCount: 1, createdAt: [now], updatedAt: [now] {"}"}
                  </li>
                  <li>
                    workspaces/surasa-primary/members/{setupDetails?.email || "owner-email"} → {"{"} email, displayName, role: &quot;owner&quot;, status: &quot;active&quot;, uid: &quot;&quot;, addedByUid: &quot;bootstrap&quot;, addedByEmail, createdAt: [now], updatedAt: [now] {"}"}
                  </li>
                </ol>
                <p className="font-semibold text-slate-900 pt-1">
                  Option B (User-Owned Project with IAM):
                </p>
                <p>
                  If using a user-owned Google Cloud project, grant <code className="font-mono">roles/datastore.user</code> to the Cloud Run runtime service account so <code className="font-mono">WORKSPACE_OWNER_EMAIL</code> bootstraps automatically.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry Verification</span>
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          )}

          {status === "connection_error" && (
            <div role="alert" className="space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
                <div>
                  <h1 className="text-base font-semibold text-slate-900">
                    Workspace Connection Error
                  </h1>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    {errorMessage || "Unable to reach the workspace server or Firestore database."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry Connection</span>
                </button>
                {userEmail && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D2C9] bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
