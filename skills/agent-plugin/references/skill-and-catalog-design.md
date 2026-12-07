# Skill Authoring, Catalogs, Portability, and Behavioral Testing

Read alongside [../SKILL.md](../SKILL.md) when designing shipped skills,
setting shared context budgets, writing portable scripts or MCP servers,
pairing optional specs with shipped catalogs,
evaluating skills in clean-context subagents, or diagnosing misbehaving skills.

## Authoring skills to the capability floor

A skill earns its context load in two ways, separately or together:
**context provision** (supplying project conventions, non-obvious procedures, or exact APIs the agent lacks)
and **output restriction** (reducing variance so runs follow a reliable process and produce consistent quality).
If the agent already completes the task reliably bare, do not ship a skill for it.

- **Write to the weakest supported model tier.**
  A distributed plugin runs across varied model capabilities and harnesses.
  Make every model-relative judgement—what the agent lacks, what counts as standard,
  and whether a sentence changes behaviour—against the declared **weakest supported model tier**,
  not the strongest model available during authoring.
  A stronger model tolerates explicit structure it does not need; a weaker one breaks without it.
- **Teach the approach, not one worked instance.**
  Instructions must survive task variations.
  Give **one default per decision** and state alternatives in at most one sentence;
  presenting equal options causes agents to choose inconsistently across runs.
- **Calibrate specificity to fragility.**
  Fragile or ordered operations need prescriptive steps;
  where multiple approaches are valid, explain *why* rather than dictating *what*.
  Write concisely and directively for agents, with no conversational filler.

### Instruction patterns and assets

Apply patterns only where they reduce real failure modes, never by obligation:

- **Gotchas:** non-obvious domain facts an agent would get wrong by reasonable assumption
  (such as misleading field names or soft deletes).
  Add a gotcha only when an observed mistake reveals a reusable failure mode;
  generic advice ("validate inputs") adds no signal.
- **Checklists:** for multi-step workflows with dependencies or verification gates.
- **Validation loops:** do → validate → fix → repeat;
  design validators whose error messages state what is wrong and how to fix it
  so the agent can self-correct in a single turn.
- **Plan-validate-execute:** for batch or destructive edits—produce a structured plan,
  validate it against a source of truth, then execute without skipping validation.
- **Templates (`assets/`):** only for intentionally fixed or stable-pattern material the agent copies or lightly edits.
  Content needing task-specific judgement or flexible organization stays as instructions in `SKILL.md` or `references/`.
  An asset may carry inline placeholders or comments marking what to fill in,
  but surrounding how-to-use framing (when and how to apply it) lives in `SKILL.md` or a reference
  so the asset itself remains copy-ready.

### Descriptions, invocation modes, and shared plugin budgets

Because a skill's `description` is the only text loaded before activation,
treat every character as permanent context cost across the entire plugin:

- **Structure:** open in third person, front-load the skill's **leading word**
  (never open with filler such as "This skill helps..."),
  compress the capability into a short lead-in clause,
  spend most of the character budget on triggers,
  and restate nothing from the body.
- **Trigger mining:** cover every signal that should activate the skill—direct naming,
  indirect user phrasings that never mention the domain, intent verbs (`create`, `review`, `fix`),
  user scenarios, observed agent misbehaviour the skill fixes,
  the shape of the file or artifact at hand, lifecycle events, domain questions,
  and explicit exclusions ("Not for ...").
  Keep **one trigger per branch**; collapse synonym phrases.
- **Shared description budget across the plugin.**
  Clients load all enabled skills' names and descriptions under a shared cap
  (for example 8,000 characters or 2% of context in Codex).
  Enforce both per-skill character limits and a combined plugin-wide ceiling in validation checks.
- **Invocation mode & cross-client portability.**
  Default to model-invoked so agents and companion skills can discover the skill automatically.
  Mark a skill user-only only when it must never run unprompted
  (because humans then carry the cognitive load of remembering its name).
  Because `disable-model-invocation: true` is a host-specific extension rather than part of the core Agent Skills spec,
  clients that do not implement it will still invoke the skill automatically unless paired with client-specific opt-outs
  (such as sibling `agents/openai.yaml` policy) or kept out of shared skill directories.
  When a skill's workflow relies on another skill calling it via its description,
  document that assumption explicitly—not every host keeps all skill descriptions in context.

### Information hierarchy, leading words, granularity, and pruning

Rank content by how immediately the running agent needs it:

1. **Steps (`SKILL.md`):** ordered actions.
   Add a checkable `Done when: <criterion>` boundary only where premature completion or thin work is likely;
   make it exhaustive where coverage matters ("every modified file checked", not "produce a list")
   and omit criteria on simple steps where they add no reliability.
2. **In-file reference (`SKILL.md`):** rules and facts consulted on demand;
   co-locate a concept's definition, rules, and caveats under one heading.
3. **Disclosed references (`references/`):** branch-specific detail behind an explicit conditional pointer
   ("Read `references/errors.md` when the request fails", never "see `references/`").
   Assets in `assets/` are copied rather than read and take no read condition.

- **Leading words:** prefer compact concepts widely attested in model pretraining
  over niche jargon so weaker models recruit the right strategy across harnesses;
  echo the same leading words in both `description` and body,
  and replace weak advice ("be thorough") with concrete demands ("exhaustive sweep").
- **Granularity:** split a skill only when the cut earns its load—either
  **by invocation** (a distinct trigger or skill-to-skill target)
  or **by sequence** (when visible downstream steps tempt an agent to rush the current step,
  split across a real context boundary such as a second skill or subagent dispatch).
- **Layout boundaries for shipped skills (`skills/<name>/`):**
  `name` matches the directory name (lowercase `a-z`, `0-9`, single hyphens, max 64 chars);
  keep `SKILL.md` under ~500 lines (~5,000 tokens);
  create `scripts/`, `references/`, `assets/` only when populated;
  link every bundled file at first mention using relative paths inside `skills/<name>/`;
  keep shipped skills free of nested `README.md` files (`SKILL.md` is a shipped skill's sole entry point—distinct from hub entries that pair `README.md` with `SKILL.md`).
- **Three pruning passes** before shipping (covering both `description` and body):
  1) **Deduplicate:** give every rule or fact a single source of truth; collapse or pointer-ise duplicates.
  2) **Relevance:** cut obsolete notes, exposition, and branch leakage.
  3) **No-op hunt:** inspect sentence by sentence—delete any sentence whose removal does not change behaviour on the weakest supported model tier.
  Stop only when deleting one more sentence would degrade floor-tier behaviour.

## Portability of shipped scripts and assets

Bundle a script under `scripts/` only when identical deterministic logic would otherwise be regenerated every run
(validators, parsers, formatters); let agents write one-off logic inline.

- **Self-contained runtime declarations:**
  embed dependencies inline (for example Python scripts with `#!/usr/bin/env -S uv run --script` and PEP 723 `# /// script` headers pinning exact versions)
  or document the single bare command expected on the user's `PATH` in the plugin README.
  Declare required script runtimes in the skill's `compatibility` frontmatter (max 500 chars);
  omit `compatibility` on `SKILL.md`-only skills.
- **Non-interactive CLI contract:**
  accept all inputs via flags (no interactive prompts that hang unattended shells);
  support `--help` with a usage example;
  emit structured data (JSON preferred) to `stdout` and diagnostics to `stderr`;
  use exit codes `0` (success), `1` (findings/error), and `2` (bad arguments);
  remain idempotent across retries;
  return errors stating both what failed and how to fix it;
  and default outputs exceeding ~10,000 characters to a concise summary with `--full` or `--output FILE`
  so host truncation cannot hide failures.
- **Zero repository leakage & script checks:**
  reference only `${PLUGIN_ROOT}` or relative paths inside the skill directory,
  never internal `.agents/` paths, maintainer names, or private hosts;
  keep copyable project templates free of plugin self-promotion.
  Verify every added or changed script in an isolated test run for
  `--help` plus its usage example, a representative success, an identical repeated run proving idempotence,
  and invalid arguments exiting `2` with an actionable diagnostic.

## Portable MCP servers and client-specific agents

- **MCP servers (`mcp.json` + `mcp/<name>/`):**
  declare servers in portable `mcp.json` using supported transports (`stdio`, `streamable-http`, or `sse`),
  allowing `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` **only** in `args`, `env`, and `cwd`
  (never in `command` or `url`, where the Agent Plugins spec requires a bare `PATH` executable, `./`-relative command, or literal URL).
  Include an automated smoke test launching each server using `mcp.json`'s exact `command` and `args`
  (substituting `${PLUGIN_ROOT}` with the repo path), checking `tools/list`, and invoking each tool.
- **Client-specific agents (`com.<vendor>.<client>/agents/`):**
  ship packaged agents only for clients declared agent-capable in the client registry;
  keep `name` and `description` identical across client copies while confining client-specific model/tool names to each client's file;
  and restrict packaged agents to **read-only tools by default** unless the design justifies write access.

## Recommended optional pattern: 1-to-1 catalog-to-spec pairing (SDD)

When a project adopts Spec-Driven Development for shipped components
(via OpenSpec or a lightweight proposal directory such as `specs/`):

- **Catalog rules (`specs/<catalog>/spec.md`):** hold invariants shared across every entry in that catalog
  (`skill`, `mcp`, client `agent`, and v1.1.0 `hooks`).
- **Component specs (`specs/<catalog>/<name>/spec.md`):** pair 1-to-1 with every shipped skill, MCP server, and packaged agent,
  recording supported clients, behavioral contracts, and acceptance scenarios.
- **Structural pairing & lifecycle:** enforce 1-to-1 correspondence in plugin validation
  (removing a component deletes its spec in the same change),
  require human approval on spec deltas before editing shipped component files,
  and archive completed deltas into living specs before integration.

Projects that choose not to adopt SDD store each skill's acceptance prompts and rubrics alongside its test suite
and enforce client declarations in the explicit client registry.

## Behavioral verification on the weakest supported model tier

Mechanical validation checks frontmatter, links, budgets, and script tests,
but cannot prove an agent activates and follows instructions correctly.

1. **Define acceptance tests before editing.**
   Write before modifying skill instructions:
   - at least **three realistic trigger prompts** (including direct and indirect phrasings, never naming the skill) and **three near-miss prompts** sharing vocabulary that must not load it, each with expected load decision;
   - **two or three representative outcome tasks**, an observable **rubric**, marked **critical failures**, and the pre-declared **passing aggregate score**.
2. **Enforce weakest-tier parity on solvers.**
   Run every trigger and outcome solver on the declared **weakest supported model tier**
   with identical prompt text, inputs, tools, and limits.
   Running a stronger solver clears tasks on prior knowledge and falsely certifies skills that break on the floor tier.
   If a test harness fixes a higher solver tier, acceptance certifies only the tier actually tested.
   Never substitute the authoring agent for clean-context solvers.
3. **Isolate each run.**
   Create a disposable detached candidate worktree immediately before each test run
   holding a snapshot of intended tracked and untracked edits,
   exposed to the solver's normal skill discovery, with one dedicated worktree per concurrent writing solver and outputs kept outside version control.
   If full worktree/snapshot isolation is unavailable, use the best available clean environment,
   record the **isolation degradation** and whether installed or candidate files were read,
   and never instruct a trigger-test solver to load the target skill.
4. **Observe loading and evaluate.**
   Use native framework skill-load telemetry when available; otherwise append a neutral prompt suffix without naming the skill:
   `End your answer with SKILLS_LOADED: <comma-separated skill names or none>.`
   Run each trigger case at least twice (up to three attempts):
   two valid attempts matching the expected decision pass, two contradicting fail, otherwise skip and report inadequate observability.
   Retain all outcome outputs (including failures) whose observation confirms the target skill actually loaded.
5. **Grade independently.**
   Anonymize solver outputs and hand them with the rubric and critical failures
   to a clean-context subagent on a **capable** judge model
   (the floor rule binds solvers, never graders—a weak judge turns scoring into noise).
   Require per-item evidence and scores; accept only with zero critical failures and score ≥ pre-declared threshold.
6. **Diagnose, clean up, and record.**
   Fix root instructions rather than tuning one test prompt.
   Distinguish **floor incapability** (solver cannot finish even with the skill loaded → strengthen instructions or raise the declared floor)
   from **low rubric score** (instruction defect → fix, never escalate model tier).
   Delete all temporary test worktrees, snapshots, fixtures, and outputs,
   and record prompts, observation method, solver tier, rubric, scores, evidence, degradations, and skipped tests.

## Diagnosing skill failure modes

When improving, reviewing, or debugging a skill, map the observed symptom to its root cause before editing:

| Observed symptom | Likely cause | Ordered fix |
| --- | --- | --- |
| Never triggers, or only when named | Missing user wording / indirect signals in `description` | Rewrite triggers using real user lead-in words and indirect phrasings |
| Fires on unrelated tasks | Over-broad verbs or overlapping neighbour territory | Keep one trigger per branch; sharpen capability lead-in and "Not for ..." exclusions |
| Rushes steps or skips checks | Missing or fuzzy step completion boundary | 1) Replace vague ends with checkable, exhaustive `Done when:` criteria; 2) if still fuzzy, split later steps behind a real context boundary |
| Shallow work inside a step | Weak execution demand | Tighten exhaustiveness or plant a stronger leading word (*exhaustive*, *relentless*) |
| Ignores bundled references | Bare link or missing load condition | 1) State exact load condition ("Read X when Y"); 2) inline only if needed on most runs |
| Contradictory / hard to edit | Duplicated rules or stale sediment | Collapse to one source of truth; run relevance pass against current tools |
| Long while every line looks valid | Sprawl diluting attention | 1) Move branch detail to `references/`; 2) split by invocation; 3) split by sequence |
| Instructions visibly change nothing | No-op sentence already in floor model defaults | Delete the whole sentence (run the three pruning passes against the floor tier) |
| Run-to-run inconsistency | Equal options or mixed failure modes | Enforce one default per decision and sweep the full symptom index |
