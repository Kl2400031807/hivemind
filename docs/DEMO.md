# HiveMind demo: the conversation after the conversation

## Thirty-second pitch

“Before a client meeting, the hard part is not writing an agenda. It is remembering what happened last time. HiveMind brings forward the budget objection, the promise you made, and the way this person likes to work. It uses Hindsight to retain conversations, recall relevant context, and reflect on the next meeting. When you record the outcome or give feedback, the next brief changes.”

## Two-minute live walkthrough (matches `docs/hivemind-demo.webm`)

| Time      | Screen/action                          | What to explain                                                                                                     |
| --------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 | Sign-in page → Create an account       | “Every user gets a private workspace. Accounts are stored in PostgreSQL; passwords are hashed.”                     |
| 0:15–0:25 | Empty overview                         | “No sample data. Everything you see next is entered live.”                                                          |
| 0:25–0:55 | Add Neha Kapoor, add two meeting notes | “After each meeting I save what was discussed and what I promised, with a due date.”                                |
| 0:55–1:00 | Schedule the pilot kickoff             | A meeting with a clear objective.                                                                                   |
| 1:00–1:25 | Memory lab → Compare briefs            | “Without memory: a generic agenda. With Hindsight memory: the ₹8 lakh cap, India data hosting, overdue case study.” |
| 1:25–1:40 | Prepare brief → feedback               | “Overdue promises are flagged exactly. My feedback becomes a lasting preference.”                                   |
| 1:40–1:55 | Ask your memory                        | “What is Neha worried about, and what have I promised her?”                                                         |
| 1:55–2:07 | Remove a person → Sign out             | “Removing someone erases their records and their Hindsight memory. Sign back in and everything is there.”           |

## Example data to type (or use your own)

Person: **Neha Kapoor**, VP Operations, Zentrix Logistics.

```text
Neha runs operations for 14 warehouses across South India. Biggest pain: manual cycle counts, with about 6% inventory mismatch every quarter. She is sceptical of AI tools after a failed pilot with another vendor in 2025. Pilot budget is capped at ₹8 lakh this financial year. She prefers short, numbers-first updates over long decks.
```

```text
Send a logistics case study with measured results | You | <a date in the past>
```

## Show the Hindsight layer

Configure a real instance before judging. Sync the records, open the contact's bank in the Hindsight console, and demonstrate that the records exist there. Generate a brief labeled Hindsight AI. Explain which records were retained, what recall returned, and how reflection used the meeting objective and current preferences.

Re-record the video at any time with `npm run demo:record` (uses Hindsight credits; the script deletes its own temporary banks afterwards). `DEMO_DRY_RUN=1 npm run demo:record` rehearses every step offline for free.

## Likely questions

**How does it learn?** Feedback changes persistent preparation preferences. New notes and action statuses update the information available for future briefs. It does not fine-tune a model.

**Why Hindsight instead of a long prompt?** The live integration keeps a persistent bank per contact and asks it to retain, recall, and reflect over accumulated interactions. Current action state is supplied explicitly to avoid treating historical promises as still open.

**What happens if the service fails?** Records are already saved. The UI shows the error instead of inventing an answer, and sync can be retried using stable source document IDs.

**What is the business case?** Account managers, founders, and customer-success teams can prepare for recurring stakeholder conversations without manually reconstructing every interaction. Time saved and meeting outcomes still need measurement in a user pilot; no efficacy numbers have been claimed.

**What is not built?** Email verification and password reset, team sharing, calendar OAuth, automatic transcription, automatic task extraction, email sending, and proactive reminders.
