# OpenSpec Model, Artifact Authority, and Spec Architecture

Read alongside [../SKILL.md](../SKILL.md) when introducing OpenSpec's SDD model,
designing an architecture-aligned `openspec/specs/` directory layout,
setting mutability boundaries across `spec`, `design`, and `tasks`,
or authoring `spec-workflow.md` and custom schemas.

## 1. OpenSpec's Native SDD Model

OpenSpec is built as a **lightweight agreement layer** around four core principles:

1. **Fluid, not rigid:** commands are independent actions, not locked waterfall phases.
   Dependencies show what is unlocked next; authors can revise upstream artifacts whenever reality shifts.
2. **Iterative, not waterfall:** requirements and understanding deepen during implementation.
   Rather than freezing an immutable spec up front across all artifacts, OpenSpec expects iterative refinement.
3. **Easy, not complex (Progressive Rigor):** keep most changes in *Lite* mode—short behaviour-first requirements,
   explicit boundaries, and key scenarios—reserving *Full* specs for high-risk API, security, or cross-team work.
4. **Brownfield-first:** real engineering modifies existing software far more often than it builds greenfield systems,
   so OpenSpec models changes as **deltas** against current behaviour rather than rewriting full PRDs.

### Truth vs. Change separation and OPSX DAG

```text
openspec/
├── specs/<capability-path>/spec.md      Living truth: how the system behaves right now
└── changes/<change-id>/                 Isolated change workspace (one folder per change)
    ├── .openspec.yaml                   Metadata: schema, created, skip_specs, retire_capabilities
    ├── proposal.md                      Why + What Changes + Capabilities + Impact
    ├── design.md                        How: high-level technical approach and trade-offs (optional)
    ├── tasks.md                         Agent's execution checklist (- [ ] / - [x])
    └── specs/<capability-path>/spec.md  Delta Specs: ADDED / MODIFIED / REMOVED / RENAMED
```

Under OpenSpec's default `spec-driven` YAML action schema (`OPSX`, whose in-session `/opsx:*` slash commands drive each stage alongside the deterministic `openspec` CLI),
`specs` and `design` both depend in parallel on `proposal`,
and `tasks` depends on both `[specs, design]`, feeding `apply` (which tracks `tasks.md`).
Archiving folds `changes/<id>/specs/` into `openspec/specs/`
and moves the change folder under `openspec/changes/archive/YYYY-MM-DD-<id>/`:

- **`proposal.md`**, **`design.md`**, and **`tasks.md`** archive as historical change records;
  **only `specs/` merges into permanent system truth (`openspec/specs/`).**
- **Delta operations:**
  - `## ADDED Requirements`: new capabilities or behaviours; new capabilities require `## Purpose` (>= 50 chars)
    or archive leaves a `TBD` placeholder.
  - `## MODIFIED Requirements`: changed existing behaviour—must copy the **entire** existing requirement block
    and all its scenarios from `openspec/specs/`, because archiving replaces the whole requirement block.
  - `## REMOVED Requirements`: deprecated behaviour with `**Reason**` and `**Migration**`.
    Removing a capability's last requirement deletes its living spec file and requires `retire_capabilities: true`
    in `.openspec.yaml`.
  - `## RENAMED Requirements`: `FROM:` / `TO:` rename pairs.
- **Formatting invariants:** requirements use RFC 2119 keywords (`SHALL`/`MUST` for hard obligations)
  kept concise (<= 500 chars for strict validation); scenarios strictly use `#### Scenario: <name>` (4 hashes)
  with `- **WHEN**` (or `GIVEN`) and `- **THEN**` steps.
- **Non-behavioural changes:** pure refactors, tooling, or docs with zero spec deltas set `skip_specs: true`
  in `.openspec.yaml` (otherwise `openspec validate` rejects zero-delta changes).

### How OpenSpec compares with other SDD tools

| Dimension | OpenSpec | Feature-Snapshot Tools (e.g. Spec Kit) | IDE-Locked Workflows | Disposable `SPEC.md` |
|---|---|---|---|---|
| **Truth model** | Living `openspec/specs/` updated via delta merge on archive | Global constitution + numbered `specs/NNN-name/` feature snapshots; no native merge | Feature files managed inside IDE state | No living spec; folded or deleted after merge |
| **Change expression** | Minimal diffs (`ADDED` / `MODIFIED` / `REMOVED` / `RENAMED`) | Full per-feature specification snapshot | Structured syntax (e.g. `WHEN ... SHALL ...` EARS—Easy Approach to Requirements Syntax—clauses) inside the IDE | Per-change goal and acceptance note |
| **Control model** | Fluid YAML-schema DAG (actions, not gates) | Staged pipeline (`specify` → `plan` → `tasks` → `implement` → `converge`) | IDE-orchestrated step loop | Conversation or plan-mode agreement |
| **Built-in tooling** | `validate --strict`, DAG `status`, deterministic `archive` | Templates, extensions, overlays, convergence prompt (no built-in validator or archive) | IDE-integrated checks | None |
| **Sweet spot** | Brownfield evolution, parallel work, long-lived repos | Greenfield setup, multi-process standardization | Teams committed to one Agentic IDE | Prototypes and single-cycle spikes |

## 2. Three-Tier Artifact Differentiation and Mutability

Because **only `specs/` enters permanent living truth**, locking every artifact equally breaks OpenSpec's iterative strength.
Separate artifacts by role and mutability friction:

| Artifact | Engineering Role | Default Mutability & Authority |
|---|---|---|
| **`spec`** (delta `specs/` + `proposal` capability scope) | **Minimal behavioural contract:** states only the observable outcomes required for acceptance—like TDD expected test results without dictating implementation. Tells future engineers what is mandatory (`SHALL`/`MUST`) vs. out of scope. | **Hard agreement:** requires human consent before changing agreed contracts (unless the project explicitly configures bidirectional autonomous adjustment for early exploration). |
| **`design.md`** | **Flexible high-level guidance:** records architectural boundaries, data/dependency trade-offs, and rejected alternatives—never step-by-step execution plans or line-by-line code edits. Litmus test: *"Would I reject an alternative reasonable implementation in code review?"* Omit for trivial changes. | **Fact-derived default:** for normal risk, agents edit `design.md` first when a clearly better option emerges and report the change with rationale at delivery; for high-risk architecture, migrations, or security boundaries, recommend human pre-approval. |
| **`tasks.md`** | **Agent's execution planner:** translates agreed `spec` and `design` into single-session executable steps with inline test/doc tasks. Tracks progress via `[x]` (or `[ x]`) checkboxes; because `spec_changes` scans every non-fenced checkbox line in `tasks.md`, write any non-blocking post-review follow-up notes (such as an optional `## Workflow follow-up` section) as plain bullets without checkboxes. | **Zero-cost agent autonomy:** agents add, split, merge, or reorder tasks freely without human action. Completion still anchors on executable `spec` scenarios—never on deleting a task to skip verification. |

When reality during coding contradicts a `spec` requirement (an impossible bound, missing external API,
or prohibitive migration cost), do not hack around it silently: pause, explain the contradiction,
and agree on a spec revision before continuing.

## 3. Architecture-Aligned Spec Layout and Governance Boundaries

Unstructured `openspec/specs/` folders become impossible for both humans and agents to search.
Before creating the first spec:

1. **Map specs to real codebase architecture:** inspect the project's modules, bounded contexts,
   public APIs, or shipped component catalogs. Choose a clean hierarchy:
   - *Flat or nested capability domains* (`openspec/specs/auth/spec.md`, `openspec/specs/billing/invoices/spec.md`)
     for applications, APIs, and libraries;
   - *Two-tier catalog + 1-to-1 component specs* (`openspec/specs/<catalog>/spec.md` + `openspec/specs/<catalog>/<name>/spec.md`)
     only when shipping discrete enumerable components (such as skills, plugins, or MCP tools) where missing a spec is a bug.
2. **Present the tree to the user first:** render the proposed `openspec/specs/` directory tree
   and domain ownership rules in conversation so the maintainer can adjust boundaries before any spec is written.
3. **Persist the map in project knowledge / skill:** record the confirmed directory tree and lookup rules
   in `.agents/knowledge/spec-workflow.md` (and/or a dedicated project skill),
   with `openspec/config.yaml` pointing to it so every future agent knows where to read and place specs.
4. **Brownfield discipline:** create a domain spec only when a change creates or modifies that domain;
   never backfill specs for untouched legacy code.
5. **Default exclusion of project governance:** keep agent harnesses, CI workflows, linters, templates,
   and internal docs out of `openspec/specs/` (checked deterministically by harness checks and CI instead).
   Ask the user with this default during setup; for large internal refactors needing recorded rationale,
   use `.openspec.yaml` with `skip_specs: true` (proposal + design + tasks, zero delta specs).

## 4. Thin `openspec/config.yaml` vs. Custom Schemas

- **Start with `openspec/config.yaml`:** select `schema: spec-driven`, keep `context:` to a short pointer
  toward `.agents/knowledge/spec-workflow.md` plus the agreed `openspec/specs/` map,
  add concise per-artifact `rules:`, and set `operations.apply` / `operations.archive` guidance
  (for example, overriding generic generated skills so archiving runs after review via `spec_changes archive`).
- **Promote to `openspec/schemas/<name>/schema.yaml` only when needed:** fork `spec-driven`
  (`openspec schema fork spec-driven <name>`) only when fixed domain skeletons or extra review artifacts
  (such as `research` or mandatory component scenarios) become repetitive across many changes.

## 5. Falsifiability Loop, Drift Resolution, and Authoring Craft

- **Verification by execution:** `openspec validate --strict` verifies Markdown structure, not runtime behaviour.
  Every requirement needs scenarios verifiable by running tests, CLI commands, or explicit runtime checks—
  never by reading code diffs.
  Report any unexecuted scenario honestly as unverified.
- **Drift is active falsehood:** when living `openspec/specs/` disagrees with shipped code, future agents will
  trust the wrong spec and build on it. Halt feature work on that capability and explicitly fix the code,
  update the spec via a change, or retire the dead capability (`retire_capabilities: true`).
- **Agent authoring craft for contracts and schemas:**
  - *One source of truth:* never copy spec text into issues, PR bodies, or `AGENTS.md`—link to the branch change folder.
  - *Environment as live truth:* instruct agents to run `openspec --help` rather than caching volatile flags in prose.
  - *Model-floor clarity & positive framing:* state the exact structural traps (4-hash scenarios, full `MODIFIED` block copies,
    50+ char new-capability `## Purpose`) and pair prohibitions with positive targets.
