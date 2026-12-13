# Surasa Creative OS — Security Specification (Phases 01–05)

## 1. Data & Access Invariants

1. **Default-Deny Catch-All**: All paths not explicitly matched (`/databases/{database}/documents/{document=**}`) are denied (`allow read, write: if false`).
2. **Verified Google Identity Only**: Every workspace read and write requires `request.auth != null` AND `request.auth.token.email_verified == true` AND a non-empty normalized `request.auth.token.email`. Signed-out users and unverified accounts are unconditionally denied.
3. **Private Single-Workspace Membership Gate (No Domain/Public Signups)**: Access to `/workspaces/surasa-primary` and its subcollections requires an active member document at `/workspaces/surasa-primary/members/{email}` (`status == 'active'`, `role in ['owner', 'editor', 'viewer']`). Isolated demo sandbox (`/workspaces/surasa-demo`) inherits membership verification from `/workspaces/surasa-primary/members/{email}` so uninvited users cannot read demo data either.
4. **Role Tiering**:
   - `viewer`: Read-only access to projects, checklist items, asset links, reviews, tasks, inbox requests, activity history, creative deliverables, production specs, deliverable versions, version reviews, private proofs, and teammate roster; can read only their own member document (`members/{authEmail}`) and ONLY their own private notifications (`notifications` where `recipientEmail == authEmail()`). May create deduplicated app-open `due_soon`/`overdue` notifications strictly for themselves (`recipientEmail == authEmail()`) and mark their own notifications read. Denied all creative/production/project/task/inbox/activity writes and AI generation routes.
   - `editor`: All `viewer` reads plus create/update/delete on checklist items, asset links, tasks, inbox requests, creative deliverables, production specs; create/update on projects; creating immutable reviews, deliverable versions, version reviews, bounded proof payloads, activity events, and `assignment`/`reassignment` notifications. Denied deleting projects, deleting immutable review/version records, modifying `members` (except one-time binding of their own empty `uid`), `roster`, or workspace metadata.
   - `owner`: All `editor` permissions plus owner-only project deletion (and atomic project-cascade deletion of immutable `reviews`, `deliverableVersions`, `versionReviews`, and `proofFiles` strictly when the parent project is deleted in the same atomic batch via `!existsAfter`), full membership and roster management (`members`, `roster`), workspace root updates, JSON migration imports, and isolated demo sandbox (`surasa-demo`) writes.
5. **Sole-Owner Protection**: Atomic `ownerCount` on `/workspaces/{workspaceId}` is enforced via `getAfter()` in Firestore rules so revoking, demoting, or deleting an active owner can NEVER drop `ownerCount` below `1`.
6. **Optimistic Concurrency & Per-Item Isolation**:
   - Checklist items, asset links, reviews, tasks, inbox requests, activity events, notifications, creative deliverables, production specs, deliverable versions, version reviews, and proof files live in independent collections/subcollections so concurrent edits do not clobber unrelated records.
   - Project, task, inbox request, creative deliverable, and production spec updates require `incoming().version == existing().version + 1`.
7. **Temporal & Identity Integrity**:
   - `createdAt` and `updatedAt` MUST equal `request.time` (`serverTimestamp()`); client-forged timestamps are rejected.
   - `createdByUid`, `updatedByUid`, `authorUid`, `actorUid`, `submittedByUid`, `reviewerUid`, `uploadedByUid`, `authorEmail`, `actorEmail`, `submittedByEmail`, and `reviewerEmail` MUST match the authenticated caller.
8. **Stage Transitions, Inbox Conversion, Immutable Versions & Bounded Proofs**:
   - Creating a review with `action == 'Approve'` or `action == 'Request Changes'` enforces atomic parent `stage` transition via `getAfter()`.
   - Transitioning an `inboxRequest` to `triageStatus == 'Converted'` locks further edits (`existing().triageStatus != 'Converted'`) and enforces atomic project creation via `existsAfter(.../projects/$(incoming().convertedProjectId))`.
   - `notifications` `allow get`, `allow list`, and `allow update` enforce `existing().recipientEmail == authEmail()` so no member (including owners) can read or mutate another teammate's notifications.
   - `reviews`, `deliverableVersions`, `versionReviews`, and `proofFiles` prohibit all updates (`allow update: if false`) and block standalone deletion (`allow delete` requires `isWorkspaceOwner()` AND `!existsAfter(.../projects/$(projectId))` so immutable records can never be altered or removed from any living project).
   - `proofFiles` strictly enforces active workspace authorization, non-script MIME allowlist (`image/png`, `image/jpeg`, `image/webp`, `application/pdf` — blocking SVG/HTML/JS), and a hard `307,200` byte (`300 KB`) / `420,000` base64-char limit inside `firestore.rules`.

## 2. Adversarial Payloads ("Dirty Dozen" + Phase 02–04 Extensions)

| # | Target Path | Attack / Payload | Expected Result |
|---|-------------|------------------|-----------------|
| 1 | `/workspaces/surasa-primary/projects/p1` (GET/LIST) | Signed-out or uninvited verified Google user attempts read | `PERMISSION_DENIED` |
| 2 | `/workspaces/surasa-primary/projects/p1` (CREATE) | `email_verified: false` spoofed email claiming to match an owner email | `PERMISSION_DENIED` |
| 3 | `/workspaces/surasa-primary/members/attacker@gmail.com` (CREATE) | Non-owner or uninvited user attempts self-onboarding (`role: "owner"`) | `PERMISSION_DENIED` |
| 4 | `/workspaces/surasa-primary/members/owner@surasa.lk` (DELETE) | Sole active owner attempts to delete or demote themselves (`ownerCount` -> 0) | `PERMISSION_DENIED` |
| 5 | `/workspaces/surasa-primary/members` (LIST) | Active `editor` or `viewer` attempts to list all team member audit docs | `PERMISSION_DENIED` |
| 6 | `/workspaces/surasa-primary/projects/p1` (CREATE) | Shadow field (`{ ..., isAdmin: true }`) injected into project create payload | `PERMISSION_DENIED` |
| 7 | `/workspaces/surasa-primary/projects/p1` (UPDATE) | Stale `version` (`version: existing.version` instead of `+ 1`) or `viewer` role update | `PERMISSION_DENIED` |
| 8 | `/workspaces/surasa-primary/projects/p1` (CREATE) | Forged `createdByUid` (`"other-uid"`) or client-forged `createdAt` timestamp | `PERMISSION_DENIED` |
| 9 | `/workspaces/surasa-primary/projects/bad..id` (CREATE) | Path variable ID poisoning (invalid ID characters or >128 chars) | `PERMISSION_DENIED` |
| 10 | `/workspaces/surasa-primary/projects/p1/assetLinks/a1` (CREATE) | Unsafe URL (`"javascript:alert(1)"` or `"data:text/html,..."`) | `PERMISSION_DENIED` |
| 11 | `/workspaces/surasa-primary/projects/p1/reviews/r1` (UPDATE/DELETE) | Editor attempts update/delete, or owner attempts standalone delete while project exists | `PERMISSION_DENIED` |
| 12 | `/workspaces/surasa-primary/projects/p1/reviews/r1` (CREATE) | Review with `action: "Approve"` written standalone without atomic parent `stage == "Approved"` update | `PERMISSION_DENIED` |
| 13 | `/workspaces/surasa-primary/tasks/t1` (CREATE/UPDATE) | `viewer` attempts to create/complete/archive a task, or `editor` submits stale `version` | `PERMISSION_DENIED` |
| 14 | `/workspaces/surasa-primary/inboxRequests/req1` (UPDATE) | Converting an already `Converted` request or setting `triageStatus: "Converted"` without atomic project creation | `PERMISSION_DENIED` |
| 15 | `/workspaces/surasa-primary/notifications` (LIST/GET/UPDATE) | Member A (even owner) queries or reads Member B's notifications (`recipientEmail != authEmail()`) | `PERMISSION_DENIED` |
| 16 | `/workspaces/surasa-primary/activityEvents/ev1` (UPDATE/DELETE) | Member attempts to alter or delete immutable workspace activity history | `PERMISSION_DENIED` |
| 17 | `/workspaces/surasa-primary/proofFiles/pf1` (CREATE) | Uploading `image/svg+xml`, `text/html`, `sizeBytes > 307200`, or `contentBase64.size() > 420000` | `PERMISSION_DENIED` |
| 18 | `/workspaces/surasa-primary/deliverableVersions/v1` (UPDATE/DELETE) | Editor mutates/deletes version, or owner deletes version/review/proof while parent project still exists | `PERMISSION_DENIED` |
| 19 | `/workspaces/surasa-primary/projects/p1` (DELETE) | Active `editor` attempts to delete a workspace project | `PERMISSION_DENIED` |

