# Spec Kit Model, Product-Harness Alignment, and Design Choices

Read alongside [../SKILL.md](../SKILL.md) when mapping GitHub Spec Kit's native workflow onto a repository harness,
designing `.specify/memory/constitution.md`, or deciding permission, quality-gate, and snapshot-lifecycle boundaries.

## 1. Native Spec Kit Architecture (`github/spec-kit`)

Spec Kit centers on **the Power Inversion**: code serves executable specifications rather than leaving specs as throwaway scaffolding.
The toolkit organizes delivery around explicit constitutional governance, staged Markdown blueprints, and ecosystem extensions:

- **`.specify/memory/constitution.md`:** repository principles enforced via `Constitution Check` gates inside `plan.md` (before research and after Phase 1 design),
  and cross-checked by `/speckit.analyze`.
- **`specs/<feature>/` per feature:**
  `spec.md` (pure What/Why user stories, acceptance scenarios, `[NEEDS CLARIFICATION]` markers, zero tech-stack leakage),
  `plan.md` plus optional companion design artifacts (`research.md`, `data-model.md`, `contracts/`, `quickstart.md`),
  and `tasks.md` (ordered phases, `[P]` parallel markers, and `[US1]` story traceability).
  Branches link cleanly via `NNN-short-name` (auto-incremented by scanning `specs/` and branches) or `--timestamp` (`YYYYMMDD-HHMMSS-short-name`),
  overridable with `.specify/feature.json` or `SPECIFY_FEATURE`.
- **Staged commands and quality checks:**
  `constitution` -> `specify` -> `clarify` -> `plan` -> `checklist` -> `tasks` -> `analyze` -> `implement` -> `converge`
  (where `converge` audits code against `spec.md`/`plan.md` after implementation and appends missing work as `## Phase N: Convergence` inside `tasks.md`).
- **Ecosystem adaptation:**
  community extensions (such as `bug`, `assess`, `git`), **presets** (overriding default templates and prompts cleanly without forking Spec Kit core),
  **workflows** (sequencing multiple slash actions with optional human review gates), **overlays**, and **bundles**.

## 2. Constitution Design: Thin Situational Routing vs. Native Full Text

Spec Kit natively populates `.specify/memory/constitution.md` with prose clauses, SemVer headers, and technical red lines.
In repositories that already maintain a knowledge base (`.agents/knowledge/` or `docs/`), repeating those rules verbatim inside `constitution.md` creates **dual-source drift**.

| Option | When to pick | Structure & `/speckit.constitution` rule |
|---|---|---|
| **Default: Thin situational routing table** | Project already keeps architecture and standards in a knowledge base | `constitution.md` holds no duplicated rules—only a **"When running phase X or changing Y -> open knowledge file Z"** table, plus a top meta-instruction requiring agents to load every matched file and treat its mandatory rules as active `MUST` clauses during `Constitution Check` and `/speckit.analyze`. Subordinated from default `/speckit.constitution` overwriting (or customized via a Spec Kit **preset**); tracked by git history without constitutional SemVer bumps |
| **Alternative: Native Spec Kit full constitution** | Early greenfield project with no separate knowledge base yet | Keep canonical project rules directly inside `.specify/memory/constitution.md`, and have `AGENTS.md` point to it instead of duplicating them |

Starter structure for the default thin situational routing table:

```markdown
# Project Spec Kit Constitution

Before marking `Constitution Check` or `/speckit.analyze` complete,
you MUST read every linked knowledge file matching this feature and treat its non-negotiable rules as `MUST` constraints.
Never copy rule bodies into this file.

| When the feature or command touches | Read |
|---|---|
| `Constitution Check` / system boundaries | `docs/architecture.md` or `.agents/knowledge/architecture.md` |
| API contracts, schemas, or migrations | `.agents/knowledge/api-and-data.md` |
| Auth, credentials, or external integrations | `.agents/knowledge/security.md` |
| Acceptance criteria and verification commands | `.agents/knowledge/verification.md` |
```

## 3. Four-Layer Mutability Gradient (Mandatory Choices)

| Artifact | Default rule | Tool & process rationale | When to override (always confirm with developer) |
|---|---|---|---|
| **1. Constitution** (`.specify/memory/constitution.md`) | Human-owned | Defines global routing or non-negotiable project boundaries; protected via `CODEOWNERS` / maintainer review | Only when greenfield team chooses native full constitution edited jointly during setup |
| **2. Behavioral contract** (`spec.md`) | Human pre-confirmation | Protects What/Why acceptance boundaries and clarifies assumptions before technical design | Single-person prototypes accepting bidirectional refinement |
| **3. Technical blueprint** (`plan.md`, `data-model.md`, `contracts/`) | **Follow Spec Kit default: human pre-confirmation before edits** (`research.md` stays freely appendable) | Spec Kit binds `Constitution Check` and schemas directly inside Phase 1 design | Relax to **risk-based** or **`--spec-only` Tier 2 locking** in solo repos, purely internal reversible refactors, or teams locking only external `contracts/` + `data-model.md` |
| **4. Execution list** (`tasks.md`) | **Intentional departure: free agent ticking, splitting (`T004a`/`T004b`), and dependency-safe reordering** | Strict checklist locks choke agent autonomy on evolving codebases; keep `[US*]` traceability tags, completed history, and `converge` gaps without silent scope cuts | Compliance-heavy teams may opt back into locked task manifests where any task removal needs human review |

## 4. Post-Converge Feature Lifecycle (Default Cleanup vs. Native Keep)

Because Spec Kit has no delta merge into living capability specs, retaining every `specs/NNN-*` folder unconditionally causes older snapshots to contradict newer ones during brownfield search.

- **Default (`cleanup` lifecycle, intentional departure):**
  1. Run `/speckit.converge` cleanly on the PR branch while `specs/<feature>/` still exists.
  2. Fold durable architecture, contract, or behavioral truths into the project's knowledge base (updating `constitution.md` routing if a new knowledge file was added).
  3. Delete `specs/<feature>/` directly in the implementing PR (`git rm -rf`) before marking ready—never maintain a parallel `specs/archive/` tree in working files; git commits and PR history keep the audit trail.
  4. Configure branch/feature creation with **`--timestamp`** (`YYYYMMDD-HHMMSS-short-name`) so deleting past folders never causes `create-new-feature` `NNN` sequence reuse.
- **Alternative (`keep` lifecycle, Spec Kit native):**
  1. Keep `specs/NNN-*` folders as chronological feature history (`NNN` numbering stays safe).
  2. Enforce strict truth separation in `AGENTS.md` and knowledge: current global invariants live in the knowledge base, whereas `specs/NNN-*` records point-in-time feature history. Mark overtaken specs explicitly (`Status: Implemented`, `Superseded by: <newer-feature>`) whenever later work replaces their behavior.

## 5. Quality Gate Rigor Matrix

| Spec Kit command | Default posture | Trigger condition | Notes |
|---|---|---|---|
| **`/speckit.clarify`** | **Conditionally required** | `spec.md` holds `[NEEDS CLARIFICATION]` or key scope ambiguity before `/speckit.plan` | Keeps `plan.md` from building on unvalidated guesses |
| **`/speckit.analyze`** | **Required by default** | After `/speckit.tasks`, before `/speckit.implement` | Verifies agent loaded `constitution.md`-routed knowledge files and checked `spec <-> plan <-> tasks` consistency |
| **`/speckit.converge`** | **Required by default** | After implementation, before knowledge folding & cleanup (or before PR ready in `keep`) | Critical under `cleanup`: cannot re-run after `specs/<feature>/` is deleted |
| **`/speckit.checklist`** | **Risk-based optional** | High security, compliance, public API, or multi-service features | Skip on routine internal features to preserve iteration speed |
