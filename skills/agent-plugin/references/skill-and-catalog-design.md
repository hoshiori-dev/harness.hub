# Catalog Governance, Portability, and Behavioral Testing

Read alongside [../SKILL.md](../SKILL.md) when designing shipped component catalogs,
portable scripts/MCP servers, shared skill budgets, and behavioral verification.

## Catalogs and 1-to-1 specification pairing

An Agent Plugin organizes shipped capabilities into explicit catalogs
(for example `skill`, `mcp`, `agent`, and `hooks` when adopting Agent Plugins v1.1.0):

- **Catalog rules (`openspec/specs/<catalog>/spec.md`).**
  Define invariants shared by every entry in that catalog:
  frontmatter limits, portability rules, naming constraints, and client support rules.
- **Entry specs (`openspec/specs/<catalog>/<name>/spec.md`).**
  Define the intended behaviour, supported clients, and verifiable scenarios
  for one shipped component.
- **Machine-enforced pairing.**
  The plugin check (`just validate`) verifies that every directory under `skills/`,
  every server in `mcp.json`, and every client agent has exactly one matching spec,
  and every component spec corresponds to a live shipped entry.
  Removing a component deletes both implementation and spec in the same spec change.

## Designing the skills catalog

Skills are natural-language instructions executed across varying model tiers;
poorly scoped skills misfire or exhaust client context budgets.

- **Frontmatter discipline.**
  `name` matches the directory name (lowercase letters, digits, single hyphens, max 64 chars).
  `description` opens with what the skill does in third person,
  allocates most of its text to clear trigger conditions ("Use when ..."),
  explicitly excludes look-alike neighbours ("Not for ..."),
  and never repeats body instructions.
- **Shared description budget.**
  Clients inject every enabled skill's name and description into session context
  under a shared cap (for example Codex caps total skill descriptions at 8,000 characters
  or 2% of context). Enforce both per-role limits (such as 240–700 characters per skill)
  and a combined ceiling across all shipped skills in `just validate` / `just skills-check`.
- **User-only (manual) skills.**
  For skills meant to run only when explicitly invoked by a person,
  mark both `disable-model-invocation: true` in frontmatter
  and client-specific implicit-invocation opt-outs (such as `agents/openai.yaml`) where required.
- **Progressive disclosure and pruning.**
  Keep `SKILL.md` under roughly 500 lines; move branch-specific detail into `references/`
  using conditional pointers ("Read `references/x.md` when ...") rather than bare links.
  Before shipping, run three pruning passes against the project's chosen weakest supported model tier:
  1) deduplicate repeated rules into one source of truth;
  2) remove obsolete constraints;
  3) delete any sentence whose removal would not change behaviour on that model tier.

## Portability of shipped scripts and assets

Code bundled inside `skills/` or `mcp/` executes on users' machines,
not inside the plugin's dev container.

- **Self-contained dependency declarations.**
  Bundle script dependencies inline (for example Python scripts with shebang
  `#!/usr/bin/env -S uv run --script` and PEP 723 `# /// script` headers)
  or document the single bare command required on the user's `PATH` in `README.md`.
- **Non-interactive CLI contract.**
  Every shipped script supports `--help` with a usage example,
  writes structured data to `stdout` (supporting JSON output where helpful)
  and diagnostics to `stderr`, never prompts interactively,
  stays idempotent, summarizes huge outputs by default with a flag for full output,
  uses exit codes `0` (ok), `1` (findings/error), `2` (invalid arguments),
  and never swallows exceptions silently (`ruff` or linter rules enforced).
- **Zero repository leakage.**
  Every shipped script has a sibling unit test (`*_test.py` or `*_test.ts`),
  uses only `${PLUGIN_ROOT}` or relative paths inside its own component directory,
  and never references internal `.agents/` paths, maintainer names, or private hosts.
  Templates or skeletons dropped into user projects never mention the plugin by name
  and mark configurable placeholders clearly.

## MCP servers and client-specific agents

- **MCP servers (`mcp.json` + `mcp/<name>/`).**
  Declare all servers in portable `mcp.json` using supported transports
  (`stdio`, `streamable-http`, or `sse`), allowing `${PLUGIN_ROOT}` and `${PLUGIN_DATA}`
  only in `args`, `env`, and `cwd`
  (never in `command` or `url`, because the Agent Plugins spec restricts placeholder expansion
  to those three fields and expects `command` to be a bare executable on `PATH` or a `./`-relative path).
  Bundled servers include an automated smoke test that launches the server
  using the exact `command` and `args` from `mcp.json`
  (substituting `${PLUGIN_ROOT}` with the repository path),
  verifies `tools/list`, and invokes each exposed tool.
- **Client-specific agents (`com.<vendor>.<client>/agents/`).**
  Ship agent definitions only to clients declared as agent-capable in the client registry.
  Keep `name` and `description` identical across every client copy,
  confine client-specific model names or tool names to each client's own file
  while keeping behavioral instructions aligned,
  and restrict agents to **read-only tools by default**
  unless the component specification explicitly justifies write access.

## Behavioral verification for skills

Mechanical checks verify frontmatter, budgets, links, and script tests,
but cannot prove whether an agent triggers and executes a skill reliably.
For every shipped skill:

1. **Specify scenarios in the component spec.**
   Include at least three realistic trigger prompts (never naming the skill explicitly),
   at least three near-miss prompts that belong to a neighbouring skill or general work and must not trigger it,
   and at least two end-to-end outcome tasks whose outputs can be judged without reading the skill.
2. **Test in clean-context subagents on the chosen weakest supported model tier.**
   Run the scenarios in isolated subagents with no prior conversation context
   so implicit assumptions cannot mask missing instructions.
3. **Record results with the change.**
   List which model tier ran which scenarios and what passed or required revision
   (in the pull/merge request or change review record);
   never let mechanical CI greenness stand in for behavioral verification.
4. **Diagnose from observed symptoms:**

| Symptom | First place to inspect |
|---|---|
| Never triggers, or fires on wrong tasks | Frontmatter `description` triggers and "Not for ..." exclusions |
| Stops a step early or produces shallow output | Missing or ambiguous `Done when:` exit criteria |
| Ignores bundled references | Conditional load trigger missing on the reference link |
| Contradictory or hard to revise | Duplicated rules across `SKILL.md` and `references/` |
| Bloated yet every line looks reasonable | Missing pruning pass against weaker-model behaviour |
