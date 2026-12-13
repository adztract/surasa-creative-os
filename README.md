# Surasa Creative OS

[Open the shared workspace in Google AI Studio](https://aistudio.google.com/apps/937b3882-a69b-4bc5-9dfa-615d2093168f?showAssistant=true&showPreview=true)

[Open the previous browser-only app to export a legacy backup](https://aistudio.google.com/apps/04b22754-5140-4ac7-92a1-5938f0319b1a?showPreview=true&showAssistant=true)

Internal creative production workspace for **Surasa Lanka (Pvt) Ltd**, backed by **Firebase Authentication (Google Sign-In)**, **Cloud Firestore**, and a **server-verified Gemini AI Studio** endpoint supporting Packaging, Social, Video, and Print campaigns.

## Features

- **Private Role-Based Team Workspace**: Verified Google Sign-In with `owner`, `editor`, and `viewer` roles enforced across both Firestore Security Rules and server API routes. Signed-out users, unverified emails, and uninvited accounts are denied all reads and writes.
- **Concurrent-Safe Shared Persistence**: Projects live in `/workspaces/surasa-primary/projects` with optimistic concurrency `version` checks, while checklist steps, asset reference links, and immutable review logs are stored in separate subcollections so simultaneous teammate edits do not overwrite one another.
- **Production Dashboard & Registry**: Real-time counts by stage (`Brief`, `In Design`, `In Review`, `Changes Requested`, `Approved`, `Delivered`), preflight readiness metrics, chronological deadlines, search, and filters derived directly from shared Firestore records.
- **Project Detail Workspace**: Creative brief, per-item checklist, validated `http(s)` asset links, verified-identity review log with `serverTimestamp()`, atomic **Approve** / **Request Changes** stage transitions, **Stale-Edit Conflict** protection, and **Markdown (.md) export**.
- **AI Studio (Server-Side Gemini)**: Generate Creative Briefs, Social Captions, or Shot Lists in **English** or **Sinhala** via `POST /api/ai/generate` (requires verified Google ID token and active `owner` or `editor` role).
- **Owner-Only Migration & Isolated Demo Sandbox**: Owners can import JSON backups from the previous browser-only MVP with validation and collision preview (no automatic browser uploads or auto-seeding), and optionally seed sample records into an isolated `surasa-demo` workspace.

## Setup & Configuration

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Firebase Configuration**:
   - Ensure `firebase-applet-config.json` is provisioned with `projectId`, `apiKey`, `authDomain`, and `firestoreDatabaseId`.
   - Do not commit personal accounts, service account JSON keys, or secrets to Git.

3. **Environment Secrets (Server-Side Only)**:
   Configure these in AI Studio **Settings > Secrets** (or a local `.env` file matching `.env.example` when running locally):
   - `GEMINI_API_KEY`: Required for `/api/ai/generate`. Never prefix with `VITE_`.
   - `WORKSPACE_OWNER_EMAIL`: Verified Google email of the initial workspace owner.

4. **Initial Owner Onboarding**:
   - When the initial owner signs in with Google matching `WORKSPACE_OWNER_EMAIL`, `/api/workspace/session` attempts a one-time atomic bootstrap of `workspaces/surasa-primary` and `workspaces/surasa-primary/members/{ownerEmail}` via `firebase-admin/firestore`.
   - **On Google-hosted Starter Tier projects** (where AI Studio's server runtime does not hold Firestore IAM permissions), the sign-in screen displays the exact one-time Firebase Console setup step: create the root document `workspaces/surasa-primary` (`ownerCount: 1`) and `workspaces/surasa-primary/members/{ownerEmail}` (`role: "owner"`, `status: "active"`) in Firestore.
   - Once the initial owner is active, use **Settings > Team Membership & Roles** inside the app to add or revoke `owner`, `editor`, and `viewer` accounts by exact verified Google email.

5. **Start the Development Server** (port `3000`, host `0.0.0.0`):
   ```bash
   npm run dev
   ```

## Migrating Legacy Browser-Only Records

1. Sign in as a workspace **Owner** and open **Settings > Legacy Backup Migration & JSON Import**.
2. Either upload a `.json` backup exported from the previous MVP, or click **Inspect Legacy Browser Storage** on the browser that holds the legacy records.
3. Review the validation output and collision preview (`New record`, `ID collision`, or `Title/Brand matches existing`). Collisions default to **Skip** so retries never duplicate or accidentally overwrite existing shared projects.
4. Click **Import Selected Records** to run deterministic, transaction-safe imports into `surasa-primary`.

## Deploying Security Rules & Running Checks

- **Lint Firestore Security Rules**:
  ```bash
  npx eslint firestore.rules
  ```
- **Deploy Firestore Security Rules**:
  Deploy `firestore.rules` via AI Studio's Firebase rules deployment (`DeployRules`) or Firebase CLI (`firebase deploy --only firestore:rules`).
- **Type-check & Build**:
  ```bash
  npm run lint
  npm run build
  ```
- **Run Security & Validation Tests**:
  ```bash
  npm test
  ```
