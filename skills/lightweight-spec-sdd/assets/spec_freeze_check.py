#!/usr/bin/env python3
"""Validate and enforce freeze readiness for lightweight SPEC.md / PLAN.md changes.

Exit codes:
  status: 0 if no errors/unsafe entries, 1 if lint errors or root specs exist, 2 on usage/git/security errors.
  lint:   0 if all inspected changes pass, 1 on lint errors, 2 on usage/git/security errors.
  check:  0 on pass ("frozen" or allowed split pure-spec), 1 on "awaiting-freeze"/"draft-withheld",
          2 on lint/placeholder/clarification failure or git/usage/security errors.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import stat
import subprocess
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path

PLACEHOLDER_RE = re.compile(r"\{\{[A-Z0-9_]+\}\}")
CLARIFICATION_RE = re.compile(r"\[NEEDS CLARIFICATION\b[^\]]*\]", re.IGNORECASE)
FENCE_RE = re.compile(r"^[ \t]*(`{3,}|~{3,})(.*)$")
H1_RE = re.compile(r"^#[ \t]+(.+?)\s*$")
H2_RE = re.compile(r"^##[ \t]+(.+?)\s*$")
H3_RE = re.compile(r"^###[ \t]+(.+?)\s*$")
SCENARIO_RE = re.compile(
    r"^[ \t]*(?:[-*+]|\d+[.)])[ \t]+(?:\*\*|__)?Scenario\s*:",
    re.IGNORECASE,
)
DONE_TASK_RE = re.compile(
    r"^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[[xX]\](?![(\[:])(?:[ \t]+.*|[ \t]*)$"
)
OPEN_TASK_RE = re.compile(
    r"^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[ \](?![(\[:])(?:[ \t]+.*|[ \t]*)$"
)
HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
BAD_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")
ENV_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
SPEC_SLUG_LINE_RE = re.compile(
    r"^[ \t]*(?:[-*+][ \t]+)?Spec-Slug[ \t]*:[ \t]*(.*?)[ \t]*$",
    re.IGNORECASE,
)
UNSAFE_GIT_MODES = {"120000", "160000"}

REQUIRED_SPEC_SECTIONS = (
    ("goals", ("goals",)),
    ("non-goals", ("non-goals", "non goals")),
    ("done when", ("done when",)),
    ("deliverable", ("deliverable",)),
    (
        "pre-authorised irreversible actions",
        (
            "pre-authorised irreversible actions",
            "pre-authorized irreversible actions",
        ),
    ),
)

ROOT_DOC_NAMES = ("SPEC.md", "PLAN.md")


class UsageOrSecurityError(Exception):
    """Raised when arguments, git state, or symlinks/gitlinks fail safety checks."""


@dataclass
class TaskSummary:
    done: int = 0
    open: int = 0

    @property
    def total(self) -> int:
        return self.done + self.open


@dataclass
class ChangeLint:
    slug: str
    has_spec: bool
    has_plan: bool
    tasks: TaskSummary = field(default_factory=TaskSummary)
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def normalize_heading(text: str) -> str:
    cleaned = HTML_COMMENT_RE.sub("", text).strip()
    cleaned = re.sub(r"[*_`]", "", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip().lower()


def strip_fences_and_comments(text: str) -> list[tuple[int, str]]:
    """Strip fenced code blocks and multi-line HTML comments while preserving 1-based line numbers."""
    raw_lines = text.splitlines()
    non_fenced_lines: list[str] = []
    fence_active = False
    fence_char = ""
    fence_len = 0

    for line in raw_lines:
        match = FENCE_RE.match(line)
        if match:
            marker = match.group(1)
            trailing = match.group(2)
            if not fence_active:
                # CommonMark backtick info strings cannot contain backticks.
                if marker[0] == "`" and "`" in trailing:
                    non_fenced_lines.append(line)
                    continue
                fence_active = True
                fence_char = marker[0]
                fence_len = len(marker)
                non_fenced_lines.append("")
                continue
            if marker[0] == fence_char and len(marker) >= fence_len and not trailing.strip():
                fence_active = False
                fence_char = ""
                fence_len = 0
                non_fenced_lines.append("")
                continue
        non_fenced_lines.append("" if fence_active else line)

    joined = "\n".join(non_fenced_lines)
    decommented = HTML_COMMENT_RE.sub(
        lambda m: "\n" * m.group(0).count("\n"),
        joined,
    )
    return [(idx, line) for idx, line in enumerate(decommented.split("\n"), start=1)]


def meaningful_body(lines: list[str]) -> str:
    return "\n".join(line.strip() for line in lines if line.strip())


def parse_markdown_sections(
    text: str,
) -> tuple[str | None, list[str], dict[str, list[str]], list[str]]:
    """Parse first H1, preamble lines before first H2, H2 sections, and duplicate H2 keys."""
    cleaned_lines = strip_fences_and_comments(text)
    h1_title: str | None = None
    preamble: list[str] = []
    sections: dict[str, list[str]] = {}
    duplicates: list[str] = []
    current_h2: str | None = None

    for _line_no, raw in cleaned_lines:
        if h1_title is None:
            m_h1 = H1_RE.match(raw)
            if m_h1:
                h1_title = m_h1.group(1).strip()
                continue
        m_h2 = H2_RE.match(raw)
        if m_h2:
            key = normalize_heading(m_h2.group(1))
            current_h2 = key
            if key in sections:
                if key not in duplicates:
                    duplicates.append(key)
            else:
                sections[key] = []
            continue
        if current_h2 is None:
            if h1_title is not None:
                preamble.append(raw)
        else:
            sections[current_h2].append(raw)
    return h1_title, preamble, sections, duplicates


def find_markers(text: str) -> tuple[list[str], list[str]]:
    """Return (placeholders, clarification_markers) outside fenced blocks and HTML comments."""
    placeholders: list[str] = []
    clarifications: list[str] = []
    for line_no, raw in strip_fences_and_comments(text):
        for m in PLACEHOLDER_RE.finditer(raw):
            placeholders.append(f"line {line_no}: {m.group(0)}")
        for m in CLARIFICATION_RE.finditer(raw):
            clarifications.append(f"line {line_no}: {m.group(0)}")
    return placeholders, clarifications


def lint_spec_text(slug: str, spec_text: str, has_plan: bool) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    h1_title, preamble, sections, duplicates = parse_markdown_sections(spec_text)

    if not h1_title:
        errors.append(f"{slug}/SPEC.md: missing top-level `# <title>` heading")

    if not meaningful_body(preamble):
        errors.append(
            f"{slug}/SPEC.md: missing problem statement between `# <title>` and `## Goals`"
        )

    for dup in duplicates:
        errors.append(f"{slug}/SPEC.md: duplicate section `## {dup}`")

    for canonical, aliases in REQUIRED_SPEC_SECTIONS:
        matched_key = next((alias for alias in aliases if alias in sections), None)
        if matched_key is None:
            errors.append(f"{slug}/SPEC.md: missing required section `## {canonical}`")
            continue
        if not meaningful_body(sections[matched_key]):
            errors.append(f"{slug}/SPEC.md: section `## {canonical}` is empty")

    if "goals" in sections:
        goal_lines = sections["goals"]
        if not any(SCENARIO_RE.match(line) for line in goal_lines):
            errors.append(
                f"{slug}/SPEC.md: `## Goals` requires at least one observable `- **Scenario: ...**` bullet"
            )
        if not any(H3_RE.match(line) for line in goal_lines):
            warnings.append(
                f"{slug}/SPEC.md: consider grouping scenarios under `### <Goal>` subheadings"
            )

    if has_plan and "approach" in sections:
        errors.append(
            f"{slug}/SPEC.md: omit `## Approach` when companion `{slug}/PLAN.md` exists"
        )

    placeholders, clarifications = find_markers(spec_text)
    if placeholders:
        errors.append(
            f"{slug}/SPEC.md: unreplaced template placeholder(s): {', '.join(placeholders)}"
        )
    if clarifications:
        errors.append(
            f"{slug}/SPEC.md: unresolved clarification marker(s): {', '.join(clarifications)}"
        )
    return errors, warnings


def lint_plan_text(slug: str, plan_text: str) -> tuple[TaskSummary, list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    tasks = TaskSummary()
    h1_title, _preamble, sections, duplicates = parse_markdown_sections(plan_text)

    if not h1_title:
        errors.append(f"{slug}/PLAN.md: missing top-level `# Plan: <title>` heading")

    for dup in duplicates:
        errors.append(f"{slug}/PLAN.md: duplicate section `## {dup}`")

    for req in ("approach", "tasks"):
        if req not in sections:
            errors.append(f"{slug}/PLAN.md: missing required section `## {req.title()}`")
        elif not meaningful_body(sections[req]):
            errors.append(f"{slug}/PLAN.md: section `## {req.title()}` is empty")

    if "tasks" in sections:
        for raw in sections["tasks"]:
            if DONE_TASK_RE.match(raw):
                tasks.done += 1
            elif OPEN_TASK_RE.match(raw):
                tasks.open += 1
        if tasks.total == 0:
            errors.append(
                f"{slug}/PLAN.md: `## Tasks` must include at least one `- [ ]` or `- [x]` checkbox item"
            )

    placeholders, clarifications = find_markers(plan_text)
    if placeholders:
        errors.append(
            f"{slug}/PLAN.md: unreplaced template placeholder(s): {', '.join(placeholders)}"
        )
    if clarifications:
        errors.append(
            f"{slug}/PLAN.md: unresolved clarification marker(s): {', '.join(clarifications)}"
        )
    return tasks, errors, warnings


def validate_rel_name(raw: str, flag: str, allow_slash: bool) -> str:
    value = raw.strip()
    if not value:
        raise UsageOrSecurityError(f"{flag} must not be empty")
    if BAD_CONTROL_RE.search(value) or "\\" in value:
        raise UsageOrSecurityError(f"{flag} contains invalid control or backslash characters")
    if value.startswith("/") or (not allow_slash and "/" in value):
        raise UsageOrSecurityError(f"{flag} must be a relative {'path' if allow_slash else 'slug'}")
    if allow_slash:
        value = value.rstrip("/")
        if not value:
            raise UsageOrSecurityError(f"{flag} must not be empty")
    parts = value.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise UsageOrSecurityError(f"{flag} must not contain empty, `.`, or `..` segments")
    return "/".join(parts)


def ancestor_prefixes(rel_path: str) -> list[str]:
    parts = rel_path.split("/")
    return ["/".join(parts[: idx + 1]) for idx in range(len(parts))]


def run_git(repo_root: Path, args: list[str], allow_fail: bool = False) -> bytes:
    try:
        proc = subprocess.run(
            ["git", "-c", "core.quotepath=false", *args],
            cwd=repo_root,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
    except OSError as exc:
        raise UsageOrSecurityError(f"failed to run git: {exc}") from exc
    if proc.returncode != 0 and not allow_fail:
        stderr = proc.stderr.decode("utf-8", errors="replace").strip()
        raise UsageOrSecurityError(f"git {' '.join(args)} failed: {stderr or proc.returncode}")
    return proc.stdout


def ensure_repo_root(cwd: Path) -> Path:
    try:
        out = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
    except OSError as exc:
        raise UsageOrSecurityError(f"failed to run git: {exc}") from exc
    if out.returncode != 0:
        raise UsageOrSecurityError("not inside a git repository")
    return Path(out.stdout.decode("utf-8").strip())


def verify_git_ref(repo_root: Path, ref: str, label: str) -> str:
    if not ref or ref.startswith("-") or BAD_CONTROL_RE.search(ref):
        raise UsageOrSecurityError(f"invalid {label} ref: {ref!r}")
    out = run_git(repo_root, ["rev-parse", "--verify", f"{ref}^{{commit}}"])
    return out.decode("utf-8").strip()


def reject_unsafe_working_tree(repo_root: Path, changes_dir: str) -> None:
    """Reject symlinks along changes_dir, inside changes_dir, or at root docs, plus unsafe index entries."""
    root_real = repo_root.resolve()
    cursor = repo_root
    for segment in changes_dir.split("/"):
        cursor = cursor / segment
        if cursor.exists() or os.path.lexists(cursor):
            st = os.lstat(cursor)
            if stat.S_ISLNK(st.st_mode):
                raise UsageOrSecurityError(f"symlink rejected on path: {cursor.relative_to(repo_root)}")
            if not stat.S_ISDIR(st.st_mode):
                raise UsageOrSecurityError(
                    f"expected directory for changes path `{changes_dir}`, found non-directory"
                )

    changes_path = repo_root / changes_dir
    if changes_path.exists():
        for dirpath, dirnames, filenames in os.walk(changes_path, followlinks=False):
            current = Path(dirpath)
            if os.path.islink(current):
                raise UsageOrSecurityError(f"symlink directory rejected: {current.relative_to(repo_root)}")
            for name in [*dirnames, *filenames]:
                candidate = current / name
                if os.path.islink(candidate):
                    raise UsageOrSecurityError(f"symlink rejected: {candidate.relative_to(repo_root)}")
                if candidate.resolve().parts[: len(root_real.parts)] != root_real.parts:
                    raise UsageOrSecurityError(f"path escapes repository root: {candidate}")

    for root_name in ROOT_DOC_NAMES:
        root_doc = repo_root / root_name
        if os.path.islink(root_doc):
            raise UsageOrSecurityError(f"symlink rejected at repository root: {root_name}")

    check_paths = [*ancestor_prefixes(changes_dir), *ROOT_DOC_NAMES]
    raw_index = run_git(
        repo_root,
        ["ls-files", "-s", "-z", "--", *check_paths],
        allow_fail=True,
    )
    for entry in raw_index.split(b"\x00"):
        if not entry:
            continue
        meta, _, rel_bytes = entry.partition(b"\t")
        mode = meta.decode("utf-8", errors="replace").split(" ", 1)[0]
        if mode in UNSAFE_GIT_MODES:
            rel = rel_bytes.decode("utf-8", errors="replace")
            raise UsageOrSecurityError(f"unsafe git index mode {mode} on `{rel}`")


def reject_unsafe_git_tree(repo_root: Path, ref: str, paths: list[str]) -> list[tuple[str, str]]:
    """Inspect git ls-tree for <ref> across <paths>, failing on symlinks/gitlinks, returning (mode, path)."""
    raw = run_git(repo_root, ["ls-tree", "-r", "-z", ref, "--", *paths], allow_fail=False)
    items: list[tuple[str, str]] = []
    for entry in raw.split(b"\x00"):
        if not entry:
            continue
        meta, _, rel_bytes = entry.partition(b"\t")
        parts = meta.decode("utf-8", errors="replace").split(" ")
        mode = parts[0] if parts else ""
        rel = rel_bytes.decode("utf-8", errors="replace")
        if mode in UNSAFE_GIT_MODES:
            raise UsageOrSecurityError(f"unsafe tree entry ({mode}) in {ref}: `{rel}`")
        items.append((mode, rel))
    return items


def read_git_blob(repo_root: Path, ref: str, rel_path: str) -> str:
    raw = run_git(repo_root, ["show", f"{ref}:{rel_path}"])
    return raw.decode("utf-8", errors="replace")


def diff_paths_no_renames(repo_root: Path, base_sha: str, head_sha: str) -> list[tuple[str, str]]:
    """Compute diff paths from merge-base(base, head) to head so target-branch drift does not pollute PR diffs."""
    mb_raw = run_git(repo_root, ["merge-base", base_sha, head_sha], allow_fail=True)
    compare_base = mb_raw.decode("utf-8", errors="replace").strip() or base_sha
    raw = run_git(
        repo_root,
        ["diff", "--name-status", "--no-renames", "-z", f"{compare_base}..{head_sha}"],
    )
    tokens = [tok.decode("utf-8", errors="replace") for tok in raw.split(b"\x00") if tok]
    pairs: list[tuple[str, str]] = []
    idx = 0
    while idx < len(tokens):
        status = tokens[idx]
        if idx + 1 >= len(tokens):
            break
        path = tokens[idx + 1]
        pairs.append((status, path))
        idx += 2
    return pairs


def extract_change_slugs_from_paths(paths: list[str], changes_dir: str) -> tuple[set[str], list[str]]:
    """Return (slugs under changes_dir, non-slug file warnings inside changes_dir)."""
    prefix = f"{changes_dir}/"
    slugs: set[str] = set()
    stray_in_changes: list[str] = []
    for rel in paths:
        if not rel.startswith(prefix):
            continue
        rest = rel[len(prefix) :]
        parts = rest.split("/")
        if len(parts) < 2 or not parts[0]:
            stray_in_changes.append(rel)
            continue
        slugs.add(parts[0])
    return slugs, sorted(set(stray_in_changes))


def lint_git_changes(
    repo_root: Path,
    ref: str,
    changes_dir: str,
    target_slugs: set[str] | None,
) -> tuple[list[ChangeLint], list[str]]:
    """Lint changes under changes_dir in git <ref>; return (change_lints, global_errors)."""
    # Also scan ancestor prefixes separately (without -r for prefixes, plus full changes_dir & root docs)
    for anc in ancestor_prefixes(changes_dir)[:-1]:
        raw_anc = run_git(repo_root, ["ls-tree", "-z", ref, "--", anc], allow_fail=True)
        for entry in raw_anc.split(b"\x00"):
            if not entry:
                continue
            meta, _, rel_bytes = entry.partition(b"\t")
            mode = meta.decode("utf-8", errors="replace").split(" ", 1)[0]
            if mode in UNSAFE_GIT_MODES:
                raise UsageOrSecurityError(
                    f"unsafe tree entry ({mode}) in {ref}: `{rel_bytes.decode('utf-8', errors='replace')}`"
                )

    tree_entries = reject_unsafe_git_tree(repo_root, ref, [changes_dir, *ROOT_DOC_NAMES])
    paths = [rel for _mode, rel in tree_entries]
    global_errors: list[str] = []

    for root_name in ROOT_DOC_NAMES:
        if root_name in paths:
            global_errors.append(
                f"stray repository-root `{root_name}` must live under `{changes_dir}/<slug>/`"
            )

    all_slugs, stray = extract_change_slugs_from_paths(paths, changes_dir)
    for item in stray:
        global_errors.append(
            f"file `{item}` sits directly in `{changes_dir}/`; move it inside `{changes_dir}/<slug>/`"
        )

    selected_slugs = sorted(all_slugs if target_slugs is None else (all_slugs & target_slugs))
    path_set = set(paths)
    results: list[ChangeLint] = []

    for slug in selected_slugs:
        slug_prefix = f"{changes_dir}/{slug}/"
        spec_rel = f"{slug_prefix}SPEC.md"
        plan_rel = f"{slug_prefix}PLAN.md"
        has_spec = spec_rel in path_set
        has_plan = plan_rel in path_set

        if not has_spec and not has_plan:
            leftover = sorted(p[len(slug_prefix) :] for p in paths if p.startswith(slug_prefix))
            if leftover:
                global_errors.append(
                    f"`{changes_dir}/{slug}/` contains non-spec files ({', '.join(leftover)}) with no `SPEC.md`"
                )
            continue

        record = ChangeLint(slug=slug, has_spec=has_spec, has_plan=has_plan)
        if has_spec:
            spec_text = read_git_blob(repo_root, ref, spec_rel)
            errs, warns = lint_spec_text(slug, spec_text, has_plan)
            record.errors.extend(errs)
            record.warnings.extend(warns)
        elif has_plan:
            record.errors.append(f"{slug}/PLAN.md exists without companion `{slug}/SPEC.md`")

        if has_plan:
            plan_text = read_git_blob(repo_root, ref, plan_rel)
            tasks, errs, warns = lint_plan_text(slug, plan_text)
            record.tasks = tasks
            record.errors.extend(errs)
            record.warnings.extend(warns)

        results.append(record)

    return results, global_errors


def lint_working_tree(repo_root: Path, changes_dir: str) -> tuple[list[ChangeLint], list[str]]:
    reject_unsafe_working_tree(repo_root, changes_dir)
    global_errors: list[str] = []
    for root_name in ROOT_DOC_NAMES:
        if (repo_root / root_name).exists():
            global_errors.append(
                f"stray repository-root `{root_name}` must live under `{changes_dir}/<slug>/`"
            )

    changes_root = repo_root / changes_dir
    if not changes_root.exists():
        return [], global_errors

    results: list[ChangeLint] = []
    for child in sorted(changes_root.iterdir(), key=lambda p: p.name):
        if child.is_file():
            global_errors.append(
                f"file `{changes_dir}/{child.name}` sits directly in `{changes_dir}/`; move it inside `{changes_dir}/<slug>/`"
            )
            continue
        if not child.is_dir():
            continue
        slug = child.name
        spec_path = child / "SPEC.md"
        plan_path = child / "PLAN.md"
        has_spec = spec_path.is_file()
        has_plan = plan_path.is_file()
        if not has_spec and not has_plan:
            leftover = [
                str(p.relative_to(child))
                for p in child.rglob("*")
                if p.is_file()
            ]
            if leftover:
                global_errors.append(
                    f"`{changes_dir}/{slug}/` contains non-spec files ({', '.join(sorted(leftover))}) with no `SPEC.md`"
                )
            continue

        record = ChangeLint(slug=slug, has_spec=has_spec, has_plan=has_plan)
        if has_spec:
            spec_text = spec_path.read_text(encoding="utf-8", errors="replace")
            errs, warns = lint_spec_text(slug, spec_text, has_plan)
            record.errors.extend(errs)
            record.warnings.extend(warns)
        elif has_plan:
            record.errors.append(f"{slug}/PLAN.md exists without companion `{slug}/SPEC.md`")

        if has_plan:
            plan_text = plan_path.read_text(encoding="utf-8", errors="replace")
            tasks, errs, warns = lint_plan_text(slug, plan_text)
            record.tasks = tasks
            record.errors.extend(errs)
            record.warnings.extend(warns)

        results.append(record)
    return results, global_errors


def emit(payload: dict[str, object], as_json: bool) -> None:
    if as_json:
        print(json.dumps(payload, indent=2, sort_keys=True))
        return
    if "verdict" in payload:
        print(f"verdict: {payload['verdict']} (shape={payload.get('shape', 'n/a')})")
    for err in payload.get("errors", []):
        print(f"error: {err}", file=sys.stderr)
    for warn in payload.get("warnings", []):
        print(f"warning: {warn}", file=sys.stderr)
    changes = payload.get("changes", [])
    if isinstance(changes, list):
        for ch in changes:
            tasks = ch.get("tasks", {})
            print(
                f"- {ch['slug']}: spec={ch['has_spec']} plan={ch['has_plan']} "
                f"tasks={tasks.get('done', 0)}/{tasks.get('done', 0) + tasks.get('open', 0)}"
            )


def cmd_status(args: argparse.Namespace, repo_root: Path) -> int:
    changes_dir = validate_rel_name(args.changes_dir, "--changes-dir", allow_slash=True)
    changes, global_errors = lint_working_tree(repo_root, changes_dir)
    all_errors = [*global_errors]
    all_warnings: list[str] = []
    for ch in changes:
        all_errors.extend(ch.errors)
        all_warnings.extend(ch.warnings)
    payload = {
        "changes_dir": changes_dir,
        "changes": [asdict(ch) for ch in changes],
        "errors": all_errors,
        "warnings": all_warnings,
    }
    emit(payload, args.json)
    return 1 if all_errors else 0


def cmd_lint(args: argparse.Namespace, repo_root: Path) -> int:
    changes_dir = validate_rel_name(args.changes_dir, "--changes-dir", allow_slash=True)
    if bool(args.base) != bool(args.head):
        raise UsageOrSecurityError("--base and --head must be passed together")

    if args.base and args.head:
        base_sha = verify_git_ref(repo_root, args.base, "--base")
        head_sha = verify_git_ref(repo_root, args.head, "--head")
        diff_pairs = diff_paths_no_renames(repo_root, base_sha, head_sha)
        changed_paths = [path for _st, path in diff_pairs]
        touched_slugs, _ = extract_change_slugs_from_paths(changed_paths, changes_dir)
        target = None if args.all else touched_slugs
        changes, global_errors = lint_git_changes(repo_root, head_sha, changes_dir, target)
    else:
        changes, global_errors = lint_working_tree(repo_root, changes_dir)

    all_errors = [*global_errors]
    all_warnings: list[str] = []
    for ch in changes:
        all_errors.extend(ch.errors)
        all_warnings.extend(ch.warnings)

    payload = {
        "changes_dir": changes_dir,
        "changes": [asdict(ch) for ch in changes],
        "errors": all_errors,
        "warnings": all_warnings,
    }
    emit(payload, args.json)
    return 1 if all_errors else 0


def parse_pr_body_slugs(text: str) -> tuple[list[str], bool]:
    explicit: list[str] = []
    declared_none = False
    for _, line in strip_fences_and_comments(text):
        match = SPEC_SLUG_LINE_RE.match(line)
        if not match:
            continue
        raw = match.group(1).strip()
        if not raw:
            continue
        tokens = [tok for tok in re.split(r"[\s,]+", raw) if tok]
        if [t.lower() for t in tokens] == ["none"]:
            declared_none = True
            continue
        for tok in tokens:
            if tok.lower() == "none":
                raise UsageOrSecurityError("Spec-Slug cannot mix `none` with change slugs")
            slug = validate_rel_name(tok, "Spec-Slug", allow_slash=False)
            if slug not in explicit:
                explicit.append(slug)
    return explicit, declared_none


def cmd_check(args: argparse.Namespace, repo_root: Path) -> int:
    changes_dir = validate_rel_name(args.changes_dir, "--changes-dir", allow_slash=True)
    focus_slug = validate_rel_name(args.slug, "--slug", allow_slash=False) if args.slug else None
    head_ref = (args.head_ref or "").strip()
    if args.pr_body_env and not ENV_NAME_RE.match(args.pr_body_env):
        raise UsageOrSecurityError(f"invalid --pr-body-env variable name: {args.pr_body_env}")

    if args.all:
        if args.base:
            raise UsageOrSecurityError("--all cannot be combined with --base")
        head_ref = args.head or "HEAD"
        head_sha = verify_git_ref(repo_root, head_ref, "--head")
        changes, global_errors = lint_git_changes(repo_root, head_sha, changes_dir, None)
        all_errors = [*global_errors]
        all_warnings: list[str] = []
        for ch in changes:
            all_errors.extend(ch.errors)
            all_warnings.extend(ch.warnings)
        active_slugs = [ch.slug for ch in changes]
        if all_errors:
            verdict = "invalid"
            code = 2
        elif args.pr_mode == "combined" and active_slugs:
            verdict = "awaiting-freeze"
            all_warnings.append(
                f"unfrozen change directory(s) still present under `{changes_dir}/`: {', '.join(active_slugs)}"
            )
            code = 0 if args.allow_in_progress else 1
        else:
            verdict = "pass"
            code = 0

        emit(
            {
                "changes": [asdict(ch) for ch in changes],
                "changes_dir": changes_dir,
                "errors": all_errors,
                "head": head_sha,
                "pr_mode": args.pr_mode,
                "shape": "all",
                "unfinished": active_slugs if args.pr_mode == "combined" else [],
                "verdict": verdict,
                "warnings": all_warnings,
            },
            args.json,
        )
        return code

    if not args.base or not args.head:
        raise UsageOrSecurityError("`check` requires either `--base <sha> --head <sha>` or `--all`")

    base_sha = verify_git_ref(repo_root, args.base, "--base")
    head_sha = verify_git_ref(repo_root, args.head, "--head")
    diff_pairs = diff_paths_no_renames(repo_root, base_sha, head_sha)
    changed_paths = [path for _st, path in diff_pairs]

    prefix = f"{changes_dir}/"
    spec_paths = [p for p in changed_paths if p.startswith(prefix)]
    non_spec_paths = [p for p in changed_paths if not p.startswith(prefix)]

    changes, global_errors = lint_git_changes(repo_root, head_sha, changes_dir, None)
    all_errors = [*global_errors]
    all_warnings: list[str] = []
    for ch in changes:
        all_errors.extend(ch.errors)
        all_warnings.extend(ch.warnings)

    active_slugs = {ch.slug for ch in changes}
    touched_slugs, _ = extract_change_slugs_from_paths(spec_paths, changes_dir)

    if args.pr_mode == "split" and spec_paths and not non_spec_paths:
        shape = "split-spec-only"
    elif spec_paths and non_spec_paths:
        shape = "combined"
    elif spec_paths:
        shape = "spec-only"
    else:
        shape = "code-only"

    if args.pr_mode == "combined":
        unfinished = sorted(active_slugs)
    else:
        body_slugs: list[str] = []
        declared_none = False
        if args.pr_body_env:
            body_slugs, declared_none = parse_pr_body_slugs(
                os.environ.get(args.pr_body_env, "")
            )
        explicit_slugs = [
            *([focus_slug] if focus_slug else []),
            *[slug for slug in body_slugs if slug != focus_slug],
        ]
        if shape == "split-spec-only":
            unfinished = []
        elif explicit_slugs:
            unfinished = sorted((set(explicit_slugs) | touched_slugs) & active_slugs)
        elif touched_slugs:
            # PR 2 touched or deleted specific change folder(s); block only those still present on HEAD.
            unfinished = sorted(touched_slugs & active_slugs)
        elif declared_none:
            unfinished = []
        elif head_ref:
            ref_leaf = head_ref.rsplit("/", 1)[-1]
            unfinished = sorted(
                slug for slug in active_slugs if head_ref == slug or ref_leaf == slug
            )
        else:
            # Unrelated code-only / Plan Mode fix with no touched slug, no Spec-Slug, and non-matching branch.
            unfinished = []

    if all_errors:
        verdict = "invalid"
        code = 2
    elif args.draft:
        verdict = "draft-withheld"
        if unfinished:
            all_warnings.append(
                f"draft PR has unfrozen change(s) under `{changes_dir}/`: {', '.join(unfinished)}"
            )
        code = 0 if args.allow_in_progress else 1
    elif unfinished:
        verdict = "awaiting-freeze"
        all_warnings.append(
            f"unfrozen change(s) must be deleted (and folded if durable) before ready: {', '.join(unfinished)}"
        )
        code = 0 if args.allow_in_progress else 1
    else:
        verdict = "pass"
        code = 0

    emit(
        {
            "base": base_sha,
            "changes": [asdict(ch) for ch in changes],
            "changes_dir": changes_dir,
            "draft": bool(args.draft),
            "errors": all_errors,
            "head": head_sha,
            "pr_mode": args.pr_mode,
            "shape": shape,
            "unfinished": unfinished,
            "verdict": verdict,
            "warnings": all_warnings,
        },
        args.json,
    )
    return code


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Inspect, lint, and verify in-PR freeze readiness for lightweight SPEC.md / PLAN.md changes."
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_status = sub.add_parser("status", help="List active lightweight changes in the working tree")
    p_status.add_argument("--changes-dir", default="changes")
    p_status.add_argument("--json", action="store_true")

    p_lint = sub.add_parser("lint", help="Lint SPEC.md and PLAN.md files")
    p_lint.add_argument("--changes-dir", default="changes")
    p_lint.add_argument("--base")
    p_lint.add_argument("--head")
    p_lint.add_argument("--all", action="store_true")
    p_lint.add_argument("--json", action="store_true")

    p_check = sub.add_parser("check", help="Check freeze readiness on a branch or PR range")
    p_check.add_argument("--changes-dir", default="changes")
    p_check.add_argument("--base")
    p_check.add_argument("--head")
    p_check.add_argument("--all", action="store_true")
    p_check.add_argument("--pr-mode", choices=("combined", "split"), default="combined")
    p_check.add_argument("--slug", help="Target change slug when running split implementing PRs")
    p_check.add_argument(
        "--head-ref",
        help="PR source branch name matched against active split change slugs",
    )
    p_check.add_argument(
        "--pr-body-env",
        help="Environment variable holding untrusted PR body text for Spec-Slug lookup",
    )
    p_check.add_argument("--draft", action="store_true")
    p_check.add_argument("--allow-in-progress", action="store_true")
    p_check.add_argument("--json", action="store_true")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        repo_root = ensure_repo_root(Path.cwd())
        if args.command == "status":
            return cmd_status(args, repo_root)
        if args.command == "lint":
            return cmd_lint(args, repo_root)
        if args.command == "check":
            return cmd_check(args, repo_root)
        parser.error(f"unknown command: {args.command}")
    except UsageOrSecurityError as exc:
        if getattr(args, "json", False):
            print(json.dumps({"verdict": "invalid", "errors": [str(exc)], "warnings": []}, indent=2))
        else:
            print(f"error: {exc}", file=sys.stderr)
        return 2
    return 2


if __name__ == "__main__":
    sys.exit(main())
