# Content drafts — adapt before publishing

These are unpublished drafts. Replace team and repository details, verify the organizers' content guide, and describe the actual mode demonstrated in your final recording.

## Article draft

### HiveMind: a meeting preparation agent that remembers the relationship

The awkward moment before a recurring client call is familiar: you know you have spoken before, but you cannot remember what was agreed, what you promised, or which constraint mattered most. The details are somewhere in old notes. The meeting starts in five minutes.

We built HiveMind around that problem for HackwithHyderabad 4.0. Instead of asking the user to reconstruct every conversation, the application preserves the relationship history and brings it into preparation for the next meeting.

In our demo, a user signs up and records two conversations with Neha, VP Operations at a logistics company. She is sceptical of AI after a failed pilot, her pilot budget is capped at ₹8 lakh, and her IT head needs all data hosted in India. A generic meeting assistant can suggest introducing participants and discussing priorities. HiveMind brings forward the concrete unresolved threads, including a case study that was promised and never sent.

The memory design uses a Hindsight bank for each contact. The server retains source records for notes, commitments, and preparation preferences. When a meeting is prepared, it recalls relevant context and asks Hindsight to reflect on the objective. Current commitment statuses are supplied explicitly, because an old note saying “I promised to send the proposal” should not override a later completed action.

We also wanted the learning loop to be visible. The Memory lab compares a brief with and without relationship history. After a meeting, the user can save an outcome, add the next commitment, and tell HiveMind how to improve its preparation. A preference for a detailed brief or a stronger focus on budget risks persists into the next interaction.

The application is built with React, Express, PostgreSQL on Neon, and the official Hindsight JavaScript SDK. PostgreSQL preserves the workspace across restarts. Failed cloud sync does not discard notes, and the interface shows which records are still waiting to sync to Hindsight. Source notes remain available for inspection. We do not automatically promote model-generated text into verified memory.

The included offline demonstration uses synthetic contacts and deterministic preparation. Live AI mode requires a configured Hindsight instance. Our tests exercise the workflow, persistence, validation, memory isolation, updated commitments, preference learning, and the SDK's HTTP contract. Before submission, we will demonstrate the same workflow against the configured live instance.

The next step is a pilot with people who run recurring customer or stakeholder meetings. We would measure preparation time, whether important commitments were missed, and how often a brief needed correction. Calendar integration, transcription, and multi-user access are potential extensions; they are not part of the current prototype.

The principle behind HiveMind is simple: the next conversation should benefit from the last one.

**Team:** [add team names]  
**Repository:** [add published repository link]  
**Demo:** [add your final live-Hindsight recording link]

## Social post draft

We built **HiveMind**, a meeting preparation agent for HackwithHyderabad 4.0.

Before your next client call, it brings forward:

- what you discussed last time;
- what you promised and what is still open;
- the constraints and preferences that matter;
- a brief that adapts to your feedback.

The project integrates Hindsight's retain, recall, and reflect operations. Our favorite part is the Memory lab: compare the same meeting with and without relationship history, then watch the next brief change after a new outcome.

Built with React, Express, PostgreSQL (Neon), and the official Hindsight JavaScript SDK.

Current status: working local prototype with a Hindsight integration ready to configure. [Update this sentence after verifying your live instance.]

Repo: [link]  
Demo: [link]  
Team: [names]

#HackwithHyderabad #Hindsight #AIAgents #BuildInPublic
