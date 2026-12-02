# How we work (TR-83)

Who decides what, how the board runs and when a ticket is done. Owner decision, 2026-11-27.

## Roles

| Who | Does | Decides |
|---|---|---|
| **Angelo** (owner) | Writes and orders the tickets, answers their questions, and enters what the stores need in App Store Connect and Play Console | Product and design: what goes in and in what order, the rules (frequencies, the free limit, what is Pro), the look, and every store declaration |
| **Claude Code** (development) | Builds each ticket in code with its tests, commits it under the ticket's key, says in the ticket what changed and how to test it, and moves it to Ready QA | How the code does it, within Angelo's decisions and `CLAUDE.md` |
| **Device QA** (whoever tests on the phones) | Tests each Ready QA ticket on a real iPhone and a real Android phone, and files what fails as a bug | Whether a ticket passes on a device |

A question for Angelo goes in the ticket, and the ticket waits until it is answered there. Jira comments are in English, like the tickets.

## The board

A Kanban board, with no sprints: Jira project `TR`. Tickets are taken in the order Angelo sets.

- **Labels**: a phase (`mvp`, `v1-1`, `v2`), a wave (`wave-1` … `wave-6`) and an area. Titles start with the wave, `[Wn]`; a bug found on a device starts with `[QA]`.
- **Size**: S, M or L, with no points, as a label (`size-s`, `size-m`, `size-l`).
  - **S**: one change in one place, with its test: a text, a colour, a rule.
  - **M**: a feature or a fix across one screen and what it reads, with its tests.
  - **L**: several screens, native code (a new development build) or a store declaration. Split it when it can be split.
- **Waves** are an order and a label, not time boxes:

| Wave | Content |
|---|---|
| 1 · Foundations & engine | E1, E2, validation tasks, design decisions (TR-90) |
| 2 · Core screens | Editor, Today, Month grid, logo |
| 3 · Complete the MVP | Stats, reminders, settings/Free-Pro, onboarding, E2E, analytics, performance |
| 4 · Beta & launch | Closed beta, store listings, privacy, launch, pricing, niche, metrics |
| 5 · v1.1 | Widget, sharing, templates, Pro purchase, guided routine |
| 6 · v2 | Account & sync, shared routines, Health, voice, push |

### How a ticket moves

| Status | The ticket is | Moved there by |
|---|---|---|
| **To Do** | Written, with its acceptance criteria, and not started | Angelo |
| **In Progress** | Being built. One done only in part stays here, with a "Remaining" comment | Claude Code |
| **Ready QA** | Built and committed with the tests, the typecheck and lint green, and a comment saying what changed and how to test it | Claude Code |
| **QA** | Being tested on a real device | Device QA |
| **Done** | Passed on a real device: the definition of done holds | Device QA |

A ticket that fails on a device goes back to In Progress with what failed, or a new `[QA]` bug is filed and linked to it. Epics move through **In Review** instead: an epic is In Review once all its stories are built (Ready QA or later), and Done when they are all Done.

## Definition of done

Acceptance criteria met · `npm run lint`, `npm run typecheck`, `npm test` green · reviewed on a real device (iOS and Android) · every visible string in `es.json` and `en.json`.

## Design decisions

TR-90's are recorded in [`backlog.md`](backlog.md) with their owner, date and evidence, closed on 2026-11-27 as built; the interviews (TR-85) were closed as superseded. Changing one is a ticket of its own (the alternatives wait in TR-98).

## Every week

Fifteen minutes on the numbers: what the stores show and, once analytics is on, the dashboard ([`metrics.md`](metrics.md), TR-89).
