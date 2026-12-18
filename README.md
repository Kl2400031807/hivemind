# HiveMind — Meeting Preparation Agent

**Walk in prepared. Pick up where you left off.**

HiveMind remembers the context of professional relationships: past discussions, promises, open follow-ups, and preparation preferences. It brings that context into the next meeting and adapts when you give feedback.

Built for **HackwithHyderabad 4.0**, based on the Meeting Prep Agent topic in the supplied problem statement.

![HiveMind sign-in](docs/screenshots/sign-in.png)

![HiveMind dashboard](docs/screenshots/dashboard.png)

## Project structure

The project is split into two independent apps:

| Folder      | What it is                                                    | Hosted on  |
| ----------- | ------------------------------------------------------------- | ---------- |
| `backend/`  | Node + Express API: accounts, records, Hindsight memory, Neon | **Render** |
| `frontend/` | React + Vite website                                          | **Vercel** |

In production, the browser only talks to the Vercel site. `vercel.json` forwards every `/api/*` request to the Render backend, so sign-in cookies stay on one site and no CORS setup is needed.

## Run locally

Requires **Node.js 22.13+** (tested with Node 24.4.1), npm, and a **PostgreSQL database** (we use [Neon](https://neon.tech); any PostgreSQL 13+ works). Put its connection string in `backend/.env` as `DATABASE_URL` (see `backend/.env.example`).

```powershell
cd E:\HackwithHyderabad
npm run setup
npm run dev
```

`npm run setup` installs the root tools and both apps. `npm run dev` starts the backend on port 3000 and the frontend on port 5173. Open **http://localhost:5173** and **create an account**. The first launch creates the `users`, `sessions` and `workspaces` tables in PostgreSQL. Each new account gets its own private, **empty** workspace: there is no sample data.

**Hindsight Cloud credentials are required** for briefs and memory questions. Without them you can still browse and save records, but memory features return an error explaining how to connect.

To run each half on its own: `npm run dev --prefix backend` and `npm run dev --prefix frontend`. For a production-style single process on http://localhost:3000 (built frontend served by the backend): `npm start`.

## Connect Hindsight

The official Hindsight JavaScript SDK runs on the server and uses **retain**, **recall**, and **reflect**. Hindsight's configured model performs the AI reasoning; no second LLM API key is needed.

1. Create a Hindsight Cloud account and an API key.
2. If you have no `backend/.env` yet, copy the example: `Copy-Item backend\.env.example backend\.env`
3. Edit `backend/.env` locally:

   ```dotenv
   HINDSIGHT_API_URL=https://api.hindsight.ai
   HINDSIGHT_API_KEY=your-key
   HINDSIGHT_BANK_PREFIX=hivemind-your-team
   ```

   Use the HTTPS API URL shown in your Hindsight account, not the dashboard URL. Remove any old `MEMORY_PROVIDER=local` line; the server refuses to start with it.

4. Restart HiveMind. Open **Settings & preferences → Sync all memories**, or prepare a meeting to sync that contact on demand.
5. Confirm the brief says **Hindsight AI** and lists recalled memories under the source disclosure.

Keys and the database URL remain server-side, in the backend only. `.env` is excluded from Git. Use a different bank prefix when switching Hindsight accounts; sync receipts are tied to bank names in the database.

**Verification status:** verified live against Hindsight Cloud on 2026-12-17: notes typed into a new account were retained, the brief and memory answers recalled them (budget, data-hosting requirement, overdue commitment), and removing a person deleted their bank. Automated tests use a fake Hindsight service so they cost no credits.

## Deploy: backend on Render, frontend on Vercel

### 1. Backend on Render

New → **Web Service** → connect the GitHub repository, then:

| Setting        | Value                                                        |
| -------------- | ------------------------------------------------------------ |
| Name           | `hivemind-backend`                                           |
| Root Directory | `backend`                                                    |
| Runtime        | Node                                                         |
| Build Command  | `npm install` (or `npm install && npm run build`; both work) |
| Start Command  | `npm start`                                                  |

Environment variables (values from your `backend/.env`):

| Key                     | Value                       |
| ----------------------- | --------------------------- |
| `DATABASE_URL`          | Your Neon connection string |
| `HINDSIGHT_API_KEY`     | Your Hindsight API key      |
| `HINDSIGHT_API_URL`     | Your Hindsight API URL      |
| `HINDSIGHT_BANK_PREFIX` | `hivemind-hwh4`             |

`PORT` and `HOST` are handled automatically on Render (the server always listens on `0.0.0.0` there), and Node.js 24 is used. When it is live, `https://<your-service>.onrender.com/api/health` returns `{"ok":true,...}`.

### 2. Frontend on Vercel

`vercel.json` at the repository root tells Vercel to install and build `frontend/` and publish `frontend/dist`, so the Vercel project's **Root Directory stays at the repository root** (leave it blank).

1. The `/api` `destination` in `vercel.json` must be your Render URL (currently `https://hivemind-i2t7.onrender.com`). Vercel environment variables cannot change it; edit the file.
2. The frontend needs **no environment variables**. Remove any database or Hindsight variables from Vercel; they belong on Render only.
3. Push to `main`; Vercel redeploys automatically.

Render's free plan sleeps after 15 minutes without traffic; the first request afterwards can take up to a minute while it wakes up.

## What you can do

- **Accounts:** register, sign in (with “Remember me”), and sign out. Each user's contacts, notes and Hindsight memory banks are private to them. New accounts start empty.
- **Remove a person:** deletes their meetings, notes, commitments and briefs, and erases their Hindsight memory bank (after a confirmation that lists what will be deleted).
- **Overview:** see today's meetings, outstanding promises, and recent context.
- **Meetings:** schedule a meeting with a clear objective, generate a preparation brief, and log its outcome.
- **People & memory:** create contacts, read their timeline, add meeting notes, and ask questions about saved history.
- **Follow-ups:** track an explicit owner and due date; complete or reopen commitments. Due dates use IST.
- **Memory lab:** compare the same meeting with and without relationship memory.
- **Briefing feedback:** request a concise or detailed format and tell the agent what to prioritize next time.
- **Export:** download a Markdown brief with source notes.

To capture a commitment while saving notes, use one line per task:

```text
Send revised pricing | You | 2026-12-20
Share pilot metrics | Priya | 2026-12-22
```

These are explicitly entered commitments. The app does not silently convert every promise-like sentence into a task.

## Demonstrate the learning loop

Every account starts **empty**; you enter real contacts and notes yourself. A good live demo (this is exactly what `docs/hivemind-demo.webm` shows):

1. **Create an account** on the start page.
2. **People & memory → Add your first person**, e.g. a client you are working with.
3. **Add notes** for two past conversations, each with a commitment (`Task | Owner | YYYY-MM-DD`). Give one commitment a past due date.
4. **Meetings → New meeting** with that person and a clear objective.
5. **Memory lab → Compare briefs.** Without memory you get a generic agenda; with memory the brief recalls the person's concerns, constraints, and the overdue promise.
6. Open the brief from **Overview**, give feedback (**Detailed** / “Lead with risks and promises I have not kept”), and prepare again: the format follows your feedback.
7. **Ask your memory** a question about the person; the answer marks commitments as OVERDUE / due today / upcoming exactly.
8. **Remove** a person to show their records and Hindsight bank being erased. Sign out and back in: everything else is still there.

For judging, also show the contact's bank in the Hindsight console.

## Architecture

```mermaid
flowchart LR
  UI[React interface] --> API[Express API + Zod validation]
  API --> DB[(PostgreSQL · Neon)]
  API --> Agent[Meeting preparation agent]
  Agent --> Retain[Retain changed source records]
  Retain --> Bank[Hindsight bank per contact]
  Bank --> Recall[Recall relevant memories]
  Recall --> Reflect[Reflect with objective + current state]
  Reflect --> Brief[Brief + memory evidence]
  Brief --> UI
  UI --> Feedback[Preparation feedback]
  Feedback --> DB
  DB --> Agent
```

See [architecture and design decisions](docs/ARCHITECTURE.md) for data flow, persistence, failure handling, and API details.

## Tests and development

```powershell
npm run check       # 27 backend tests (API, auth, proxy, SDK contract, PostgreSQL) + frontend build
npm run test:e2e    # builds the frontend, then 4 browser scenarios in installed Google Chrome
npm run format     # Format source and documentation
```

The browser suite uses a fake Hindsight service and a separate temporary database and does not alter your workspace. If Chrome is not installed, install a Playwright Chromium browser (`npx playwright install chromium`) and remove `channel: 'chrome'` from `playwright.config.js`.

The unit/API suite covers persistent storage, rollback, contact separation, changing commitment state, preference learning, date boundaries, invalid inputs, refusal without credentials, source sync retries, and the installed Hindsight SDK against a local HTTP fixture. The browser suite covers export, memory comparison, creation and outcome logging, recall, completion, persistence after reload, mobile overflow, and keyboard dismissal of dialogs.

## Project layout

```text
backend/
  src/index.js        Server entry (Render runs this)
  src/app.js          Validated HTTP API, sign-in guard, origin checks
  src/auth.js         Password hashing, session tokens and cookies
  src/agent.js        Meeting preparation, sync, recall, and reflection
  src/hindsight.js    Hindsight Cloud client and safe error messages
  src/store.js        PostgreSQL: users, sessions, per-user workspaces (row-locked JSONB)
  tests/              Unit, API, auth, proxy and SDK contract tests (+ test-only sample data)
  .env.example        Server configuration template
frontend/
  src/                React UI and responsive styles
  vite.config.js      Dev server; forwards /api to the backend on port 3000
vercel.json           Vercel: builds frontend/, forwards /api to the Render backend
e2e/                  Browser tests (Playwright) running both halves together
scripts/              dev runner, single-process start, walkthrough recording
docs/                 Architecture, demo script, content drafts, screenshots
```

## Demo and submission material

- [Demo script and talking points](docs/DEMO.md)
- [Hackathon requirement mapping and checklist](docs/SUBMISSION.md)
- [Article and social post drafts](docs/CONTENT_DRAFTS.md)
- [Walkthrough video](docs/hivemind-demo.webm): 2 min 7 s, captioned, recorded against live Hindsight Cloud on 2026-12-17. Starts on the sign-in page, creates an account, enters real data, compares briefs, asks the memory, removes a person and signs out. It has no narration, so add your voice-over for the submission.
- [Desktop and mobile screenshots](docs/screenshots/)

Record a fresh walkthrough against your live Hindsight account with `npx playwright install ffmpeg` followed by `npm run demo:record`. The recording script uses an isolated database and new `hivemind-demo-*` banks, consumes Hindsight credits, and includes captions. It does not upload or publish anything.

## Scope and practical limits

This is a **hackathon prototype**. Each user's workspace is one row-locked PostgreSQL `jsonb` document, which keeps setup simple; a production version would normalize this into tables per contact, meeting and note. It has no email verification or password reset, team sharing, calendar OAuth, email sending, automatic transcription, or background reminders. Meeting links are descriptive locations. Notes are entered or pasted manually. Preparing a brief is user-initiated.

Hindsight sync happens when saving notes, changing a commitment, giving feedback, preparing a brief, asking a question, or clicking Sync. A preferences-only change is saved locally immediately and synced on the next sync/preparation. Failed cloud sync does not discard saved records. Source notes remain visible for review.

Each Hindsight call has a response deadline; the remote service may continue working after a timeout. Retrying uses stable document IDs. Saved briefs are snapshots; regenerate after recording changes. AI responses should be checked against source history, especially when older notes disagree with current decisions.

The default listener is `127.0.0.1`. Built-in protections: accounts with scrypt-hashed passwords and hashed, `HttpOnly` session cookies; per-user data isolation; rate-limited sign-in; Zod input validation, same-origin checks on writes, a Host-header allowlist against DNS rebinding (`ALLOWED_HOSTS` adds names), a per-client rate limit on credit-spending memory routes (20/min), `nosniff`/`DENY` framing headers, and keys kept server-side. Add email verification, password reset, durable job processing, secret management, and an appropriate data lifecycle before deploying for real teams.

## References

- Supplied HackwithHyderabad 4.0 problem statement, pages 2, 4, 7–9.
- [Official Hindsight TypeScript SDK documentation](https://hindsight.ai/oss/sdks/nodejs)
- [Hindsight ingestion and document updates](https://hindsight.ai/oss/developer/api/retain)
- [Hindsight source repository](https://github.com/vectorize-io/hindsight)

The PDF also requires participant use of Band AI desktop and individual content deliverables. Those participant actions are listed in the submission checklist; the app does not perform or claim them.
