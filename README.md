# Surasa Creative OS

[Open the shared workspace in Google AI Studio](https://aistudio.google.com/apps/937b3882-a69b-4bc5-9dfa-615d2093168f?showAssistant=true&showPreview=true)

[Open the previous browser-only app to export a legacy backup](https://aistudio.google.com/apps/04b22754-5140-4ac7-92a1-5938f0319b1a?showPreview=true&showAssistant=true)

Internal creative production workspace for **Surasa Lanka (Pvt) Ltd**, backed by **Firebase Authentication (Google Sign-In)**, **Cloud Firestore**, and a **server-verified Gemini AI Studio** endpoint supporting Packaging, Social, Video, and Print campaigns.

## Features

### Phase 01 — Shared Production Workspace
- **Private Role-Based Team Workspace**: Verified Google Sign-In with `owner`, `editor`, and `viewer` roles enforced across both Firestore Security Rules and server API routes. Signed-out users, unverified emails, and uninvited accounts are denied all reads and writes.
- **Concurrent-Safe Shared Persistence**: Projects live in `/workspaces/surasa-primary/projects` with optimistic concurrency `version` checks, while checklist steps, asset reference links, and immutable review logs are stored in separate subcollections so simultaneous teammate edits do not overwrite one another.
- **Production Dashboard & Project Detail**: Real-time stage counts (`Brief`, `In Design`, `In Review`, `Changes Requested`, `Approved`, `Delivered`), preflight readiness metrics, chronological deadlines, verified-identity review log with `serverTimestamp()`, atomic **Approve** / **Request Changes** stage transitions, **Stale-Edit Conflict** protection, and **Markdown (.md) export**.
- **AI Studio (Server-Side Gemini)**: Generate Creative Briefs, Social Captions, or Shot Lists in **English** or **Sinhala** via `POST /api/ai/generate` (requires verified Google ID token and active `owner` or `editor` role).
- **Owner-Only Migration & Isolated Demo Sandbox**: Owners can import JSON backups from the previous browser-only MVP with validation and collision preview (no automatic browser uploads or auto-seeding), and optionally seed sample records into an isolated `surasa-demo` workspace.

### Phase 02 — Daily Operations Engine
- **Operational Tasks & Per-Project Tasks**: Create/edit standalone or project-linked tasks in **Tasks** and inside **Project Detail**, assign teammates from the workspace-readable `roster` directory, set due/scheduled dates, priority (`High`/`Medium`/`Low`), status (`Todo`/`In Progress`/`Blocked`/`Done`), quick complete/reopen, archive/restore, and filter by assignee, status, or project. Optimistic `version` locks reject stale concurrent updates.
- **Smart Priority Engine**: Deterministic ranking combining overdue/due urgency (calculated in `Asia/Colombo`), manual priority, and status (`In Progress` / `Todo` / `Blocked` / `Done` separation), with stable total tie-breaking and a visible ranking reason on every task.
- **Daily Planner & Weekly Calendar**: Today/date navigation and Monday–Sunday weekly grid combining task schedules/deadlines with active project deadlines using consistent `Asia/Colombo` (UTC+05:30) day boundaries and inline rescheduling for editors/owners.
- **Work Inbox & Idempotent Conversion**: Submit, filter, and triage internal creative requests (`New`, `Triaged`, `Needs Info`, `Declined`, `Converted`). Includes a **reversible Draft Project Preview** modal before executing an atomic, idempotent conversion (`from-req-{requestId}`) into a shared project with initial checklist items.
- **Workspace Activity History & Private In-App Notifications**: Immutable `activityEvents` audit log across tasks, inbox requests, and projects, paired with strictly recipient-private `notifications` (`recipientEmail == authEmail()`) for assignments, reassignments, and deduplicated due-soon/overdue reminders, with unread badge, mark-read/mark-all-read, and deep links.

### Phase 03 — Creative Operations
- **Integrated Creative Work Workspace (`Creative Work`)**: Project-linked creative deliverable tracking across all five studio disciplines (**Graphic Design**, **Advertising & Promotions**, **Social & Paid Media**, **Video**, and **Events**).
- **Category-Specific Brief Templates & Reusable Workflows**: Insert structured templates or generate sequenced tasks & milestones directly into the Phase 02 `tasks` board using reusable workflows (`Static Design System`, `Integrated Ad Campaign`, `Social Content & Paid Creative Kit`, `Video Shot & Production Checklist`, `Event Collateral & Wayfinding`).
- **No Fake Integrations**: Social and campaign workflows stay grounded in real internal deliverables, deadlines, and asset handoff — no simulated ad-account connections or fake publishing.

### Phase 04 — Packaging & Print Production & Internal Approval Queue
- **Print Spec & Preflight Tracker (`Print & Approvals`)**: Record exact dimensions, bleed, color mode (`CMYK`, `CMYK + Spot`, `Spot / Pantone`, `RGB`), substrate/finish, vendor notes, 5-point mechanical preflight checklist, and explicit food-label placeholder discipline (never fabricating factual ingredient/nutrition claims).
- **Deterministic Local Preflight QA**: Runs offline/without AI keys to flag missing dimensions/bleed, RGB press warnings, unchecked preflight gates, and unflagged food-label claims.
- **Immutable Deliverable Versions & Approval Queue**: Submit versioned releases (`v1.0`, `v1.1`) backed by mandatory **Versioned HTTPS Links** and/or **Bounded Private Proof Uploads** (up to `300 KB` PNG/JPEG/WEBP/PDF stored safely in `proofFiles` with strict MIME allowlist, SVG/HTML blocking, and Blob download/preview). Record immutable **Approve** or **Request Changes** decisions with verified reviewer identity and `serverTimestamp()`, automatically syncing linked deliverable status and workspace activity history.

### Phase 05 — Grounded AI Creative Intelligence
- **Expanded Server-Verified Modes (`POST /api/ai/generate`)**: Supports **Creative Director**, **Campaign Planner**, **Brief Generator**, **Weekly Planner**, and **Advisory Preflight QA** alongside **Creative Brief**, **Social Caption**, and **Shot List** in **English** or **Sinhala**.
- **Workspace Grounding & Explicit Review Gate**: Grounds prompts in the selected project, linked creative deliverables, print specs, active tasks, and current `Asia/Colombo` date. Outputs load into an editable review pane and checkable Proposed Tasks list so teammates inspect/edit before appending/replacing briefs or creating shared tasks. AI QA findings are explicitly labeled **Advisory Only**.

## Operational Behavior & Limitations

- **`Asia/Colombo` Calendar Boundaries**: All due deltas, planner dates, weekly calendars, and timestamps use explicit `Asia/Colombo` (UTC+05:30) calendar day math regardless of browser timezone.
- **App-Open Due & Overdue Reminders (In-App Only)**: Due-today, due-tomorrow (`due_soon`), and `overdue` notifications are evaluated automatically on app open / task sync for the signed-in user's assigned non-archived open tasks, using deterministic document IDs (`rem-{kind}-{taskId}-{colomboDate}-{hash}`) inside a transaction to prevent duplicates. No external email, SMS, or background push notifications are sent.
- **Teammate Roster Privacy**: Full membership audit records (`/workspaces/surasa-primary/members`) remain owner-only for `list`. A minimal `roster` directory (`email`, `displayName`, `role`, `status`) is synced by owners so editors/viewers can select assignees without reading member audit metadata.
- **Bounded Firestore Proofs vs. Firebase Cloud Storage**: On AI Studio's Starter Tier without Cloud Storage provisioned, large print-ready masters and video cuts **must** use **Versioned HTTPS Links** (Drive/CDN), while lightweight visual proofs (`<= 300 KB` PNG/JPEG/WEBP/PDF) can be stored privately inside Firestore `proofFiles` (strictly capped at `307,200` bytes / `420,000` base64 chars and blocked from SVG/HTML execution by `firestore.rules`). To upgrade to multi-megabyte direct uploads later, provision Firebase Cloud Storage on a Blaze project and deploy member-gated Storage rules.
- **AI Key Availability**: When `GEMINI_API_KEY` is unset on the server, `/api/health` reports `aiConfigured: false`, `POST /api/ai/generate` returns HTTP `503`, and Deterministic Preflight QA continues operating locally.
- **Starter Tier Architecture**: Firestore reads/writes and Phases 01–04 operations run via the authenticated Firebase Web SDK gated by deployed `firestore.rules`; server-side routes (`/api/workspace/session`, `/api/ai/generate`) verify Google ID tokens via `firebase-admin/auth` and check membership via Firestore REST API using the caller's token.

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
   - Once the initial owner is active, use **Settings > Team Membership & Roles** inside the app to add or revoke `owner`, `editor`, and `viewer` accounts by exact verified Google email (which also syncs the `roster` directory).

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
- **Run Security, Rules & Phase 02–05 Unit Tests**:
  ```bash
  npm test
  ```
