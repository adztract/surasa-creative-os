# Surasa Creative OS

[Open the editable app in Google AI Studio](https://aistudio.google.com/apps/04b22754-5140-4ac7-92a1-5938f0319b1a?showPreview=true&showAssistant=true)

This repository contains the source exported from the AI Studio app. The app and repository do not automatically synchronize, so export and commit later Studio changes when needed.

Internal creative production workspace MVP for the in-house design and marketing team at **Surasa Lanka (Pvt) Ltd**, supporting Packaging, Social, Video, and Print campaigns.

## Features

- **Production Dashboard**: Live counts by stage (`Brief`, `In Design`, `In Review`, `Changes Requested`, `Approved`, `Delivered`), checklist readiness, and chronological upcoming deadlines.
- **Projects Registry**: Searchable and filterable project table by stage and deliverable type, with create/edit workflows.
- **Project Detail Workspace**: Creative brief, interactive deliverable/preflight checklist, versioned asset reference links validated for `http(s)` URLs, timestamped review comments, **Approve** / **Request Changes** stage actions, and **Markdown (.md) export**.
- **AI Studio (Server-Side Gemini)**: Generate structured Creative Briefs, Social Captions, or Shot Lists in **English** or **Sinhala** via `POST /api/ai/generate` using the `@google/genai` SDK on the Node server.
- **Seeded Sample Records**: Includes *Pearly Feeds Ice Coffee* (sample packaging & preflight checklist) plus two fictional demo campaigns. All product copy placeholders avoid invented ingredients, nutrition data, or legal claims.

## Setup & Local Development

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment secrets (server-side only):
   - Set `GEMINI_API_KEY` in AI Studio **Settings > Secrets** (or in a local `.env` file when running outside AI Studio, following `.env.example`).
   - Do not expose `GEMINI_API_KEY` with a `VITE_` prefix.

3. Start the development server (Express + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```

## Build & Production Scripts

- **Type-check**: `npm run lint` (`tsc --noEmit`)
- **Build client bundle**: `npm run build` (`vite build` -> `dist/`)
- **Run production server**: `NODE_ENV=production npm start` (`node server.ts`)

## Data Persistence & MVP Limitations

- **Browser-Local Storage**: Projects, checklists, asset links, and review logs are stored exclusively in the current browser via `localStorage`. Data persists across reloads in the same browser, and can be backed up as JSON or restored to sample records in **Settings**.
- **No Shared Sync or Permissions**: This MVP does not include a shared backend database, multi-user real-time collaboration, authentication, or role-based permissions.
- **AI Independence**: Creating/editing projects, running preflight checklists, recording reviews, and exporting Markdown work offline/independently of Gemini API availability.
