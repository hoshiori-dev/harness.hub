# Skill Authoring, Catalogs, Portability, and Behavioral Testing

Read alongside [../SKILL.md](../SKILL.md) when designing shipped skills,
setting shared context budgets, choosing inline logic vs. bundled scripts vs. MCP servers,
evaluating skills in clean-context subagents, or diagnosing misbehaving skills.
For Spec-Driven Development specification structure, read [spec-design.md](spec-design.md);
for plugin threat modeling and code review, read [threat-model-and-review.md](threat-model-and-review.md).

## Authoring skills to the capability floor

A skill earns its context load in two ways, separately or together:
**context provision** (supplying domain conventions, non-obvious procedures, or exact APIs the agent lacks)
and **output restriction** (bounding variance so runs follow a reliable process and produce consistent quality).
If the declared floor model already handles a task reliably bare, do not ship a skill for it.

- **Balance capability floor against over-specification.**
  A distributed plugin runs across varied model capabilities and harnesses.
  Judge what the agent lacks, what counts as standard, and what fails without guidance
  against the project's declared **weakest supported model tier**,
  never solely against frontier models during authoring.
  At the same time, setting the floor artificially low creates a real trade-off:
  heavy step-by-step micro-choreography inflates context and can make stronger reasoning models rigid.
- **Teach the approach, not one worked instance.**
  Instructions must survive variations across users' tasks and repositories.
  Calibrate specificity to fragility: fragile or ordered operations need prescriptive steps;
  where multiple approaches are valid, state the constraints and *why* rather than dictating every move,
  so capable agents apply rules accurately in unenumerated edge cases.
- **Never list unranked equal options.**
  Presenting equal choices causes agents to pick inconsistently across runs.
  For procedural workflows with a clear best practice, give **one default** (and mention alternatives in at most one sentence).
  For design, diagnostic, or multi-stack decisions where the right choice depends on repository context,
  state **explicit selection criteria** ("choose A when condition X; choose B when condition Y; ask when Z is unknown").
- **Use leading words deliberately.**
  A leading word is a compact concept already established in model pretraining
  (such as *exhaustive*, *tight*, or *red*) that anchors execution or invocation across the skill.
  Repeat the chosen word as a token where it matters instead of restating its definition in extra sentences;
  prefer widely attested words across model families (niche or self-coined terms fail on weaker tiers),
  and replace weak no-op words ("be thorough") with stronger ones ("exhaustive").
- **Directive, agent-first prose.**
  Omit conversational filler and commentary about the document itself.
  Phrase routine output conventions positively ("write one-line field notes") rather than issuing vague prohibitions ("don't write long notes").
  When countering a **strong model default or safety boundary**,
  **pair an explicit prohibition with the exact positive alternative**:
  - For `mcp.json`: never put `${PLUGIN_ROOT}` in `command`; keep `command` bare on `PATH` or `./`-relative and pass `${PLUGIN_ROOT}` in `args`, `env`, or `cwd`.
  - For `SKILL.md` script calls: Agent Plugins v1.0.0 (`§7.1`, `§9.1–§9.2`) guarantees `${PLUGIN_ROOT}` expansion only in `mcp.json` stdio subprocess configurations, whereas Agent Skills requires self-contained skills. Never invoke bundled scripts via `${PLUGIN_ROOT}/skills/...` or cross-skill `../<other>/scripts/` paths in `SKILL.md`; instead invoke only that skill's own `scripts/<file>` via skill-root relative paths, pass absolute project or workspace paths for user CLI file/directory arguments, and delegate cross-skill responsibilities at the skill level.
  - For scripts: never call interactive `input()`; accept non-interactive CLI flags or positional arguments.
- **Client-independent instructions and sibling routing.**
  Describe host capabilities by property ("a tool that asks the user", "a clean-context read-only subagent")
  rather than binding steps to client-specific tool names, config keys, or versions that drift silently.
  Known project files that users' repositories hold (`CLAUDE.md`, client skill folders) may still be named to inspect them,
  and client-specific permission setups belong strictly in per-client files.
  Because shipped skills cannot link outside `skills/<name>/`,
  refer to cooperating sibling skills by their role or ownership phrase (not by hard-coded install commands or relative links outside the skill),
  naming a user-invoked command only when a person must type it.
  When multiple shipped skills share an identical policy paragraph,
  store one canonical copy in `.agents/knowledge/shared-blocks.md` wrapped in `<!-- shared:<id> -->` markers
  and enforce byte-for-byte parity in validation.
- **Treat live tool interfaces as truth; cache expensive user-environment traps.**
  Do not copy full bundled script flags into `SKILL.md` where `--help` or schemas already answer them accurately without rotting;
  instead, document **expensive or error-prone traps** in users' external environments that probing on the fly would miss or slow down.

### Instruction patterns and assets

Apply patterns only where they reduce observed failure modes, never by obligation:

- **Gotchas:** non-obvious domain facts an agent gets wrong by reasonable assumption
  (such as misleading field names or soft deletes).
  Add one only when real runs expose a reusable failure mode; generic advice ("validate inputs") adds no signal.
- **Checklists:** for multi-step workflows with dependencies or verification gates.
- **Validation loops:** do → validate → fix → repeat;
  design validators whose error messages state both what failed and how to fix it
  so the agent can self-correct without extra turns.
- **Plan-validate-execute:** for batch or destructive edits—produce a structured plan,
  validate it against a source of truth, then execute without skipping validation.
- **Templates and deposited assets (`assets/`):** only for intentionally fixed or stable-pattern material the agent copies or lightly edits.
  Content needing task-specific judgement stays as instructions in `SKILL.md` or `references/`.
  Hold deposited assets to a **stand-alone contract**:
  anything copied into a user's repository must never name this plugin, reference paths inside the plugin's own skill directories,
  or leak unresolved template markers (`{{PLACEHOLDER}}`).
  Mark every caller- or user-substituted slot with visible placeholders, expected value formats, and inline fill comments (such as `# CONFIGURE:`),
  keeping surrounding how-to-use prose in `SKILL.md` or `references/` so the asset stays copy-ready.

### Descriptions, catalog routing, and shared plugin budgets

Because a skill's `description` is the only text loaded before activation,
treat every character as permanent context cost across the entire plugin:

- **Structure & terminology parity:** open in third person,
  front-load concrete domain nouns, leading words, and action verbs (never open with filler such as "This skill helps..."),
  compress what the skill does into a short lead-in clause,
  keep domain terminology consistent between `description` and `SKILL.md`,
  and restate no body feature lists inside `description`.
- **Scan trigger signals upfront, compress on paper.**
  While drafting, sweep candidate signal types—direct naming, indirect user phrasings without domain jargon,
  intent verbs (`create`, `review`, `fix`), user scenario, observed agent errors to correct,
  file or artifact shapes in context, lifecycle events, domain questions, and adjacent exclusions (`Not for ...`)—so you do not miss real user phrasing.
  On paper, emit only truly distinct branches with **one compact phrase per branch**,
  always anchored to concrete objects, artifact shapes, or symptoms
  (never bare generic triggers such as `"Use when reviewing or debugging"` that collide with neighbours).
- **Plugin-wide budget & sibling partitioning.**
  Clients inject all enabled skills' names and descriptions under a shared session cap
  (for example 8,000 characters or 2% of context in Codex) while users may install multiple plugins simultaneously.
  Enforce **per-kind character caps** (tighter for narrow helpers or layer builders, medium for user-invoked workflows/tools, wider for general skills)
  under **one combined plugin ceiling** with headroom below client caps.
  Partition neighbouring sibling skills explicitly (`Skill A` handles X, `Not for Y`; `Skill B` handles Y)
  so siblings never steal triggers from each other.
- **Invocation mode & cross-client portability.**
  Default to model-invoked so agents discover the skill automatically.
  Mark a skill user-only only when it must never run unprompted
  (because humans carry the cognitive load of invoking it by name).
  Because `disable-model-invocation: true` is a host-specific extension rather than part of the core Agent Skills spec,
  pair it with client opt-outs (such as sibling `agents/openai.yaml` policy) where supported,
  or keep strictly user-only workflows out of shared skill directories.
  When a workflow relies on one skill triggering another through its description,
  document that requirement explicitly—not every host keeps all skill descriptions in active context.

### Information hierarchy, loading splits, granularity, and pruning

Rank content by how immediately the running agent needs it:

1. **Steps (`SKILL.md`):** ordered actions.
   Add checkable, exhaustive `Done when: <criterion>` boundaries
   (for example "every modified endpoint checked with file and line", never "review complete")
   where premature completion or shallow coverage is likely; omit criteria on simple steps.
2. **In-file reference (`SKILL.md`):** rules and facts consulted on demand;
   co-locate each concept's definition, rules, and caveats under one heading.
3. **Disclosed references (`references/`):** optional detail behind explicit conditional pointers
   ("Read `references/errors.md` when the request fails", never "see `references/`").
   Assets in `assets/` are copied rather than read and take no read condition.

- **Split by loading frequency, not topic taxonomy.**
  An agent pays a tool-call round trip to read each external reference plus permanent pointer tokens in `SKILL.md`.
  Keep material needed on most runs inline; disclose only large or mutually exclusive branches that most runs skip,
  and merge tiny files that always load together so a split never adds navigation cost without shrinking average context.
- **Distinguish premature completion from thin legwork.**
  - *Premature completion* (quitting a multi-step sequence early):
    first add checkable `Done when:` criteria and deterministic validation gates;
    only when a boundary is irreducibly fuzzy and runs genuinely rush because later steps sit visible in context,
    split across a real context boundary—**subagent dispatch** (adds zero persistent `description` load, with a fallback documented for single-agent hosts)
    or **separate skills** only for distinct external user intents (avoid hidden auto-chained helper skills relying on mid-turn description lookup).
  - *Thin legwork* (completing a step superficially, such as sampling one file instead of sweeping all modified files):
    raise the demand inside the step or flat rule list using exhaustive scope criteria ("every rule applied to every changed file")
    or stronger leading words (*exhaustive*, *relentless*).
- **Layout boundaries for shipped skills (`skills/<name>/`):**
  `name` matches the directory name (lowercase `a-z`, `0-9`, single hyphens, max 64 chars);
  keep `SKILL.md` under ~500 lines (~5,000 tokens);
  create `scripts/`, `references/`, `assets/` only when populated;
  link every bundled file at first mention using relative paths inside `skills/<name>/`;
  keep shipped skills free of nested `README.md` files
  (`SKILL.md` is a shipped skill's sole entry point—distinct from hub entries that pair `README.md` with `SKILL.md`).
- **Three pruning passes** before shipping (covering both `description` and body):
  1. **Deduplicate:** keep one authoritative home per meaning across `SKILL.md`, `references/`, and script `--help`; replace copies with pointers.
  2. **Relevance:** cut obsolete notes, exposition, and branch leakage.
  3. **No-op hunt:** delete whole sentences (never soften them) that the declared floor model already obeys by default,
     while **preserving explicit low-frequency safety and edge-case guardrails** even if small happy-path runs do not trigger them.
     Settle disagreements over floor defaults by running the skill on that tier rather than by debate.

## Inline logic vs. skill scripts vs. MCP servers

Choose the execution surface that matches statefulness, fragility, and session cost:

- **Inline generation:** one-off glue or task-specific transforms that vary per prompt.
- **Bundled skill script (`skills/<name>/scripts/`):** deterministic logic that would be regenerated identically every run
  (validators, parsers, formatters) *or* **fragile, high-risk local mechanical operations**
  where weak-model command improvisation causes errors.
  Skill scripts load only when their skill activates, adding zero session context or idle process overhead.
- **Plugin MCP server (`mcp.json` / `mcp/<name>/`):** strongly typed tools shared across tasks,
  or external integrations requiring persistent connections, session state, or host-managed auth/OAuth.
  Because MCP tool schemas remain in session context, avoid turning stateless single-skill helpers into MCP servers.

### Script portability and non-interactive CLI conventions

Code bundled inside `skills/` or `mcp/` runs on users' machines, not inside the plugin's dev container:

- **Self-contained runtime declarations & deferred optional imports:**
  bundle dependencies inline (for example Python scripts with `#!/usr/bin/env -S uv run --script` and PEP 723 `# /// script` headers pinning versions)
  or document the single runtime prerequisite on the user's `PATH` in the plugin README.
  Declare required runtimes in the skill's `compatibility` frontmatter (max 500 chars);
  omit `compatibility` on `SKILL.md`-only skills.
  Defer optional third-party imports (such as `PyYAML`) until parsing actually requires them
  so `--help`, unknown options (exit `2`), and missing paths (exit `1`) succeed without the dependency;
  when an optional runtime dependency is absent at parse time, exit `2` with an actionable message naming how to run or install it (never a raw traceback).
- **Non-interactive CLI contract:**
  accept inputs via flags or non-interactive arguments (never interactive `stdin` prompts that hang unattended agents);
  provide `--help` with a usage example;
  separate structured data on `stdout` (such as JSON) from diagnostics on `stderr`;
  return distinct non-zero exit codes for operational failures vs. invalid arguments (for example `0` ok, `1` error, `2` bad usage);
  keep invocations idempotent across retries;
  report what failed and how to fix it;
  and default huge outputs to a bounded summary with `--full` or `--output FILE`
  (for example capping default `stdout` near ~10,000 characters so host truncation cannot hide errors).
- **Zero repository leakage, strict path separation & isolated CLI tests:**
  - In `SKILL.md`, invoke bundled scripts strictly via skill-root relative paths (`scripts/<file>`), pass absolute project/workspace paths for CLI file or directory arguments so commands succeed when run from the skill root, and use skill-level delegation across skills—never `${PLUGIN_ROOT}` or cross-skill `../<other>/scripts/` paths in `SKILL.md` (enforced by a static regression test checking every `skills/*/SKILL.md`).
  - Reserve `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` placeholder expansion for `mcp.json` (`args`, `env`, and `cwd`—never `command` or `url`); inside shipped scripts, read `PLUGIN_DATA` or `PLUGIN_ROOT` only as optional OS environment variables (never relying on `${...}` text substitution inside `SKILL.md`).
  - Never reference internal `.agents/` paths, `openspec/`, or private maintainer hosts inside shipped skills or scripts.
  Verify every added or changed script in an isolated environment:
  check `--help` plus its usage example (including without optional dependencies when applicable),
  a representative success, an identical repeated run proving idempotence,
  and invalid arguments returning exit `2` with an actionable diagnostic.

## Portable MCP servers and client-specific agents

- **MCP servers (`mcp.json` + `mcp/<name>/`):**
  declare servers in portable `mcp.json` using supported transports (`stdio`, `streamable-http`, or `sse`),
  allowing `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` **only** in `args`, `env`, and `cwd`
  (never in `command` or `url`, where Agent Plugins requires a bare `PATH` executable, `./`-relative path, or literal URL).
  Include an automated smoke test for every bundled local `stdio` server:
  launch in a credential-free environment using `mcp.json`'s exact `command`, `args`, `env`, and `cwd`
  (expanding `${PLUGIN_ROOT}` to the repository root and `${PLUGIN_DATA}` to a disposable temporary directory),
  verify `tools/list` schemas, and automatically invoke only declared read-only or fixture/dry-run-safe tools
  (never call side-effecting tools blindly or use live credentials; validate remote `streamable-http` or `sse` entries offline by URL/header/placeholder structure, or against a dedicated local test endpoint, and mark any unexercised mutating or credential-gated tools/endpoints as unverified).
- **Client-specific agents (`com.<vendor>.<client>/agents/`):**
  ship packaged agents only for clients declared agent-capable in the client registry;
  keep `name` and `description` identical across client copies while confining client-specific model/tool names to each client's file;
  restrict packaged agents to **read-only tools by default** unless justified in the component spec;
  mark any caller-substituted parameters with explicit placeholders and expected value types;
  and document graceful workflow fallback (clean-context subagent or recorded self-read) for clients without packaged plugin agents.

## Spec-Driven Development pairing

When adopting SDD for shipped components, follow the two-tier specification architecture,
artifact separation, two-gate approval, and drift rules in [spec-design.md](spec-design.md).
Projects that skip SDD keep behavioural acceptance cases beside each skill's test suite
and track supported clients in the explicit client registry.

## Risk-tiered behavioral verification

Mechanical checks verify frontmatter, links, budgets, and scripts,
but cannot prove an agent triggers and executes instructions reliably.

1. **Match evaluation depth to change risk:**
   - **Full suite:** new skills, `description` or trigger boundary changes, workflow/gate restructures, or lowering the supported model tier.
   - **Targeted regression:** localized instruction fixes or `references/` updates (re-run affected scenarios).
   - **Mechanical only:** typos, formatting, or non-behavioural metadata (record the skip reason).
2. **Pre-declare scenarios, baselines, and rubric before editing:**
   For a full-suite evaluation, define as a baseline target (or read directly from `skill/<name>/spec.md` when SDD is adopted):
   - realistic direct and indirect **trigger prompts** (never naming the skill) and **near-miss prompts**
     prioritizing triggers of neighbouring sibling skills in the same plugin;
   - **representative outcome tasks**, an observable **rubric**, marked **critical failures**,
     and the pre-declared **passing threshold** (commonly 3+ triggers, 3+ near-misses across repeated attempts, and 2–3 outcome tasks).
   - **Baseline comparison:** for new skills covering tasks an agent can attempt bare, run a **bare-model baseline** on the floor tier
     to prove the skill improves outcomes over no skill (skip for pure private-API or bundled-script skills);
     for major rewrites, compare against the prior skill version.
3. **Enforce floor-tier parity on solvers and spot-check strong-tier rigidity:**
   Run trigger and outcome solvers in clean-context subagents on the declared **weakest supported model tier**
   with equal prompts, inputs, tools, and limits—never substitute the authoring agent,
   and if a harness fixes a higher tier, record that acceptance certifies only the tested tier.
   When adding heavy prescriptive steps for a lower floor, also spot-check representative outcome tasks on a **stronger reasoning model**
   to verify instructions do not cause rigidity or wasted steps.
4. **Isolate each run:**
   Create a disposable detached candidate worktree immediately before each test run
   holding a temporary snapshot of intended tracked and untracked changes exposed to normal skill discovery.
   Give every concurrent writing solver its own dedicated worktree and keep outputs outside version control;
   never let a test mutate the authoring worktree.
   Where worktree isolation is unavailable, use the best clean environment and record the **isolation degradation**
   and whether candidate or installed files were read. Never instruct a trigger solver to use the target skill.
5. **Observe skill loading and enforce attempt rules:**
   Observe loading by confidence hierarchy:
   1) **Preferred:** native host telemetry or subagent **tool-call / file-read traces** showing the target `SKILL.md` loaded (zero prompt contamination);
   2) **Secondary:** run turn 1 with the unmodified user prompt, then query loaded skills in a follow-up turn;
   3) **Low-confidence fallback:** only when neither traces nor follow-ups are available, append a neutral suffix
      (`End your answer with SKILLS_LOADED: <comma-separated skill names or none>.`)
      and record observer bias and self-report hallucination risk in the evaluation log.
   Apply strict attempt rules:
   - **Trigger cases (2-of-3 protocol):** run each prompt at least twice, up to three attempts total;
     a case passes when two valid attempts match the expected load decision, fails when two contradict it,
     and is skipped as inadequate observability otherwise. Missing or malformed observations invalidate the attempt.
   - **Outcome tasks:** retain every output (including failures); an output is valid only when the observation mechanism proves the target skill actually loaded (up to three attempts per task).
6. **Grade independently, diagnose, and clean up:**
   Anonymize solver outputs (candidate vs. baseline) and hand them with the rubric to a clean-context subagent on a **capable** judge model
   (the floor rule binds solvers, never graders—a weak judge turns scoring into noise).
   Require per-item evidence and zero critical failures. Fix root instructions rather than tuning single prompts:
   distinguish **floor incapability** (solver fails even with the skill loaded → strengthen instructions or raise the declared floor)
   from **low rubric score** (instruction defect → fix instructions without escalating model tier).
   Delete temporary worktrees, snapshots, and outputs, verify the authoring worktree retains only intended edits,
   and record prompts, observation method, solver tiers, baselines, rubric scores, degradations, and skip reasons.

## Diagnosing skill failure modes

Map each observed symptom to its root cause before editing:

| Observed symptom | Likely cause | Ordered fix |
| --- | --- | --- |
| Never triggers, or only when named | Missing indirect user wording or symptom cues in `description` | Rescan trigger signals, keep one compact phrase per branch, and echo consistent domain/leading words |
| Fires on unrelated tasks or sibling skills | Unanchored generic verbs or overlapping sibling territory | Anchor every trigger to a concrete artifact/symptom and add paired `Not for ...` boundaries |
| Rushes steps or skips checks | Missing or fuzzy step completion boundary | 1) Set checkable, exhaustive `Done when:` criteria and validation gates; 2) if still fuzzy, split across a subagent or distinct external user-intent skill |
| Thin legwork inside a step | Ambiguous coverage scope or weak demand | Require exhaustive coverage with verifiable evidence (for example every changed file with line numbers) or use a stronger leading word |
| Ignores bundled references | Bare link or vague load trigger | 1) State exact load condition ("Read X when Y"); 2) inline material needed on most runs; merge tiny files that always load together |
| Contradictory or stale | Duplicated meanings or cached volatile facts | Keep one authoritative home across `SKILL.md`, `references/`, `shared-blocks`, and `--help`; delete stale prose |
| Long while every line looks valid | Topic-split fragments or over-stuffed body | Inline common rules, push rare bulky branches into `references/`, and remove default-known filler (keeping rare-branch guardrails) |
| Instructions visibly change nothing (no-op) | Rules restating defaults already held by the floor tier | Delete whole sentences failing the floor-model test rather than softening them |
| Run-to-run inconsistency | Unranked equal options or mixed failures | Give one procedural default or explicit conditional criteria, and sweep the full symptom table |
