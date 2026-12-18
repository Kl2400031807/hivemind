# HiveMind: architecture and memory design

## The problem

A professional preparing for a returning contact must reconstruct decisions, constraints, promises, and personal preferences from scattered notes. HiveMind keeps those records together and uses them when the next meeting is prepared.

The central workflow is: **record → retain → recall → prepare → receive feedback → remember the change**.

## Application layers

| Layer               | Implementation                    | Responsibility                                                                              |
| ------------------- | --------------------------------- | ------------------------------------------------------------------------------------------- |
| Interface           | React, Vite, Lucide, CSS          | Meetings, timeline, follow-ups, briefing review, feedback, comparison                       |
| API                 | Express 5 and Zod                 | Validate bounded inputs, enforce contact references, coordinate persistence and agent calls |
| Transactional state | PostgreSQL (Neon) via `pg`        | Preserve the workspace across reloads/restarts; roll back failed mutations                  |
| Agent               | `backend/src/agent.js`            | Build contact context, sync changes, retrieve memory, request a preparation reflection      |
| AI memory           | Official Hindsight JavaScript SDK | Retain source records, recall relevant facts, reflect on meeting context                    |

## Accounts and data model

PostgreSQL (Neon) holds three tables:

| Table        | Contents                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------- |
| `users`      | id, name, unique lower-case email, salted **scrypt** password hash, created / last sign-in time |
| `sessions`   | **SHA-256 hash** of each session token, user, expiry. The raw token exists only in the cookie   |
| `workspaces` | one versioned `jsonb` document per user (below)                                                 |

Sign-up creates the user and their starter workspace in one transaction. The session cookie is `HttpOnly` and `SameSite=Lax` (and `Secure` over HTTPS); “Remember me” keeps it for 30 days, otherwise it ends with the browser session (server-side expiry 12 hours). Sign-in returns the same message for an unknown email and a wrong password, and spends the same hashing time on both, so accounts cannot be discovered by probing. Sign-in and sign-up are rate limited per client. The first account to register inherits the workspace from the pre-login version (the earlier single `workspace` table), so no existing data is lost.

Each workspace document contains:

- **contacts:** UUID or seeded ID, name, role, company, optional email, avatar color.
- **meetings:** contact reference, objective, timestamp, duration, location, scheduled/completed status.
- **notes:** contact reference, title, event timestamp, verbatim text, source ID.
- **actions:** contact and optional source note references, task, owner, due date, open/done status, completion timestamp.
- **preferences:** display name, brief length, focus, freeform preparation instructions.
- **feedback:** contact and brief references, requested style, comment, recorded time.
- **briefs:** immutable generation snapshots with provider, sources, and execution trace; limited to the most recent 100.
- **sync:** per-bank document hashes and receipt timestamps.

All workspace writes run in a PostgreSQL transaction that locks that user's workspace row (`SELECT … FOR UPDATE`), so concurrent requests cannot overwrite each other; a failed write rolls back. Hindsight network calls happen outside transactions so a slow provider never holds the lock. The connection string comes from `DATABASE_URL`; TLS certificates are verified, and channel binding is used when the URL asks for it. If the machine's DNS resolver refuses the database host name (seen with some ISP and venue resolvers for Neon), the store resolves the host itself (system DNS first, then public DNS), caches the address for five minutes, and still verifies TLS against the original host name. Use Neon's branching or point-in-time restore for backups. Automated tests use an in-memory store with the same API; one integration test runs against `DATABASE_URL` in throwaway, randomly prefixed tables that it drops afterwards.

## Memory ownership

Each user and contact pair has a separate bank named `<HINDSIGHT_BANK_PREFIX>-<first 8 characters of the user id>-<contactId>`. One user's records never reach another user's banks, and contact A's notes are not sent to contact B's bank. The user's preparation preferences are copied into each of their banks intentionally.

## Retain

The agent materializes source documents for the profile, each meeting note, each commitment, current preferences, and the most recent five feedback entries for that contact. Previously synced feedback stays in Hindsight; current preferences are explicitly authoritative for preparation.

Each document has a stable ID and a content hash. Unchanged documents are skipped. Pending documents are ingested in one synchronous batch. After successful ingestion, hashes are persisted. A failed batch remains pending and is retried on the next operation.

Hindsight's documented same-document-ID behavior reprocesses updated content. This allows a commitment to move from open to completed without treating the old source document as current. Historical meeting notes can still mention the original promise, so reflection also receives the authoritative current action state.

Concurrent sync calls for the same contact share an in-flight promise. A change made during an in-flight sync may need the next sync to be retained; local data is still saved immediately.

## Recall and reflection

The meeting objective and contact identity form a recall query. The returned facts are exposed in the brief's evidence disclosure. A separate `reflect` call with a JSON response schema asks Hindsight for the summary, talking points, questions, watchouts, and approach, using its own memory retrieval together with the current action state and user preferences.

The displayed recalled facts show what the explicit recall call returned. They are **not asserted to be exact sentence-level citations for the reflection**, because reflection performs its own retrieval. Original local source notes are separately included in the disclosure and Markdown export.

The brief is written by Hindsight and labeled Hindsight AI. Only the “Overdue” alerts are computed directly from saved records, so dates are exact. Each commitment is also sent to Hindsight with an exact `dueStatus` label (`OVERDUE`, `due today (not overdue)`, `upcoming`, `completed`) so the model never compares dates itself. The Memory lab's “without memory” side is a fixed template that makes no memory call. The app never automatically stores an AI-generated assertion as a verified meeting fact.

## Learning from feedback

Brief feedback saves both a historical feedback record and the current preference settings. Both the requested style and the freeform instructions are provided to reflection. The next brief loads the new preferences. This is persistent behavioral adaptation, not model training.

## Failure handling

- Invalid or oversized payloads return a validation error.
- Unknown contacts and actions return 404; cross-contact meeting notes are rejected.
- Local records commit before remote sync. A failed sync returns a clear warning without losing the note or action update.
- Hindsight requests have individual 90-second deadlines. Requests already sent may continue on the remote service; stable document IDs make retries safe at the source-document level.
- Missing credentials return 503 with setup instructions. Failed Hindsight calls return 502 with a safe message. No local answer is substituted.
- Empty or incomplete reflection output is treated as failure.
- All event timestamps are stored as ISO instants; due-day calculations and UI scheduling use Asia/Kolkata.

## HTTP API

| Method | Route                | Purpose                                                               |
| ------ | -------------------- | --------------------------------------------------------------------- |
| GET    | `/api/health`        | Process status and selected provider; not a remote connectivity probe |
| POST   | `/api/auth/register` | Create an account and sign in (public)                                |
| POST   | `/api/auth/login`    | Sign in (public)                                                      |
| POST   | `/api/auth/logout`   | End the current session                                               |
| GET    | `/api/auth/me`       | The signed-in user                                                    |
| GET    | `/api/workspace`     | Contact history, meetings, preferences, stats, and sync summary       |
| POST   | `/api/contacts`      | Add a person                                                          |
| POST   | `/api/meetings`      | Schedule a meeting                                                    |
| POST   | `/api/notes`         | Save notes and explicit commitments; optionally complete a meeting    |
| PATCH  | `/api/actions/:id`   | Complete or reopen a commitment                                       |
| PUT    | `/api/preferences`   | Save preparation preferences                                          |
| POST   | `/api/briefs`        | Prepare with or without relationship memory                           |
| POST   | `/api/feedback`      | Record feedback and update future preparation preferences             |
| POST   | `/api/ask`           | Ask about one contact's history                                       |
| POST   | `/api/sync`          | Explicitly sync every contact to Hindsight                            |

## Production work beyond the prototype

Every route other than health and sign-in/up requires a session and only reads or writes the signed-in user's workspace.

Normalize records, add migrations, email verification and password reset, team workspaces with roles, introduce a durable background sync queue and request cancellation, add proper cloud connectivity diagnostics, implement data export/deletion, test at scale, and add evaluation datasets for changed facts and contradictory notes. Calendar and transcript integrations are future work, not implemented features.
