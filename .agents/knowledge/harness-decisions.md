# Harness Decisions

Read this when checking or changing the harness,
at the periodic reclamation (`.agents/knowledge/maintenance.md`),
when proposing to make any part of the harness stricter or looser,
or when a condition below or a premise in `AGENTS.md` seems to have changed.

Settled on 2026-12-16.
The harness is right only while the conditions below hold.

## Conditions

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

### Likely to change

These four are also listed in `AGENTS.md`:

- only one maintainer merges;
- a person inspects after every task, and no agent is started automatically;
- the goal of a change can be stated before work starts;
- the repository is maintained for years.

### What each condition drives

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

### When you notice a change

1. Do not adjust the harness to the new condition inside another task.
2. State what you observed and which rows above it touches,
   as a pending decision (`.agents/knowledge/agent-authority.md`).
3. After the maintainer decides, the same pull request updates
   the table above, the list in `AGENTS.md` when one of the four changed,
   and the files of the reopened parts.

## Key Decisions & Rationale

- **Single `AGENTS.md` entrypoint (`<= 120` lines), no `CLAUDE.md`.**
  *Why:* Claude Code reads `AGENTS.md` natively when `CLAUDE.md` is absent,
  preventing dual-entrypoint drift. Task-specific rules live in `.agents/knowledge/`
  and `.agents/skills/` so always-loaded context stays lean.
- **Management code in Node TypeScript only; no specification tool (`README.md` + checks).**
  *Why:* The hub's checks and website already share a Node/pnpm workspace,
  keeping the toolchain minimal while `scripts/check_hub.ts` and
  `scripts/check_harness.ts` enforce every mechanical rule deterministically.
- **Four-part design issue only for rules, checks, or site behaviour; direct PR for entries, docs, and copy.**
  *Why:* Entry rules, check strictness, and site behaviour affect contributors
  and downstream users, so stating goals, non-goals, verification, and affected
  files up front keeps scope clear without adding a blocking approval gate.
- **Agent Plugins v1.0.0 root `plugin.json` with deterministic generator `scripts/gen.ts`.**
  *Why:* Keeping `plugin.json` as the single portable manifest and deriving
  `.claude-plugin/` and `.agents/plugins/marketplace.json` via `just gen`
  prevents manifest drift across Claude Code, Codex, and Antigravity
  (`just gen --check` fails on stale or missing generated files).
- **Root-as-plugin isolation via `skills/` and `metadata.internal: "true"`.**
  *Why:* Installers scan `skills/` for entries; keeping only hub entries in
  `skills/` and marking project skills under `.agents/skills/` as internal
  keeps repository tooling out of users' skill lists.
- **Publishing gate (`just publish-check`) and container/token boundaries over `"ask"` prompts.**
  *Why:* Issues, pull requests, comments, and pushed commits are public and
  cannot be fully erased, while `"ask"` prompts exhaust reviewers without
  stopping code execution. `.claude/settings.json` catches careless commands
  and `just publish-check` gates every outward write.
- **Human-written prose (`human-writing`) and independent review (`.agents/knowledge/review.md`).**
  *Why:* Author agents miss blind spots in their own diffs; clean-context
  subagent review catches implementation, security, and pipeline issues before
  marking a pull request ready.

## Left out on purpose

- **Format specification ownership:** the Harness Markdown format specification
  lives in `hoshiori-dev/harness.md`, never here, so the format has one source
  of truth.
- **OpenSpec workflow:** not used in this repository; `README.md` and the check
  scripts define the entry and site contract directly.
- **CI visual or prose quality gates:** `human-writing` and `DESIGN.md` visual
  checks stay in human and preview review rather than CI scripts.
- **Live client execution in CI:** CI has no client credentials; local
  validation uses `claude plugin validate .`, `agy plugin validate .`, and
  `codex plugin marketplace add .`.
- **Milestones, project boards, releases, and tags:** omitted to avoid
  duplicating issue and pull-request state.

## Source of truth

- Code and `justfile` win over any prose document that describes them
  (`.agents/knowledge/maintenance.md`).
- Entry contract: `README.md` (mirrored in `README.zh.md`) and `scripts/check_hub.ts`.
- Plugin manifests: root `plugin.json` via `scripts/gen.ts`.
- Website visual tokens and layout: `DESIGN.md` and `site/src/`.
- Repository harness conditions and cross-layer decisions: this file and `AGENTS.md`.
- Merging, remote settings, and judging an entry's substance stay with the maintainer.
