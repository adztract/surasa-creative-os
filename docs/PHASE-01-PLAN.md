# Phase 01 — Foundation Plan

## Scope
- Daily Command Center
- Work Inbox (management and self-initiated)
- Projects and tasks
- Weekly planner shell
- Supabase authentication and persistence
- User-owned Row Level Security

## Implementation order
1. Verify the React/Vite app shell and design tokens.
2. Configure Supabase project URL and browser-safe publishable key.
3. Apply `supabase/migrations/0001_phase_01_foundation.sql`.
4. Create the first Head Designer account.
5. Verify sign-in, sign-out, work item insert/read and task update.
6. Add automated tests and CI before expanding to Phase 02.

## Not yet implemented
Campaign execution, Meta publishing, video rendering, event supplier workflows, packaging compliance, file versioning, approval portal, AI workflows and Tauri desktop builds.

## Definition of done
- Production build passes TypeScript checks.
- Authenticated user can create and retrieve work items.
- Authenticated user can mark tasks complete and see persisted status.
- RLS prevents another user from reading or changing the user's records.
- Preview mode is clearly labelled and never claims session data is cloud-persisted.
