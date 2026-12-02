# Conditions

Read when a condition below seems to have changed,
at the periodic reclamation (`.agents/knowledge/maintenance.md`),
and when proposing to make any part of the harness stricter or looser.

The harness is shaped by the conditions below, recorded on 2026-12-01.
It is right only while they hold.

## The conditions

| Condition | Value | How it was settled |
|---|---|---|
| Cost of a wrong change | medium: an entry is copied into other people's projects and cannot be recalled | inferred, not corrected by the maintainer |
| How long it is maintained | years | inferred, not corrected |
| Who depends on the conventions | one maintainer, plus outside contributors and their agents | inferred, not corrected |
| How unattended agents are | the maintainer inspects between tasks; no agent is started automatically by an issue or a comment | inferred, not corrected |
| Can the goal of a change be stated before work starts | yes | answered by the maintainer |
| Hosting | GitHub, public repository `hoshiori-dev/harness.hub` | observed from the git remote |
| Clients and weakest model | Claude Code, Codex, Antigravity; the Sonnet, Terra, and Flash tiers | inferred, not corrected |
| Concurrency | one agent writes to the repository at a time | assumed, not corrected |

"Inferred, not corrected" means an agent proposed the value
and the maintainer let it stand. It is weaker than an answer:
when evidence contradicts one, raise it.

Decided by the maintainer, and not conditions to re-argue in a task:
no specification tool (rules are `README.md` plus the checks);
management code in Node only;
the format itself is changed in `hoshiori-dev/harness.md`, never here;
merging, remote settings, and the substance of an entry stay with a person.

## Likely to change

These four are also listed in `AGENTS.md`:

- only one maintainer merges;
- a person inspects after every task, and no agent is started automatically;
- the goal of a change can be stated before work starts;
- the repository is maintained for years.

## What each condition drives

A change in a condition reopens the parts of the harness it drives.
Reopening means: the maintainer decides those parts again.
An agent proposes this; it does not redecide.

| When this changes | Reopen |
|---|---|
| Agents run unattended, or are started by an issue or a comment | the environment (container, network, credentials: `.agents/knowledge/environment.md`); what an agent may do without asking (`.agents/knowledge/agent-authority.md`); whether a check runs at session start |
| More than one person merges | the ruleset and the review step (`.agents/knowledge/platform-settings.md`, `.agents/knowledge/review.md`); who owns each gate |
| The goal of a change can no longer be stated up front | the issue-first rule and what "done" means (`.agents/knowledge/github-workflow.md`) |
| The repository becomes short-lived, or loses its outside contributors | how much is written down and machine-checked: the knowledge files, `just harness-check`, the reclamation (`.agents/knowledge/maintenance.md`) |
| Outside contributors stop sending untrusted text, or start sending more kinds of it | the required checks and the hook (`.agents/knowledge/checks.md`); the untrusted-text rule (`.agents/knowledge/entries.md`) |
| The repository stops being public, or agents stop pushing | the publishing gate and the permission list (`.agents/knowledge/agent-authority.md`) |
| More than one agent writes at a time | branch ownership and pushing (`.agents/knowledge/git-workflow.md`) |
| A client is added or dropped, or the weakest model changes | how explicitly the harness files are written; the project skill links |
| The cost of a wrong change rises (entries are installed and run, not only read) | the review basis for an entry (`.agents/knowledge/review.md`) and what `just hub-check` enforces |

## When you notice a change

1. Do not adjust the harness to the new condition inside another task.
2. State what you observed and which rows above it touches,
   as a pending decision (`.agents/knowledge/agent-authority.md`).
3. After the maintainer decides, the same pull request updates
   the table above, the list in `AGENTS.md` when one of the four changed,
   and the files of the reopened parts.
