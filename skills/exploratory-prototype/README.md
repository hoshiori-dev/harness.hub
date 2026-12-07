---
tags:
  - prototype
  - exploration
  - solo
  - short-lived
  - thin-harness
---

# Exploratory Prototype

A deliberately thin harness for proofs of concept, demos, spikes,
and research experiments that one person builds with a coding agent turn by turn.

## When this fits

Use this design when a broken change costs only minutes to revert,
there are no real users or production data,
and you expect to throw the code away or rewrite it within a quarter.

## What it keeps and what it skips

Every rule that protects long-lived code slows exploration down,
so this design strips the process back to the few guards that still matter
when the code itself is disposable:

- **Kept:** isolation from host credentials, secret scanning before anything leaves the machine,
  one command to run the central thing, a minimal smoke check,
  and local checkpoint commits so failed experiments can be thrown away cleanly.
- **Skipped:** style policing, code-coverage gates, pull-request ceremonies,
  specification workflows, and periodic harness maintenance.

## Moving on

The full agent-facing specification lives in [SKILL.md](SKILL.md).
It includes explicit graduation triggers:
as soon as a second person relies on the code, real data enters reach,
or the prototype outlives its quarter,
stop and adopt a heavier design rather than patching this one.
