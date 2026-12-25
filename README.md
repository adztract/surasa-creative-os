# SURASA CREATIVE OS

Daily-first Creative Operations OS for the solo Head Designer at Surasa Lanka.

## Phase 01 — Foundation

- React + TypeScript + Vite
- Tailwind CSS
- Supabase Auth + PostgreSQL
- Work Inbox, Projects, Tasks and Daily Command Center
- Designed to be wrapped later with Tauri 2 for macOS and Windows

## Quick start

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` to enable authenticated persistence. Without those values the app opens in clearly-labelled Preview Mode with sample data; preview changes are session-only.

Apply the SQL migrations in order (`0001_phase_01_foundation.sql`, then `0002_dynamic_project_builder.sql`) to your Supabase project before using project creation and product linking.

## Security

- Never put Supabase service-role keys or Gemini API keys in Vite variables.
- Only the Supabase publishable/anon key belongs in the browser.
- RLS policies scope every user-owned row to `auth.uid()`.
- Keep this repository private before adding company data, assets, credentials or internal documents.

## Roadmap

Phase 01: Foundation and daily operations.
Phase 02: Dynamic project builder and catalogue-backed product information library.
Phase 02: Creative production, deliverables, assets and approvals.
Phase 03: Campaigns, social publishing workflow and paid ads tracking.
Phase 04: Video and event operations.
Phase 05: Packaging, print preflight and AI assistant.
Phase 06: Tauri desktop builds for macOS and Windows.
