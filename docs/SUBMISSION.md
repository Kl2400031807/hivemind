# HackwithHyderabad 4.0 submission preparation

This checklist interprets the supplied problem statement as project requirements. It does not authorize installing participant applications, publishing a repository, posting content, or contacting anyone.

## Requirement mapping

| PDF requirement                                | HiveMind implementation / remaining action                                                                                                      |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Meeting Prep Agent: recall past interactions   | Contact timelines and source-backed preparation                                                                                                 |
| Remember promises and missed follow-ups        | Explicit tasks with owners, due dates, current status, and overdue checks                                                                       |
| Learn meeting/preparation preferences          | Brief feedback changes persistent preferences used on subsequent preparation                                                                    |
| Use Hindsight                                  | Official server-side retain/recall/reflect integration, verified live against Hindsight Cloud (2026-12-17)                                      |
| Make memory visibly central                    | Side-by-side Memory lab, source notes, recall evidence, and operation trace                                                                     |
| Show improvement across interactions           | Outcome → updated task state → feedback → regenerated brief workflow                                                                            |
| Clean documented code                          | Formatted source, README, architecture notes, automated checks, dependency lockfile                                                             |
| Demo video                                     | `docs/hivemind-demo.webm`: captioned live-Hindsight walkthrough (2:07) starting from the sign-in page. Add your own narration before submitting |
| Live demo to judges                            | Run locally; walk through the demo script with Hindsight enabled                                                                                |
| GitHub repository                              | Project is ready to place in a repository. No remote repository has been created or published                                                   |
| Band AI desktop                                | The PDF requires participants to download and use Band AI desktop. This remains a participant action                                            |
| Article, social post, video for every teammate | Draft article, post, and demo script included; each member must adapt and publish as required                                                   |
| Official content guide                         | The supplied PDF mentions it but does not provide a usable hyperlink. Obtain it from organizers and reconcile content before submission         |

## Judging alignment

| Criterion                | Weight in PDF | Evidence to show                                                                             |
| ------------------------ | ------------- | -------------------------------------------------------------------------------------------- |
| Innovation               | 30%           | Preparation focused on continuity and unclosed promises, rather than only a general chatbot  |
| Hindsight memory         | 25%           | Actual retained records, recalled facts, reflection, preference changes across interactions  |
| Technical implementation | 20%           | Persistence, explicit source state, validation, retry-safe document IDs, clear errors, tests |
| User experience          | 15%           | Dashboard → one-click brief → outcome → improved brief; mobile interface                     |
| Real-world impact        | 10%           | A recurring professional workflow with a clear target user; user validation is future work   |

## Final participant checklist

- [x] Configure Hindsight, sync, and verify a brief labeled Hindsight AI.
- [ ] Confirm the participant requirements for Band AI desktop.
- [ ] Obtain and follow the organizers' official content guide.
- [ ] Add team names, contact information, and any required submission metadata.
- [ ] Create and push the GitHub repository without `.env` or credentials (the Neon connection string lives only in `.env`).
- [ ] Record the live Hindsight demo with your own narration.
- [ ] Adapt the article and social draft; avoid claiming unverified time savings or a live integration until demonstrated.
- [ ] Have every team member complete their required content deliverables.
- [ ] Rehearse the live demo and keep a recording of a live Hindsight run as backup.

The PDF mentions a Hindsight Cloud promotional code, `MEMHACK1218`, and a credit amount. This is information from the supplied brief, not a verified current promotion. Check its validity directly with the event or provider.
