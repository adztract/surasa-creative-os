# Surasa Creative OS — Security Specification (Phase 0)

## 1. Data & Access Invariants

1. **Default-Deny Catch-All**: All paths not explicitly matched (`/databases/{database}/documents/{document=**}`) are denied (`allow read, write: if false`).
2. **Verified Google Identity Only**: Every workspace read and write requires `request.auth != null` AND `request.auth.token.email_verified == true` AND a non-empty normalized `request.auth.token.email`. Signed-out users and unverified accounts are unconditionally denied.
3. **Private Single-Workspace Membership Gate (No Domain/Public Signups)**: Access to `/workspaces/surasa-primary` and its subcollections requires an active member document at `/workspaces/surasa-primary/members/{email}` (`status == 'active'`, `role in ['owner', 'editor', 'viewer']`). Isolated demo sandbox (`/workspaces/surasa-demo`) inherits membership verification from `/workspaces/surasa-primary/members/{email}` so uninvited users cannot read demo data either.
4. **Role Tiering**:
   - `viewer`: Read-only access to projects, checklist items, asset links, and reviews; can read only their own member document (`members/{authEmail}`). Denied all creates, updates, deletes, and AI generation routes.
   - `editor`: All `viewer` reads plus create/update/delete on projects, checklist items, asset links, and creating immutable reviews (with `authorUid == request.auth.uid` and `authorEmail == authEmail`). Denied modifying `members` (except one-time binding of their own empty `uid`) or modifying workspace metadata (`workspaces/{workspaceId}`).
   - `owner`: All `editor` permissions plus full membership management (`list`, `create`, `update`, `delete` on `members`), workspace root updates, JSON migration imports, and isolated demo sandbox seeding.
5. **Sole-Owner Protection**: Atomic `ownerCount` on `/workspaces/{workspaceId}` is enforced via `getAfter()` in Firestore rules so revoking, demoting, or deleting an active owner can NEVER drop `ownerCount` below `1`.
6. **Optimistic Concurrency & Per-Item Isolation**:
   - Checklist items, asset links, and reviews live in dedicated subcollections so concurrent item updates do not clobber one another.
   - Project metadata updates require `incoming().version == existing().version + 1`, preventing silent lost updates under simultaneous edits.
7. **Temporal & Identity Integrity**:
   - `createdAt` and `updatedAt` MUST equal `request.time` (`serverTimestamp()`); client-forged timestamps are rejected.
   - `createdByUid`, `updatedByUid`, `authorUid`, and `authorEmail` MUST match the authenticated caller (`request.auth.uid`, `request.auth.token.email.lower()`).
8. **Stage Transitions & Review Atomicity**:
   - Creating a review with `action == 'Approve'` or `action == 'Request Changes'` uses `getAfter()` to require the parent project document's `stage` to transition atomically to `'Approved'` or `'Changes Requested'` in the same transaction.
   - Note: `'Delivered'` is intentionally not a terminal lock because creative teams may reopen delivered campaigns for reprints or revisions.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Path | Attack / Payload | Expected Result |
|---|-------------|------------------|-----------------|
| 1 | `/workspaces/surasa-primary/projects/p1` (GET/LIST) | Signed-out or uninvited verified Google user attempts read | `PERMISSION_DENIED` |
| 2 | `/workspaces/surasa-primary/projects/p1` (CREATE) | `email_verified: false` spoofed email claiming to match an owner email | `PERMISSION_DENIED` |
| 3 | `/workspaces/surasa-primary/members/attacker@gmail.com` (CREATE) | Non-owner or uninvited user attempts self-onboarding (`role: "owner"`) | `PERMISSION_DENIED` |
| 4 | `/workspaces/surasa-primary/members/owner@surasa.lk` (DELETE) | Sole active owner attempts to delete or demote themselves (`ownerCount` -> 0) | `PERMISSION_DENIED` |
| 5 | `/workspaces/surasa-primary/members` (LIST) | Active `editor` or `viewer` attempts to list all team member emails (PII scraping) | `PERMISSION_DENIED` |
| 6 | `/workspaces/surasa-primary/projects/p1` (CREATE) | Shadow field (`{ ..., isAdmin: true }`) injected into project create payload | `PERMISSION_DENIED` |
| 7 | `/workspaces/surasa-primary/projects/p1` (UPDATE) | Stale `version` (`version: existing.version` instead of `+ 1`) or `viewer` role update | `PERMISSION_DENIED` |
| 8 | `/workspaces/surasa-primary/projects/p1` (CREATE) | Forged `createdByUid` (`"other-uid"`) or client-forged `createdAt` timestamp | `PERMISSION_DENIED` |
| 9 | `/workspaces/surasa-primary/projects/bad..id` (CREATE) | Path variable ID poisoning (invalid ID characters or >128 chars) | `PERMISSION_DENIED` |
| 10 | `/workspaces/surasa-primary/projects/p1/assetLinks/a1` (CREATE) | Unsafe URL (`"javascript:alert(1)"` or `"data:text/html,..."`) | `PERMISSION_DENIED` |
| 11 | `/workspaces/surasa-primary/projects/p1/reviews/r1` (UPDATE/DELETE) | Editor or owner attempts to alter or delete an existing review entry | `PERMISSION_DENIED` |
| 12 | `/workspaces/surasa-primary/projects/p1/reviews/r1` (CREATE) | Review with `action: "Approve"` written standalone without atomic parent `stage == "Approved"` update | `PERMISSION_DENIED` |
