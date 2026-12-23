#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# ///
"""Spec Kit SDD helper for snapshot checks, readiness gates, and Tier 2 approval labels.

Adapt this reference script to `scripts/spec_kit_features.py` in the target
repository (or port its CLI contract to your repository's scripting language).

Commands:
  status    inspect touched Spec Kit features, markers, and task counts
  check     verify required docs/headings, constitution checks, and cleanup/task readiness
  snapshot  collect GitHub PR Spec Kit state via REST API without PR checkout
  labels    compute Tier 2 approval label transitions (spec:pending / spec:approved)
  approval  inspect Tier 2 approval standing locally without mutating remote state
"""

from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

PENDING = "spec:pending"
APPROVED = "spec:approved"
SKIPPED = "spec:skipped"
APPROVAL_LABELS = (PENDING, APPROVED)
ALL_LABELS = (PENDING, APPROVED, SKIPPED)
BLUEPRINT_TOP_DOCS = ("spec.md", "plan.md", "data-model.md")
CONSTITUTION_REL = "memory/constitution.md"
CONSTITUTION_CHECK_HEADING = "## Constitution Check"
WRITE_PERMISSIONS = ("admin", "maintain", "write")

RECORD_MARKER = "<!-- spec-approval-record -->"
DEFAULT_RECORD_AUTHOR = "github-actions[bot]"
SNAPSHOT_SCHEMA = "spec-kit-snapshot/2"
OUTPUT_LIMIT = 10_000

FENCE_RE = re.compile(r"^[ ]{0,3}(`{3,}|~{3,})")
DONE_TASK_RE = re.compile(
    r"^[ \t]*(?:[-*+]|\d+[.)])[ \t]*\[[ \t]*[xX][ \t]*\](?![(\[:])(?:[ \t]+.*|[ \t]*)$"
)
OPEN_TASK_RE = re.compile(
    r"^[ \t]*(?:[-*+]|\d+[.)])[ \t]*\[(?![ \t]*[xX][ \t]*\])(?:[ \t]*|[^\]\s])\](?![(\[:])(?:[ \t]+(.*)|[ \t]*)$"
)
CLARIFY_RE = re.compile(r"\[NEEDS CLARIFICATION\b", re.IGNORECASE)
FEATURE_NAME_RE = re.compile(
    r"^(?:\d{3,}|\d{8}-\d{6})-[A-Za-z0-9][A-Za-z0-9._-]{0,99}$"
)
SAFE_REPO_RE = re.compile(r"^[A-Za-z0-9._-]{1,100}/[A-Za-z0-9._-]{1,100}$")
COMMIT_RE = re.compile(r"^[0-9a-f]{40}$")
HASH_RE = re.compile(r"^[0-9a-f]{64}$")
LOGIN_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9._-]|\[bot\]){0,254}$")
EVENT_RE = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")
BASE_REF_RE = re.compile(r"^[^\x00-\x1f\x7f]{1,256}$")
FENCED_JSON_RE = re.compile(r"```json\r?\n(.*?)\r?\n```", re.DOTALL)

REGULAR_MODES = ("100644", "100755")
DOCS = ("spec.md", "plan.md", "tasks.md")
REQUIRED_DOCS = ("spec.md", "plan.md")
SPEC_HEADINGS = (
    "# Feature Specification:",
    "## User Scenarios & Testing",
    "## Requirements",
    "## Success Criteria",
)
PLAN_HEADINGS = (
    "# Implementation Plan:",
    "## Summary",
    "## Technical Context",
    "## Constitution Check",
)
TASKS_HEADING_PREFIX = "# Tasks:"
MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_BYTES, MAX_CALLS = 3000, 1_000_000, 8_000_000, 200
ATTEMPTS = 3
TRANSIENT_STATUSES = (429, 500, 502, 503, 504)
HTTP_HINTS = {
    401: "token missing or expired",
    403: "token lacks `contents: read` / `pull-requests: read` or rate limit exhausted",
    404: "target PR, commit, or collaborator not found",
}


class Usage(Exception):
    """Invalid CLI invocation or missing local ref (exit 2)."""


class Failure(Exception):
    """Operational error, security violation, or invalid feature artifact."""


def run_git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True
    )
    if result.returncode != 0:
        raise Failure(
            f"`git {' '.join(args)}` exited {result.returncode}: {result.stderr.strip()}"
        )
    return result.stdout


def clean_rel_dir(value: str, flag: str) -> str:
    cleaned = value.strip().strip("/")
    if not cleaned or ".." in Path(cleaned).parts or cleaned.startswith("-"):
        raise Usage(f"{flag} {value!r} must be a safe relative directory path.")
    return cleaned


def is_bot_actor(login: str) -> bool:
    return login.endswith("[bot]")


def check_fs_ancestors(root: Path, rel_dir: str) -> None:
    """Reject symlinks along every path segment from root to rel_dir."""
    cur = root
    for part in Path(rel_dir).parts:
        cur = cur / part
        if cur.is_symlink():
            raise Failure(f"{cur}: symbolic links are forbidden in Spec Kit paths.")


def check_fs_tree(root: Path, rel_dir: str) -> None:
    """Reject symlinks along rel_dir ancestors and anywhere beneath rel_dir."""
    check_fs_ancestors(root, rel_dir)
    base = root / rel_dir
    if base.is_dir():
        for sub in base.rglob("*"):
            if sub.is_symlink():
                raise Failure(f"{sub}: symbolic links are forbidden in Spec Kit paths.")


def check_working_tree(root: Path, specs_dir: str, specify_dir: str) -> None:
    """Reject indexed gitlinks (160000) and filesystem symlinks under Spec Kit roots."""
    roots = list(dict.fromkeys([Path(specs_dir).parts[0], Path(specify_dir).parts[0], specs_dir, specify_dir]))
    entries = run_git(
        root, "--literal-pathspecs", "ls-files", "--stage", "-z", "--", *roots
    )
    for entry in entries.split("\0"):
        if entry.startswith("160000 "):
            path = entry.partition("\t")[2]
            raise Failure(f"{path!r}: submodules are forbidden in Spec Kit paths.")
    for rel in roots:
        check_fs_tree(root, rel)


# --- sources -------------------------------------------------------------


class GitSource:
    """Base and head read strictly from git plumbing; working tree stays untouched."""

    request = None

    def __init__(
        self,
        root: Path,
        base: str,
        head: str,
        specs_dir: str,
        specify_dir: str = ".specify",
        base_ref: str | None = None,
    ) -> None:
        self.root = root
        self.specs_dir = specs_dir
        self.specify_dir = specify_dir
        self.base_ref = base_ref
        self.base_sha = self._resolve(base, "--base")
        self.head_sha = self._resolve(head, "--head")
        mb_res = subprocess.run(
            ["git", "-C", str(self.root), "merge-base", self.base_sha, self.head_sha],
            capture_output=True,
            text=True,
        )
        self.merge_base_sha = (
            mb_res.stdout.strip() if mb_res.returncode == 0 else self.base_sha
        ) or self.base_sha

    def _resolve(self, ref: str, flag: str) -> str:
        result = subprocess.run(
            [
                "git",
                "-C",
                str(self.root),
                "rev-parse",
                "--verify",
                "--quiet",
                "--end-of-options",
                f"{ref}^{{commit}}",
            ],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise Usage(
                f"{flag} {ref!r} does not resolve to a commit in {self.root}; fetch it first."
            )
        return result.stdout.strip()

    def _assert_safe_ancestors(self, sha: str, rel_path: str) -> None:
        parts = [p for p in rel_path.split("/") if p]
        for idx in range(1, len(parts) + 1):
            prefix = "/".join(parts[:idx])
            out = run_git(self.root, "--literal-pathspecs", "ls-tree", "-z", sha, "--", prefix)
            records = [r for r in out.split("\0") if r]
            if not records:
                return
            meta, name = records[0].split("\t", 1)
            mode, kind, _ = meta.split()
            if kind != "tree":
                raise Failure(
                    f"{name}: non-directory entry (mode={mode}, type={kind}) is forbidden in Spec Kit paths."
                )

    def _ls(
        self, sha: str, path: str, recursive: bool = False
    ) -> list[tuple[str, str, str, str]]:
        out = run_git(
            self.root,
            "--literal-pathspecs",
            "ls-tree",
            "-z",
            *(["-r"] if recursive else []),
            sha,
            "--",
            f"{path}/",
        )
        rows: list[tuple[str, str, str, str]] = []
        for record in filter(None, out.split("\0")):
            meta, name = record.split("\t", 1)
            mode, kind, obj = meta.split()
            rows.append((mode, kind, obj, name))
        return rows

    def check_head_tree(self) -> None:
        """Inspect the requested head commit even when checkout holds the base commit."""
        for top in dict.fromkeys(
            [Path(self.specs_dir).parts[0], Path(self.specify_dir).parts[0], self.specs_dir]
        ):
            self._assert_safe_ancestors(self.head_sha, top)
            for mode, kind, _, path in self._ls(self.head_sha, top, recursive=True):
                if kind != "blob" or mode not in REGULAR_MODES:
                    raise Failure(
                        f"{path}: unsafe Spec Kit entry (mode={mode}, type={kind})."
                    )

    def changed_paths(self) -> list[str]:
        result = subprocess.run(
            [
                "git",
                "-C",
                str(self.root),
                "diff",
                "-z",
                "--name-only",
                "--no-renames",
                f"{self.merge_base_sha}..{self.head_sha}",
            ],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise Failure(
                f"`git diff base...head` failed: {result.stderr.strip()}. "
                "Ensure full history is fetched (fetch-depth: 0)."
            )
        return [p for p in result.stdout.split("\0") if p]

    def dir_shas(self, side: str) -> dict[str, str]:
        sha = self.base_sha if side == "base" else self.head_sha
        self._assert_safe_ancestors(sha, self.specs_dir)
        found: dict[str, str] = {}
        for mode, kind, obj, name in self._ls(sha, self.specs_dir):
            if kind != "tree":
                if mode == "120000" or kind == "commit":
                    raise Failure(
                        f"{name}: symbolic link or submodule inside {self.specs_dir} is rejected."
                    )
                continue
            found[name] = obj
        return found

    def blobs(self, side: str, path: str) -> dict[str, str]:
        sha = self.base_sha if side == "base" else self.head_sha
        out: dict[str, str] = {}
        for mode, kind, obj, name in self._ls(sha, path, recursive=True):
            if kind != "blob" or mode not in REGULAR_MODES:
                raise Failure(
                    f"{name}: non-regular entry (mode={mode}, type={kind}) is forbidden in Spec Kit directories."
                )
            out[name] = obj
        return out

    def text(self, path: str) -> str | None:
        parent = path.rsplit("/", 1)[0]
        obj = self.blobs("head", parent).get(path)
        if obj is None:
            return None
        res = subprocess.run(
            ["git", "-C", str(self.root), "cat-file", "blob", obj], capture_output=True
        )
        if res.returncode != 0:
            err = res.stderr.decode("utf-8", errors="replace").strip()
            raise Failure(f"`git cat-file blob {obj}` for {path} failed: {err}")
        raw = res.stdout
        try:
            return raw.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise Failure(f"{path} is not valid UTF-8 text ({exc}).") from exc


class SnapshotSource:
    """Base and head loaded from a REST snapshot JSON; PR code is never executed."""

    REQUIRED_KEYS = {
        ("changed_paths",): list,
        ("base", "sha"): str,
        ("base", "ref"): str,
        ("base", "merge_base"): str,
        ("base", "dir_shas"): dict,
        ("head", "sha"): str,
        ("head", "dir_shas"): dict,
        ("head", "blobs"): dict,
        ("head", "files"): dict,
        ("request", "labels"): list,
        ("request", "records"): list,
        ("request", "events"): list,
    }

    def __init__(self, path: Path, specs_dir: str) -> None:
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise Failure(f"cannot read snapshot {path}: {exc}") from exc
        if not isinstance(doc, dict) or doc.get("schema") != SNAPSHOT_SCHEMA:
            raise Failure(
                f"{path} is not a {SNAPSHOT_SCHEMA} snapshot; rebuild it with `snapshot`."
            )
        if doc.get("specs_dir") != specs_dir:
            raise Failure(
                f"{path} directory mismatch (expected {specs_dir!r}, got {doc.get('specs_dir')!r})."
            )
        for keys, kind in self.REQUIRED_KEYS.items():
            val = doc
            for k in keys:
                val = val.get(k) if isinstance(val, dict) else None
            if not isinstance(val, kind):
                raise Failure(
                    f"{path}: `{'.'.join(keys)}` missing or wrong type; rebuild snapshot."
                )
        if doc.get("unsafe_entries"):
            raise Failure(
                f"unsafe non-regular entries in Spec Kit tree: {', '.join(doc['unsafe_entries'])}"
            )
        self.base_sha = doc["base"]["sha"]
        self.base_ref = doc["base"]["ref"]
        self.merge_base_sha = doc["base"]["merge_base"]
        if not BASE_REF_RE.match(self.base_ref) or not COMMIT_RE.match(
            self.merge_base_sha
        ):
            raise Failure(
                f"{path}: invalid `base.ref` or `base.merge_base`; rebuild snapshot."
            )
        for idx, rec in enumerate(doc["request"]["records"]):
            if not isinstance(rec, dict) or valid_record(rec) is None:
                raise Failure(f"{path}: invalid record entry at request.records[{idx}].")
        for idx, ev in enumerate(doc["request"]["events"]):
            if (
                not isinstance(ev, dict)
                or ev.get("event") not in ("labeled", "unlabeled")
                or ev.get("label") not in (APPROVED, PENDING)
                or not isinstance(ev.get("actor"), str)
            ):
                raise Failure(f"{path}: invalid event entry at request.events[{idx}].")
        doc = doc
        self.doc = doc
        self.head_sha = doc["head"]["sha"]
        self.request = doc["request"]

    def changed_paths(self) -> list[str]:
        return list(self.doc["changed_paths"])

    def dir_shas(self, side: str) -> dict[str, str]:
        return dict(self.doc[side]["dir_shas"])

    def blobs(self, side: str, path: str) -> dict[str, str]:
        return {
            p: s
            for p, s in self.doc[side]["blobs"].items()
            if p.startswith(f"{path}/")
        }

    def text(self, path: str) -> str | None:
        return self.doc["head"]["files"].get(path)


# --- feature analysis, tasks, headings -----------------------------------


def feature_names(paths: list[str], specs_dir: str) -> list[str]:
    names: set[str] = set()
    prefix = f"{specs_dir}/"
    for path in paths:
        if not path.startswith(prefix):
            continue
        parts = path[len(prefix) :].split("/")
        if len(parts) >= 2 and FEATURE_NAME_RE.match(parts[0]):
            names.add(parts[0])
    return sorted(names)


def non_fenced_lines(text: str | None) -> list[str]:
    if text is None:
        return []
    out: list[str] = []
    fence: str | None = None
    for line in text.splitlines():
        stripped = line.lstrip(" ")
        indent = len(line) - len(stripped)
        marker_match = FENCE_RE.match(line)
        if marker_match:
            marker = marker_match.group(1)
            if fence is None and indent <= 3:
                fence = marker
                continue
            if fence is not None and marker[0] == fence[0] and len(marker) >= len(fence):
                fence = None
                continue
        if fence is None:
            out.append(line)
    return out


def task_counts(text: str | None) -> dict:
    """Count checkboxes outside fenced code blocks."""
    if text is None:
        return {"present": False, "done": 0, "open": 0, "total": 0, "open_tasks": []}
    done = 0
    open_tasks: list[str] = []
    for line in non_fenced_lines(text):
        if DONE_TASK_RE.match(line):
            done += 1
        else:
            open_match = OPEN_TASK_RE.match(line)
            if open_match:
                open_tasks.append(
                    (open_match.group(1) or "").strip() or "(untitled task)"
                )
    return {
        "present": True,
        "done": done,
        "open": len(open_tasks),
        "total": done + len(open_tasks),
        "open_tasks": open_tasks,
    }


def clarification_count(text: str | None) -> int:
    return sum(1 for line in non_fenced_lines(text) if CLARIFY_RE.search(line))


def heading_problems(
    name: str, spec_text: str | None, plan_text: str | None, tasks_text: str | None
) -> list[str]:
    problems: list[str] = []
    if spec_text is not None:
        lines = non_fenced_lines(spec_text)
        for prefix in SPEC_HEADINGS:
            if not any(ln.startswith(prefix) for ln in lines):
                problems.append(f"{name}/spec.md missing heading starting with `{prefix}`")
    if plan_text is not None:
        lines = non_fenced_lines(plan_text)
        for prefix in PLAN_HEADINGS:
            if not any(ln.startswith(prefix) for ln in lines):
                problems.append(f"{name}/plan.md missing heading starting with `{prefix}`")
    if tasks_text is not None:
        lines = non_fenced_lines(tasks_text)
        if not any(ln.startswith(TASKS_HEADING_PREFIX) for ln in lines):
            problems.append(
                f"{name}/tasks.md missing heading starting with `{TASKS_HEADING_PREFIX}`"
            )
    return problems


def _inspect_git_feature(
    source,
    specs_dir: str,
    name: str,
    head_dirs: dict[str, str],
    base_dirs: dict[str, str],
) -> dict:
    f_path = f"{specs_dir}/{name}"
    in_head = f_path in head_dirs
    in_base = f_path in base_dirs
    blobs = source.blobs("head", f_path) if in_head else {}
    spec_text = source.text(f"{f_path}/spec.md") if in_head else None
    plan_text = source.text(f"{f_path}/plan.md") if in_head else None
    tasks_text = source.text(f"{f_path}/tasks.md") if in_head else None
    clarifications = clarification_count(spec_text) + clarification_count(plan_text)
    return {
        "name": name,
        "path": f_path,
        "state": "present" if in_head else "removed",
        "at_base": in_base,
        "spec_present": spec_text is not None,
        "plan_present": plan_text is not None,
        "clarifications": clarifications,
        "documents": sorted(blobs),
        "tasks": task_counts(tasks_text),
    }


def _invalid_feature_dir_errors_git(
    source, specs_dir: str, paths: list[str]
) -> list[str]:
    prefix = f"{specs_dir}/"
    bad_dirs: set[str] = set()
    for path in paths:
        if not path.startswith(prefix):
            continue
        parts = path[len(prefix) :].split("/")
        if len(parts) >= 2 and not FEATURE_NAME_RE.match(parts[0]):
            bad_dirs.add(parts[0])
    if not bad_dirs:
        return []
    head_dirs = source.dir_shas("head")
    problems: list[str] = []
    for child in sorted(bad_dirs):
        f_path = f"{specs_dir}/{child}"
        if f_path not in head_dirs:
            continue
        blobs = source.blobs("head", f_path)
        if any(f"{f_path}/{doc}" in blobs for doc in DOCS):
            problems.append(
                f"{f_path}: Spec Kit document(s) inside invalid feature directory name "
                "(expected NNN-<name> or YYYYMMDD-HHMMSS-<name>)"
            )
    return problems


def touched_features(source, specs_dir: str) -> list[dict]:
    head_dirs, base_dirs = source.dir_shas("head"), source.dir_shas("base")
    return [
        _inspect_git_feature(source, specs_dir, name, head_dirs, base_dirs)
        for name in feature_names(source.changed_paths(), specs_dir)
    ]


SPEC_FEATURE_LINE_RE = re.compile(
    r"^[ \t]*(?:[-*+][ \t]+)?Spec-Feature[ \t]*:[ \t]*(.*?)[ \t]*$",
    re.IGNORECASE,
)


def _active_head_feature_names(head_dirs: dict[str, str], specs_dir: str) -> list[str]:
    prefix = f"{specs_dir}/"
    names: list[str] = []
    for path in head_dirs:
        if not path.startswith(prefix):
            continue
        name = path[len(prefix) :]
        if "/" not in name and FEATURE_NAME_RE.match(name):
            names.append(name)
    return sorted(names)


def _parse_pr_body_features(text: str) -> tuple[list[str], bool]:
    explicit: list[str] = []
    declared_none = False
    for line in non_fenced_lines(text):
        match = SPEC_FEATURE_LINE_RE.match(line)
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
                raise Failure("Spec-Feature cannot mix `none` with feature names.")
            if not FEATURE_NAME_RE.match(tok):
                raise Failure(f"invalid Spec-Feature name `{tok}`.")
            if tok not in explicit:
                explicit.append(tok)
    return explicit, declared_none


def _resolve_split_features(
    source,
    specs_dir: str,
    touched: list[dict],
    explicit_features: list[str],
    head_ref: str,
    pr_body_env: str | None,
) -> tuple[list[dict], list[str]]:
    head_dirs, base_dirs = source.dir_shas("head"), source.dir_shas("base")
    head_active = _active_head_feature_names(head_dirs, specs_dir)
    touched_by_name = {f["name"]: f for f in touched}
    body_features: list[str] = []
    declared_none = False
    if pr_body_env:
        body_features, declared_none = _parse_pr_body_features(
            os.environ.get(pr_body_env, "")
        )

    errors: list[str] = []
    selected: list[str] = []
    for name in [*explicit_features, *body_features]:
        if not FEATURE_NAME_RE.match(name):
            raise Failure(f"invalid --feature name `{name}`.")
        f_path = f"{specs_dir}/{name}"
        if f_path not in head_dirs and f_path not in base_dirs:
            errors.append(
                f"{name}: declared feature not found under {specs_dir}/ on base or head"
            )
            continue
        if name not in touched_by_name and name not in selected:
            selected.append(name)

    if not touched and not selected and not declared_none and head_ref:
        ref_leaf = head_ref.rsplit("/", 1)[-1]
        for name in head_active:
            if head_ref == name or ref_leaf == name:
                if name not in selected:
                    selected.append(name)

    extra = [
        _inspect_git_feature(source, specs_dir, name, head_dirs, base_dirs)
        for name in selected
        if f"{specs_dir}/{name}" in head_dirs
    ]
    return extra, errors


def feature_health_problems(
    features: list[dict],
    source,
    specs_dir: str,
    *,
    root: Path | None = None,
    strict_headings: bool = False,
    ignore_clarifications: bool = False,
) -> list[str]:
    problems: list[str] = []
    base_root = root or Path(".")
    for feat in features:
        if feat["state"] != "present":
            continue
        missing = [doc for doc, ok in (("spec.md", feat["spec_present"]), ("plan.md", feat["plan_present"])) if not ok]
        if missing:
            problems.append(f"{feat['name']}: missing required {', '.join(missing)}")
        if not ignore_clarifications and feat["clarifications"] > 0:
            problems.append(
                f"{feat['name']}: {feat['clarifications']} unresolved [NEEDS CLARIFICATION] marker(s)"
            )
        f_path = f"{specs_dir}/{feat['name']}"
        sp = source.text(f"{f_path}/spec.md") if source else read_utf8_file(base_root / f_path / "spec.md") if (base_root / f_path / "spec.md").is_file() else None
        pl = source.text(f"{f_path}/plan.md") if source else read_utf8_file(base_root / f_path / "plan.md") if (base_root / f_path / "plan.md").is_file() else None
        tk = source.text(f"{f_path}/tasks.md") if source else read_utf8_file(base_root / f_path / "tasks.md") if (base_root / f_path / "tasks.md").is_file() else None
        if strict_headings:
            problems.extend(heading_problems(feat["name"], sp, pl, tk))
        elif pl is not None and not any(
            ln.startswith(CONSTITUTION_CHECK_HEADING) for ln in non_fenced_lines(pl)
        ):
            problems.append(
                f"{feat['name']}/plan.md missing required `{CONSTITUTION_CHECK_HEADING}` section"
            )
    return problems


# --- Tier 2 package hashing & approval records ----------------------------


def _is_locked_blueprint_relpath(rel_path: str, spec_only: bool) -> bool:
    if spec_only:
        return rel_path == "spec.md"
    return rel_path in BLUEPRINT_TOP_DOCS or rel_path.startswith("contracts/")


def _feature_blueprint_changed(
    changed_paths: list[str], specs_dir: str, name: str, spec_only: bool
) -> bool:
    prefix = f"{specs_dir}/{name}/"
    for path in changed_paths:
        if not path.startswith(prefix):
            continue
        if _is_locked_blueprint_relpath(path[len(prefix) :], spec_only):
            return True
    return False


def compute_package_hash(
    source, features: list[dict], specs_dir: str, spec_only: bool
) -> str:
    """Hash approved blueprint files (spec, plan, data-model, contracts/**), excluding tasks/research."""
    lines: list[str] = []
    for feat in sorted(features, key=lambda x: x["name"]):
        if feat["state"] != "present":
            continue
        f_path = f"{specs_dir}/{feat['name']}"
        blobs = source.blobs("head", f_path)
        if spec_only:
            full = f"{f_path}/spec.md"
            lines.append(f"{feat['name']}/spec.md {blobs.get(full, 'ABSENT')}")
            continue
        for doc in BLUEPRINT_TOP_DOCS:
            full = f"{f_path}/{doc}"
            lines.append(f"{feat['name']}/{doc} {blobs.get(full, 'ABSENT')}")
        contracts_prefix = f"{f_path}/contracts/"
        for full in sorted(blobs):
            if full.startswith(contracts_prefix):
                rel = full[len(f_path) + 1 :]
                lines.append(f"{feat['name']}/{rel} {blobs[full]}")
    lines.sort()
    return hashlib.sha256("\n".join(lines).encode("utf-8")).hexdigest()


def valid_record(data: object) -> dict | None:
    if not isinstance(data, dict) or data.get("status") not in (
        "approved",
        "withdrawn",
    ):
        return None
    checks = (
        (COMMIT_RE, "commit"),
        (LOGIN_RE, "by"),
        (HASH_RE, "hash"),
    )
    if not all(isinstance(data.get(k), str) and rx.match(data[k]) for rx, k in checks):
        return None
    if data.get("scope") not in ("blueprint", "spec-only"):
        return None
    event = data.get("event")
    if event is not None and not (isinstance(event, str) and EVENT_RE.match(event)):
        return None
    base_ref = data.get("base_ref")
    if base_ref is not None and not (
        isinstance(base_ref, str) and BASE_REF_RE.match(base_ref)
    ):
        return None
    merge_base = data.get("merge_base")
    if merge_base is not None and not (
        isinstance(merge_base, str) and COMMIT_RE.match(merge_base)
    ):
        return None
    consumed = data.get("consumed_events")
    if consumed is not None:
        if (
            not isinstance(consumed, list)
            or len(consumed) > 500
            or not all(isinstance(x, str) and EVENT_RE.match(x) for x in consumed)
        ):
            return None
    out = {
        k: data.get(k)
        for k in ("status", "commit", "by", "hash", "scope", "event")
    }
    if base_ref is not None:
        out["base_ref"] = base_ref
    if merge_base is not None:
        out["merge_base"] = merge_base
    if consumed is not None:
        out["consumed_events"] = list(dict.fromkeys(consumed))
    return out


def parse_record(body: str) -> dict | None:
    if not body.startswith(RECORD_MARKER):
        return None
    match = FENCED_JSON_RE.search(body)
    if not match:
        return None
    try:
        return valid_record(json.loads(match.group(1)))
    except ValueError:
        return None


def record_body(record: dict) -> str:
    fields = {
        k: record[k]
        for k in ("status", "commit", "by", "hash", "scope", "event")
    }
    for opt in ("base_ref", "merge_base", "consumed_events"):
        if record.get(opt) is not None:
            fields[opt] = record[opt]
    if record["status"] == "approved":
        scope_desc = (
            "spec.md (excluding plan.md, contracts, and tasks.md)"
            if record["scope"] == "spec-only"
            else "spec.md, plan.md, data-model.md, and contracts/ (excluding tasks.md and research.md)"
        )
        note = (
            f"Approved by {record['by']} at {record['commit']}. "
            f"`{APPROVED}` stays valid while {scope_desc} match this hash."
        )
    else:
        note = (
            f"Withdrawn: {record.get('note', 'approval no longer holds')}. "
            f"Re-add `{APPROVED}` to approve the current package."
        )
    return f"{RECORD_MARKER}\n{note}\n\n```json\n{json.dumps(fields, sort_keys=True)}\n```\n"


def human_withdrawn_after(
    events: list[dict],
    record_author: str,
    anchor_event_id: str | None,
    anchor_actor: str | None = None,
) -> bool:
    if anchor_event_id is None:
        return False
    anchor_idx = -1
    for idx, ev in enumerate(events):
        if (
            ev.get("event") == "labeled"
            and ev.get("label") == APPROVED
            and str(ev.get("id")) == str(anchor_event_id)
        ):
            anchor_idx = idx
    if anchor_idx == -1:
        if not anchor_actor:
            return False
        last_approver_idx = -1
        for idx, ev in enumerate(events):
            if (
                ev.get("event") == "labeled"
                and ev.get("label") == APPROVED
                and ev.get("actor") == anchor_actor
            ):
                last_approver_idx = idx
        if last_approver_idx == -1:
            return False
        tail = events[last_approver_idx + 1 :]
    else:
        tail = events[anchor_idx + 1 :]

    for ev in tail:
        actor = ev.get("actor") or ""
        if actor == record_author or (actor and is_bot_actor(actor)):
            continue
        if (ev.get("event") == "unlabeled" and ev.get("label") == APPROVED) or (
            ev.get("event") == "labeled" and ev.get("label") == PENDING
        ):
            return True
    return False


def decide_approval_labels(
    source,
    specs_dir: str,
    current: list[str],
    records: list[dict],
    events: list[dict],
    new_event: dict | None,
    *,
    lifecycle: str = "cleanup",
    spec_only: bool = False,
    include_skipped: bool = False,
    record_author: str = DEFAULT_RECORD_AUTHOR,
) -> dict:
    all_present = [
        f for f in touched_features(source, specs_dir) if f["state"] == "present"
    ]
    changed_paths = source.changed_paths()
    features = [
        f
        for f in all_present
        if (not f["at_base"])
        or _feature_blueprint_changed(changed_paths, specs_dir, f["name"], spec_only)
    ]
    live_records = [r for r in records if r.get("status") == "approved"]
    seen_list: list[str] = []
    for r in records:
        for ev_id in r.get("consumed_events") or ():
            if ev_id not in seen_list:
                seen_list.append(ev_id)
        if r.get("event") and r["event"] not in seen_list:
            seen_list.append(r["event"])
    seen_event_ids = set(seen_list)
    latest_record = records[-1] if records else None
    pkg_hash: str | None = None
    record_updates: list[dict] = []
    expected_scope = "spec-only" if spec_only else "blueprint"
    standing = live_records[0] if len(live_records) == 1 else None
    is_new_approval = (
        bool(new_event)
        and len(live_records) <= 1
        and bool(new_event.get("id"))
        and new_event["id"] not in seen_event_ids
    )

    def withdraw_all_live(note: str) -> None:
        for live in live_records:
            spent = {**live, "status": "withdrawn", "note": note}
            record_updates.append(
                {
                    "id": live.get("id"),
                    "body": record_body(spent),
                    **spent,
                }
            )

    def standing_problem() -> str | None:
        if len(live_records) > 1:
            return "multiple live approval records exist (fail closed)"
        if APPROVED not in current:
            return f"`{APPROVED}` is not on the request"
        if not standing:
            return "no standing approval record"
        if human_withdrawn_after(
            events, record_author, standing.get("event"), standing.get("by")
        ):
            return "a human withdrew approval after the latest approval event"
        if standing.get("merge_base") != source.merge_base_sha:
            return f"target merge-base changed since {standing['commit']} (possible retarget)"
        if (
            getattr(source, "base_ref", None) is not None
            and standing.get("base_ref") != source.base_ref
        ):
            return f"target branch changed to {source.base_ref} since {standing['commit']}"
        if standing.get("scope") != expected_scope:
            return "approval scope policy changed since approval"
        return None

    if not features:
        if is_new_approval:
            state = PENDING
            reason = "cannot approve: no new or modified Spec Kit blueprint on head"
            withdraw_all_live(reason)
        elif live_records:
            problem = standing_problem()
            if problem is None and all_present:
                problem = f"approved blueprint reverted to base since {standing['commit']}"
            elif problem is None and lifecycle == "cleanup":
                state = APPROVED
                reason = (
                    f"approved blueprint cleaned up under cleanup lifecycle "
                    f"(originally approved at {standing['commit']} by {standing['by']})"
                )
            else:
                if problem is None and lifecycle == "keep":
                    problem = "approved feature was removed; keep lifecycle forbids deletion"
            if problem is not None:
                state = PENDING
                reason = problem
                withdraw_all_live(problem)
        else:
            state = SKIPPED if include_skipped else None
            reason = "no new or modified Spec Kit blueprint on head"
    else:
        pkg_hash = compute_package_hash(source, features, specs_dir, spec_only)
        names = ", ".join(f["name"] for f in features)
        problem = None
        if len(live_records) > 1:
            problem = "multiple live approval records exist (fail closed)"
        elif APPROVED not in current:
            problem = f"`{APPROVED}` is not on the request"
        elif is_new_approval:
            if human_withdrawn_after(
                events, record_author, new_event.get("id"), new_event.get("by")
            ):
                problem = "a human withdrew approval after the approval event"
            elif new_event.get("permission") not in WRITE_PERMISSIONS:
                problem = f"{new_event.get('by')} lacks write permission"
            elif not new_event.get("commit"):
                problem = "approval event lacks commit SHA (fail closed)"
            elif new_event["commit"] != source.head_sha:
                problem = f"head moved past approved commit {new_event['commit']}"
        else:
            problem = standing_problem()
            if problem is None and standing["hash"] != pkg_hash:
                problem = f"approved contract changed since {standing['commit']}"

        if problem is None and is_new_approval:
            state = APPROVED
            reason = f"{names}: approved by {new_event['by']} at {source.head_sha}"
            consumed = (seen_list + [new_event["id"]])[-500:]
            fresh = {
                "status": "approved",
                "commit": source.head_sha,
                "by": new_event["by"],
                "hash": pkg_hash,
                "scope": expected_scope,
                "event": new_event.get("id"),
                "merge_base": source.merge_base_sha,
                "consumed_events": consumed,
            }
            if getattr(source, "base_ref", None) is not None:
                fresh["base_ref"] = source.base_ref
            reuse_id = (
                standing.get("id")
                if standing is not None
                else (latest_record or {}).get("id")
            )
            record_updates.append(
                {
                    "id": reuse_id,
                    "body": record_body(fresh),
                    **fresh,
                }
            )
        elif problem is None:
            state = APPROVED
            reason = (
                f"{names}: approval at {standing['commit']} by {standing['by']} holds"
            )
        else:
            state = PENDING
            reason = f"{names}: {problem}"
            withdraw_all_live(problem)

    add = [state] if state and state not in current else []
    remove = [lbl for lbl in current if lbl in ALL_LABELS and lbl != state]
    return {
        "mode": "approval",
        "lifecycle": lifecycle,
        "scope": expected_scope,
        "features": [f["name"] for f in features],
        "state": state,
        "reason": reason,
        "package_hash": pkg_hash,
        "add": add,
        "remove": remove,
        "record": next(
            (r for r in reversed(record_updates) if r["status"] == "approved"), None
        ),
        "record_updates": record_updates,
    }


# --- GitHub REST snapshot collector --------------------------------------


class Api:
    """Minimal authenticated GitHub REST client enforcing call caps and retries."""

    def __init__(self, repo: str, api_url: str, token: str, max_calls: int) -> None:
        self.repo = repo
        self.api_url = api_url.rstrip("/")
        self.token = token
        self.max_calls = max_calls
        self.calls = 0

    def _request(self, path: str) -> tuple[object, str | None]:
        self.calls += 1
        if self.calls > self.max_calls:
            raise Failure(f"REST call cap ({self.max_calls}) exceeded.")
        url = (
            path
            if path.startswith("https://") or path.startswith("http://")
            else f"{self.api_url}/{path.lstrip('/')}"
        )
        headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {self.token}",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        req = urllib.request.Request(url, headers=headers)
        for attempt in range(ATTEMPTS):
            try:
                with urllib.request.urlopen(req, timeout=30) as resp:
                    link = resp.headers.get("Link")
                    next_url = None
                    if link:
                        m = re.search(r'<([^>]+)>;\s*rel="next"', link)
                        if m:
                            next_url = m.group(1)
                    return json.loads(resp.read().decode("utf-8")), next_url
            except urllib.error.HTTPError as exc:
                if exc.code == 404:
                    raise LookupError(f"HTTP 404 at {url}") from exc
                if exc.code in TRANSIENT_STATUSES and attempt + 1 < ATTEMPTS:
                    time.sleep(1.5 * (attempt + 1))
                    continue
                hint = HTTP_HINTS.get(exc.code, "")
                extra = f" ({hint})" if hint else ""
                raise Failure(f"GitHub API HTTP {exc.code} on {url}{extra}") from exc
            except urllib.error.URLError as exc:
                if attempt + 1 < ATTEMPTS:
                    time.sleep(1.5 * (attempt + 1))
                    continue
                raise Failure(f"GitHub API request error on {url}: {exc}") from exc
        raise Failure(f"exhausted retries on {url}")

    def get(self, path: str, expect: type) -> object:
        data, _ = self._request(path)
        if not isinstance(data, expect):
            raise Failure(f"unexpected JSON payload from {path}")
        return data

    def pages(self, path: str, cap: int) -> list:
        sep = "&" if "?" in path else "?"
        next_path: str | None = f"{path}{sep}per_page=100"
        out: list = []
        while next_path is not None:
            if len(out) >= cap:
                raise Failure(
                    f"{path} exceeded pagination cap ({cap} items); refusing truncated snapshot."
                )
            batch, next_path = self._request(next_path)
            if not isinstance(batch, list):
                raise Failure(f"expected list payload from {path}")
            out.extend(batch)
            if len(out) > cap or (len(out) == cap and next_path is not None):
                raise Failure(
                    f"{path} exceeded pagination cap ({cap} items); refusing truncated snapshot."
                )
        return out

    def tree(self, sha: str, label: str, recursive: bool = False) -> list[dict]:
        suffix = "?recursive=1" if recursive else ""
        try:
            data = self.get(
                f"repos/{self.repo}/git/trees/{urllib.parse.quote(sha, safe='')}{suffix}",
                dict,
            )
        except LookupError as exc:
            raise Failure(
                f"git tree {sha} for {label} not found (HTTP 404); refusing partial snapshot."
            ) from exc
        if data.get("truncated"):
            raise Failure(f"git tree for {label} truncated; narrow feature scope.")
        return list(data.get("tree") or [])


def _walk_tree_sha(api: Api, commit: str, rel_dir: str, unsafe: list[str]) -> str | None:
    entries = api.tree(commit, f"commit {commit}")
    walked: list[str] = []
    tree_sha: str | None = None
    for seg in [s for s in rel_dir.split("/") if s]:
        walked.append(seg)
        match = next((e for e in entries if e.get("path") == seg), None)
        if match is None:
            return None
        if match.get("type") != "tree":
            unsafe.append("/".join(walked))
            return None
        tree_sha = match["sha"]
        entries = api.tree(tree_sha, "/".join(walked))
    return tree_sha


def snapshot_tree_dir(
    api: Api, commit: str, rel_dir: str, unsafe: list[str]
) -> dict[str, str]:
    entries = api.tree(commit, f"commit {commit}")
    walked: list[str] = []
    for seg in [s for s in rel_dir.split("/") if s]:
        walked.append(seg)
        match = next((e for e in entries if e.get("path") == seg), None)
        if match is None:
            return {}
        if match.get("type") != "tree":
            unsafe.append("/".join(walked))
            return {}
        entries = api.tree(match["sha"], "/".join(walked))

    found: dict[str, str] = {}
    for entry in entries:
        full = f"{rel_dir}/{entry.get('path', '')}"
        if entry.get("type") == "tree":
            found[full] = entry["sha"]
        elif entry.get("mode") == "120000" or entry.get("type") == "commit":
            unsafe.append(full)
    return found


def build_snapshot(
    api: Api,
    number: int,
    specs_dir: str,
    approver: str | None,
    record_author: str,
    caps: dict,
    specify_dir: str = ".specify",
) -> dict:
    try:
        pull = api.get(f"repos/{api.repo}/pulls/{number}", dict)
    except LookupError as exc:
        raise Failure(f"pull request #{number} was not found in {api.repo}.") from exc
    try:
        base_sha = pull["base"]["sha"]
        base_ref = pull["base"]["ref"]
        head_sha = pull["head"]["sha"]
        changed_count = int(pull["changed_files"])
        labels = [lbl["name"] for lbl in pull["labels"]]
    except (KeyError, TypeError, ValueError) as exc:
        raise Failure(f"PR #{number} missing {exc}.") from exc

    if base_sha == head_sha:
        merge_base_sha = base_sha
    else:
        compare_data = api.get(
            f"repos/{api.repo}/compare/{urllib.parse.quote(base_sha, safe='')}...{urllib.parse.quote(head_sha, safe='')}",
            dict,
        )
        merge_base_sha = (compare_data.get("merge_base_commit") or {}).get("sha") or ""
        if not COMMIT_RE.match(merge_base_sha):
            raise Failure(
                f"PR #{number} compare payload missing valid merge_base_commit SHA."
            )

    files = api.pages(f"repos/{api.repo}/pulls/{number}/files", caps["max_files"])
    changed: list[str] = []
    for item in files:
        changed.append(item["filename"])
        if item.get("previous_filename"):
            changed.append(item["previous_filename"])
    if len(files) < changed_count:
        raise Failure(
            f"PR #{number} lists {len(files)} of {changed_count} changed files; refusing partial snapshot."
        )

    unsafe: list[str] = []
    base_dirs = snapshot_tree_dir(api, base_sha, specs_dir, unsafe)
    head_dirs = snapshot_tree_dir(api, head_sha, specs_dir, unsafe)
    specify_sha = _walk_tree_sha(api, head_sha, specify_dir, unsafe)
    if specify_sha:
        for entry in api.tree(specify_sha, specify_dir, recursive=True):
            if entry.get("type") == "tree":
                continue
            if entry.get("type") != "blob" or entry.get("mode") not in REGULAR_MODES:
                unsafe.append(f"{specify_dir}/{entry.get('path', '')}")
    feature_set = set(feature_names(changed, specs_dir))
    prefix_specs = f"{specs_dir}/"
    seen_non_feature: set[str] = set()
    for path in changed:
        if not path.startswith(prefix_specs):
            continue
        child = path[len(prefix_specs) :].split("/", 1)[0]
        c_path = f"{specs_dir}/{child}"
        if child and child not in feature_set and c_path in head_dirs and c_path not in seen_non_feature:
            seen_non_feature.add(c_path)
            for entry in api.tree(head_dirs[c_path], c_path, recursive=True):
                if entry.get("type") == "tree":
                    continue
                if entry.get("type") != "blob" or entry.get("mode") not in REGULAR_MODES:
                    unsafe.append(f"{c_path}/{entry.get('path', '')}")
    head_blobs: dict[str, str] = {}
    base_blobs: dict[str, str] = {}
    texts: dict[str, str] = {}
    total_bytes = 0

    for name in feature_names(changed, specs_dir):
        f_path = f"{specs_dir}/{name}"
        if f_path in base_dirs:
            for entry in api.tree(base_dirs[f_path], f_path, recursive=True):
                full = f"{f_path}/{entry['path']}"
                if entry.get("type") == "tree":
                    continue
                if entry.get("type") != "blob" or entry.get("mode") not in REGULAR_MODES:
                    unsafe.append(full)
                    continue
                base_blobs[full] = entry["sha"]
        if f_path not in head_dirs:
            continue
        for entry in api.tree(head_dirs[f_path], f_path, recursive=True):
            full = f"{f_path}/{entry['path']}"
            if entry.get("type") == "tree":
                continue
            if entry.get("type") != "blob" or entry.get("mode") not in REGULAR_MODES:
                unsafe.append(full)
                continue
            head_blobs[full] = entry["sha"]
            if entry["path"] not in DOCS:
                continue
            size = int(entry.get("size", 0))
            if size > caps["max_file_bytes"] or total_bytes + size > caps["max_total_bytes"]:
                raise Failure(f"{full} ({size} bytes) exceeds size cap.")
            blob_data = api.get(
                f"repos/{api.repo}/git/blobs/{urllib.parse.quote(entry['sha'], safe='')}",
                dict,
            )
            try:
                texts[full] = base64.b64decode(blob_data["content"]).decode("utf-8")
            except (KeyError, binascii.Error, UnicodeDecodeError) as exc:
                raise Failure(f"{full} failed UTF-8 decoding: {exc}") from exc
            total_bytes += size

    records: list[dict] = []
    for comment in api.pages(f"repos/{api.repo}/issues/{number}/comments", 1000):
        author = (comment.get("user") or {}).get("login")
        if author != record_author:
            continue
        body = comment.get("body") or ""
        if not body.startswith(RECORD_MARKER):
            continue
        parsed = parse_record(body)
        if parsed is None:
            raise Failure(
                f"malformed approval record comment {comment.get('id')} from {record_author}."
            )
        records.append({"id": comment["id"], **parsed})
    records.sort(key=lambda r: r["id"])

    events: list[dict] = []
    for raw_ev in api.pages(f"repos/{api.repo}/issues/{number}/events", 1000):
        ev_name = raw_ev.get("event")
        if ev_name not in ("labeled", "unlabeled"):
            continue
        lbl = (raw_ev.get("label") or {}).get("name")
        if lbl not in (APPROVED, PENDING):
            continue
        events.append(
            {
                "id": raw_ev.get("id"),
                "event": ev_name,
                "label": lbl,
                "actor": (raw_ev.get("actor") or {}).get("login") or "",
            }
        )

    approver_doc = None
    if approver:
        try:
            perm_data = api.get(
                f"repos/{api.repo}/collaborators/{urllib.parse.quote(approver, safe='')}/permission",
                dict,
            )
            permission = perm_data.get("permission", "none")
        except LookupError:
            permission = "none"
        approver_doc = {"login": approver, "permission": permission}

    return {
        "schema": SNAPSHOT_SCHEMA,
        "repo": api.repo,
        "pull_request": number,
        "specs_dir": specs_dir,
        "changed_paths": sorted(set(changed)),
        "unsafe_entries": sorted(set(unsafe)),
        "base": {
            "sha": base_sha,
            "ref": base_ref,
            "merge_base": merge_base_sha,
            "dir_shas": base_dirs,
            "blobs": base_blobs,
        },
        "head": {
            "sha": head_sha,
            "dir_shas": head_dirs,
            "blobs": head_blobs,
            "files": texts,
        },
        "request": {
            "labels": labels,
            "records": records,
            "events": events,
            "approver": approver_doc,
        },
    }


# --- CLI helpers & commands ----------------------------------------------


def emit(data: dict, args: argparse.Namespace, summary_fn) -> None:
    text = json.dumps(data, indent=2, sort_keys=True)
    if getattr(args, "output", None):
        Path(args.output).write_text(text + "\n", encoding="utf-8")
        print(
            json.dumps(
                {"output": args.output, **summary_fn(data)}, indent=2, sort_keys=True
            )
        )
    elif getattr(args, "full", False) or len(text) <= OUTPUT_LIMIT:
        print(text)
    else:
        note = (
            f"output is {len(text)} characters; pass --full to print all "
            "or --output FILE to write it"
        )
        print(json.dumps({"summary": note, **summary_fn(data)}, indent=2, sort_keys=True))


def status_summary(data: dict) -> dict:
    brief = [
        {
            "name": f["name"],
            "state": f["state"],
            "done": f["tasks"]["done"],
            "open": f["tasks"]["open"],
            "clarifications": f["clarifications"],
        }
        for f in data["features"]
    ]
    return {"base": data["base"], "head": data["head"], "features": brief}


def snapshot_summary(doc: dict) -> dict:
    return {
        "documents": len(doc["head"]["blobs"]),
        "texts": len(doc["head"]["files"]),
        "records": len(doc["request"]["records"]),
        "head": doc["head"]["sha"],
    }


def plain_summary(data: dict) -> dict:
    return {
        k: (v if not isinstance(v, (list, dict)) else f"{len(v)} item(s) omitted")
        for k, v in data.items()
    }


def source_from(
    args: argparse.Namespace, root: Path, specs_dir: str, specify_dir: str
):
    if args.snapshot and (args.base or args.head):
        raise Usage("--snapshot replaces --base/--head; pass one source.")
    if args.snapshot and getattr(args, "base_ref", None):
        raise Usage("--base-ref cannot be combined with --snapshot.")
    if args.snapshot:
        return SnapshotSource(Path(args.snapshot), specs_dir)
    if not (args.base and args.head):
        raise Usage(f"{args.command} needs --base with --head, or --snapshot.")
    return GitSource(
        root,
        args.base,
        args.head,
        specs_dir,
        specify_dir,
        base_ref=getattr(args, "base_ref", None),
    )


def read_utf8_file(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise Failure(f"{path} could not be read as UTF-8 text: {exc}") from exc


def cmd_snapshot(
    args: argparse.Namespace, root: Path, specs_dir: str, specify_dir: str
) -> int:
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if not token:
        raise Failure("snapshot requires GH_TOKEN or GITHUB_TOKEN.")
    api = Api(args.repo, args.api_url, token, args.max_calls)
    caps = {
        "max_files": args.max_files,
        "max_file_bytes": args.max_file_bytes,
        "max_total_bytes": args.max_total_bytes,
    }
    doc = build_snapshot(
        api,
        args.pr,
        specs_dir,
        args.approver,
        args.record_author,
        caps,
        specify_dir=specify_dir,
    )
    if doc.get("unsafe_entries"):
        raise Failure(
            f"unsafe non-regular entries detected: {', '.join(doc['unsafe_entries'])}"
        )
    emit(doc, args, snapshot_summary)
    return 0


def cmd_status(
    args: argparse.Namespace, root: Path, specs_dir: str, specify_dir: str
) -> int:
    source = source_from(args, root, specs_dir, specify_dir)
    data = {
        "base": source.base_sha,
        "head": source.head_sha,
        "features": touched_features(source, specs_dir),
    }
    emit(data, args, status_summary)
    return 0


def cmd_check(
    args: argparse.Namespace, root: Path, specs_dir: str, specify_dir: str
) -> int:
    if args.all and (args.base or args.head):
        raise Usage("check --all reads the working tree; omit --base/--head.")
    if not args.all and not (args.base and args.head):
        raise Usage("check needs --base with --head, or --all.")
    if args.all and args.draft:
        raise Usage("--draft applies only with --base/--head.")

    source = (
        None
        if args.all
        else GitSource(root, args.base, args.head, specs_dir, specify_dir)
    )
    warnings: list[str] = []
    errors: list[str] = []
    unfinished: list[str] = []
    allowed_spec_only: list[str] = []

    if source is None:
        check_working_tree(root, specs_dir, specify_dir)
        s_root = root / specs_dir
        const_path = root / specify_dir / CONSTITUTION_REL
        features: list[dict] = []
        if s_root.is_dir():
            for p in sorted(s_root.iterdir(), key=lambda x: x.name):
                if not p.is_dir():
                    continue
                if not FEATURE_NAME_RE.match(p.name):
                    if any((p / doc).is_file() for doc in DOCS):
                        errors.append(
                            f"{specs_dir}/{p.name}: Spec Kit document(s) inside invalid feature directory name "
                            "(expected NNN-<name> or YYYYMMDD-HHMMSS-<name>)"
                        )
                    continue
                sp = read_utf8_file(p / "spec.md") if (p / "spec.md").is_file() else None
                pl = read_utf8_file(p / "plan.md") if (p / "plan.md").is_file() else None
                tk = read_utf8_file(p / "tasks.md") if (p / "tasks.md").is_file() else None
                counts = task_counts(tk)
                clar = clarification_count(sp) + clarification_count(pl)
                features.append(
                    {
                        "name": p.name,
                        "path": f"{specs_dir}/{p.name}",
                        "state": "present",
                        "at_base": True,
                        "spec_present": sp is not None,
                        "plan_present": pl is not None,
                        "clarifications": clar,
                        "tasks": counts,
                    }
                )
                if args.strict_headings:
                    errors.extend(heading_problems(p.name, sp, pl, tk))
                elif pl is not None and not any(
                    ln.startswith(CONSTITUTION_CHECK_HEADING) for ln in non_fenced_lines(pl)
                ):
                    errors.append(
                        f"{p.name}/plan.md missing required `{CONSTITUTION_CHECK_HEADING}` section"
                    )
        if (root / specify_dir).exists() or features:
            if not const_path.is_file() or not read_utf8_file(const_path).strip():
                errors.append(
                    f"missing or empty `{specify_dir}/{CONSTITUTION_REL}`"
                )
        for feat in features:
            missing = [d for d, ok in (("spec.md", feat["spec_present"]), ("plan.md", feat["plan_present"])) if not ok]
            if missing:
                errors.append(f"{feat['name']}: missing required {', '.join(missing)}")
            if not args.ignore_clarifications and feat["clarifications"] > 0:
                errors.append(f"{feat['name']}: {feat['clarifications']} unresolved [NEEDS CLARIFICATION] marker(s)")
            if args.lifecycle == "cleanup":
                if args.shape == "split":
                    if feat["tasks"]["done"] > 0:
                        unfinished.append(feat["name"])
                    else:
                        allowed_spec_only.append(feat["name"])
                else:
                    unfinished.append(feat["name"])
            elif counts_incomplete(feat["tasks"]):
                if args.shape == "split" and feat["tasks"]["done"] == 0:
                    allowed_spec_only.append(feat["name"])
                else:
                    unfinished.append(feat["name"])
        data = {"base": None, "head": "working tree"}
    else:
        source.check_head_tree()
        features = touched_features(source, specs_dir)
        paths = source.changed_paths()
        errors.extend(_invalid_feature_dir_errors_git(source, specs_dir, paths))
        extra_features: list[dict] = []
        if args.shape == "split":
            extra_features, ref_errors = _resolve_split_features(
                source,
                specs_dir,
                features,
                list(args.feature or []),
                (args.head_ref or "").strip(),
                args.pr_body_env,
            )
            errors.extend(ref_errors)
        all_checked = [*features, *extra_features]
        errors.extend(
            feature_health_problems(
                all_checked,
                source,
                specs_dir,
                strict_headings=args.strict_headings,
                ignore_clarifications=args.ignore_clarifications,
            )
        )
        present_features = [f for f in all_checked if f["state"] == "present"]
        if args.lifecycle == "keep":
            for feat in all_checked:
                if feat["state"] == "removed":
                    errors.append(
                        f"{feat['name']}: feature directory removed under keep lifecycle; "
                        "retain snapshots (mark Superseded by: instead) or switch to --lifecycle cleanup"
                    )
        specify_changed = any(p.startswith(f"{specify_dir}/") for p in paths)
        if present_features or specify_changed:
            const_text = source.text(f"{specify_dir}/{CONSTITUTION_REL}")
            if const_text is None or not const_text.strip():
                errors.append(
                    f"missing or empty `{specify_dir}/{CONSTITUTION_REL}` on head"
                )
        spec_only = args.shape == "split" and bool(paths) and all(
            path.startswith(f"{specs_dir}/") for path in paths
        )
        for feat in present_features:
            if args.lifecycle == "cleanup":
                if spec_only and feat["tasks"]["done"] == 0:
                    allowed_spec_only.append(feat["name"])
                else:
                    unfinished.append(feat["name"])
            elif counts_incomplete(feat["tasks"]):
                if spec_only and feat["tasks"]["done"] == 0:
                    allowed_spec_only.append(feat["name"])
                else:
                    unfinished.append(feat["name"])
        data = {"base": source.base_sha, "head": source.head_sha}

    if errors:
        verdict = "invalid"
    elif args.draft:
        verdict = "draft-withheld"
        for name in unfinished:
            warnings.append(
                f"feature {name} still has active Spec Kit artifacts or open tasks on draft"
            )
    elif unfinished:
        verdict = "in-progress"
        for name in unfinished:
            msg = (
                f"feature {name} must fold durable truths and delete {specs_dir}/{name}/ before ready"
                if args.lifecycle == "cleanup"
                else f"feature {name} still has open or missing tasks before ready"
            )
            warnings.append(msg)
    else:
        verdict = "pass"

    for e in errors:
        print(f"error: {e}", file=sys.stderr)
    for w in warnings:
        print(f"warning: {w}", file=sys.stderr)
    data.update(
        lifecycle=args.lifecycle,
        shape=args.shape,
        verdict=verdict,
        draft=args.draft,
        errors=errors,
        unfinished=unfinished,
        split_spec_only=allowed_spec_only,
        warnings=warnings,
    )
    emit(data, args, plain_summary)
    if verdict == "invalid":
        return 2
    return 0 if verdict == "pass" else 1


def counts_incomplete(counts: dict) -> bool:
    """Implementation is complete only when tasks.md exists with >= 1 task and 0 open."""
    return (not counts["present"]) or counts["total"] == 0 or counts["open"] > 0


def _labels_from_args(
    args: argparse.Namespace, root: Path, specs_dir: str, specify_dir: str
) -> dict:
    source = source_from(args, root, specs_dir, specify_dir)
    if source.request is not None:
        if args.current is not None or args.records or args.events or args.permission:
            raise Usage(
                "--snapshot already carries labels, records, events, and permissions."
            )
        current = source.request["labels"]
        records = source.request["records"]
        events = source.request["events"]
        approver = source.request.get("approver") or {}
        permission = (
            approver.get("permission", "none")
            if approver.get("login") == args.approved_by
            else "none"
        )
    else:
        current = [lbl.strip() for lbl in (args.current or "").split(",") if lbl.strip()]
        records = []
        if args.records:
            try:
                raw_list = json.loads(Path(args.records).read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                raise Failure(f"cannot read {args.records}: {exc}") from exc
            if isinstance(raw_list, dict):
                raw_list = [raw_list]
            if not isinstance(raw_list, list):
                raise Failure(f"{args.records} must be a JSON record or list of records.")
            for item in raw_list:
                if item is None:
                    continue
                fields = valid_record(item)
                if fields is None:
                    raise Failure(f"invalid record entry inside {args.records}.")
                records.append({"id": item.get("id"), **fields})
        events = []
        if args.events:
            try:
                raw_events = json.loads(Path(args.events).read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                raise Failure(f"cannot read {args.events}: {exc}") from exc
            if not isinstance(raw_events, list):
                raise Failure(f"{args.events} must be a JSON list of events.")
            for item in raw_events:
                if not isinstance(item, dict):
                    raise Failure(f"invalid event entry inside {args.events}.")
            events = raw_events
        permission = args.permission or "none"

    new_event = None
    if args.approved_by:
        new_event = {
            "by": args.approved_by,
            "commit": args.approved_at,
            "id": args.approval_id,
            "permission": permission,
        }
    return decide_approval_labels(
        source,
        specs_dir,
        current,
        records,
        events,
        new_event,
        lifecycle=args.lifecycle,
        spec_only=args.spec_only,
        include_skipped=args.include_skipped,
        record_author=args.record_author,
    )


def cmd_labels(
    args: argparse.Namespace, root: Path, specs_dir: str, specify_dir: str
) -> int:
    plan = _labels_from_args(args, root, specs_dir, specify_dir)
    emit(plan, args, plain_summary)
    return 0


def cmd_approval(
    args: argparse.Namespace, root: Path, specs_dir: str, specify_dir: str
) -> int:
    if not args.snapshot and not (args.repo and args.pr):
        raise Usage("approval needs --snapshot or (--repo and --pr).")
    if args.snapshot:
        source = SnapshotSource(Path(args.snapshot), specs_dir)
    else:
        token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
        if not token:
            raise Failure("approval without --snapshot requires GH_TOKEN or GITHUB_TOKEN.")
        api = Api(args.repo, args.api_url, token, MAX_CALLS)
        doc = build_snapshot(
            api,
            args.pr,
            specs_dir,
            None,
            args.record_author,
            {
                "max_files": MAX_FILES,
                "max_file_bytes": MAX_FILE_BYTES,
                "max_total_bytes": MAX_TOTAL_BYTES,
            },
            specify_dir=specify_dir,
        )
        if doc.get("unsafe_entries"):
            raise Failure(
                f"unsafe non-regular entries detected: {', '.join(doc['unsafe_entries'])}"
            )
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".json") as tf:
            json.dump(doc, tf)
            tf.flush()
            source = SnapshotSource(Path(tf.name), specs_dir)
    plan = decide_approval_labels(
        source,
        specs_dir,
        source.request["labels"],
        source.request["records"],
        source.request["events"],
        None,
        lifecycle=args.lifecycle,
        spec_only=args.spec_only,
        include_skipped=args.include_skipped,
        record_author=args.record_author,
    )
    emit(plan, args, plain_summary)
    return 0 if plan["state"] == APPROVED else 1


# --- parser & entrypoint -------------------------------------------------


def checked(pattern: re.Pattern, what: str):
    def parse(value: str) -> str:
        if not pattern.match(value):
            raise argparse.ArgumentTypeError(f"{value!r} is not {what}")
        return value

    return parse


def positive(value: str) -> int:
    if not value.isdigit() or int(value) <= 0:
        raise argparse.ArgumentTypeError(f"{value!r} is not a positive integer")
    return int(value)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="spec_kit_features.py",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        description=(
            "Validate Spec Kit snapshots, gate readiness, and compute Tier 2 CI labels."
        ),
        epilog=(
            "examples:\n"
            "  python3 scripts/spec_kit_features.py status --base origin/main --head HEAD\n"
            "  python3 scripts/spec_kit_features.py check --base origin/main --head HEAD --lifecycle cleanup --shape combined\n"
            "  python3 scripts/spec_kit_features.py labels --snapshot snap.json --lifecycle cleanup"
        ),
    )
    parser.add_argument("--root", default=".", help="repository root (default: .)")
    parser.add_argument(
        "--specs-dir",
        default="specs",
        help="relative Spec Kit features directory (default: specs)",
    )
    parser.add_argument(
        "--specify-dir",
        default=".specify",
        help="relative Spec Kit metadata directory (default: .specify)",
    )
    sub = parser.add_subparsers(dest="command", metavar="<command>")

    def add_output(p: argparse.ArgumentParser) -> None:
        p.add_argument("--full", action="store_true", help="print full JSON output")
        p.add_argument("--output", metavar="FILE", help="write full JSON to FILE")

    def add_source(p: argparse.ArgumentParser) -> None:
        p.add_argument("--base", help="base ref for git plumbing (with --head)")
        p.add_argument("--head", help="head ref for git plumbing (with --base)")
        p.add_argument(
            "--base-ref",
            type=checked(BASE_REF_RE, "target branch name"),
            help="target branch name bound to approval records (with --base/--head)",
        )
        p.add_argument("--snapshot", metavar="FILE", help="REST snapshot JSON file")

    p_status = sub.add_parser("status", help="inspect touched Spec Kit features and tasks")
    add_source(p_status)
    add_output(p_status)
    p_status.set_defaults(func=cmd_status)

    p_check = sub.add_parser("check", help="validate feature docs and task completion")
    p_check.add_argument("--base", help="base ref (with --head)")
    p_check.add_argument("--head", help="head ref (with --base)")
    p_check.add_argument("--all", action="store_true", help="check working tree")
    p_check.add_argument(
        "--lifecycle",
        choices=("cleanup", "keep"),
        default="cleanup",
        help="post-converge feature lifecycle: cleanup (delete before merge) or keep snapshots (default: cleanup)",
    )
    p_check.add_argument(
        "--shape",
        choices=("combined", "split"),
        default="combined",
        help="PR workflow shape (default: combined)",
    )
    p_check.add_argument(
        "--draft",
        action="store_true",
        help="withhold pass verdict on draft PRs",
    )
    p_check.add_argument(
        "--strict-headings",
        action="store_true",
        help="enforce Spec Kit template headings on spec.md, plan.md, and tasks.md",
    )
    p_check.add_argument(
        "--ignore-clarifications",
        action="store_true",
        help="do not fail on [NEEDS CLARIFICATION] markers",
    )
    p_check.add_argument(
        "--feature",
        action="append",
        help="explicit feature directory under specs/ to gate in split mode (repeatable)",
    )
    p_check.add_argument(
        "--head-ref",
        help="PR source branch name used in split code-only PRs when matching an active feature",
    )
    p_check.add_argument(
        "--pr-body-env",
        type=checked(re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$"), "environment variable name"),
        help="environment variable holding untrusted PR body text for Spec-Feature lookup",
    )
    add_output(p_check)
    p_check.set_defaults(func=cmd_check)

    p_snap = sub.add_parser(
        "snapshot", help="collect GitHub PR state via REST without checking out PR code"
    )
    p_snap.add_argument(
        "--repo", required=True, type=checked(SAFE_REPO_RE, "OWNER/NAME")
    )
    p_snap.add_argument("--pr", required=True, type=positive)
    p_snap.add_argument("--approver", type=checked(LOGIN_RE, "GitHub login"))
    p_snap.add_argument("--record-author", default=DEFAULT_RECORD_AUTHOR)
    p_snap.add_argument(
        "--api-url", default=os.environ.get("GITHUB_API_URL", "https://api.github.com")
    )
    p_snap.add_argument("--max-files", type=positive, default=MAX_FILES)
    p_snap.add_argument("--max-file-bytes", type=positive, default=MAX_FILE_BYTES)
    p_snap.add_argument("--max-total-bytes", type=positive, default=MAX_TOTAL_BYTES)
    p_snap.add_argument("--max-calls", type=positive, default=MAX_CALLS)
    add_output(p_snap)
    p_snap.set_defaults(func=cmd_snapshot)

    p_lbl = sub.add_parser(
        "labels", help="plan Tier 2 Spec Kit approval label transitions"
    )
    add_source(p_lbl)
    p_lbl.add_argument("--current", help="comma-separated current labels (git source)")
    p_lbl.add_argument("--records", metavar="FILE", help="JSON list of bot records")
    p_lbl.add_argument("--events", metavar="FILE", help="JSON list of label events")
    p_lbl.add_argument("--permission", help="approver permission level (git source)")
    p_lbl.add_argument("--approved-by", type=checked(LOGIN_RE, "account login"))
    p_lbl.add_argument("--approved-at", type=checked(COMMIT_RE, "40-char commit sha"))
    p_lbl.add_argument("--approval-id", type=checked(EVENT_RE, "label event id"))
    p_lbl.add_argument("--record-author", default=DEFAULT_RECORD_AUTHOR)
    p_lbl.add_argument(
        "--lifecycle",
        choices=("cleanup", "keep"),
        default="cleanup",
        help="post-converge feature lifecycle (default: cleanup)",
    )
    p_lbl.add_argument(
        "--spec-only",
        action="store_true",
        help="lock only spec.md (excluding plan.md, data-model.md, and contracts/)",
    )
    p_lbl.add_argument(
        "--include-skipped",
        action="store_true",
        help="emit spec:skipped when no Spec Kit feature is present",
    )
    add_output(p_lbl)
    p_lbl.set_defaults(func=cmd_labels)

    p_app = sub.add_parser(
        "approval", help="read-only check of Tier 2 approval standing for a PR"
    )
    p_app.add_argument("--snapshot", metavar="FILE", help="existing snapshot JSON")
    p_app.add_argument("--repo", type=checked(SAFE_REPO_RE, "OWNER/NAME"))
    p_app.add_argument("--pr", type=positive)
    p_app.add_argument("--record-author", default=DEFAULT_RECORD_AUTHOR)
    p_app.add_argument(
        "--api-url", default=os.environ.get("GITHUB_API_URL", "https://api.github.com")
    )
    p_app.add_argument(
        "--lifecycle",
        choices=("cleanup", "keep"),
        default="cleanup",
    )
    p_app.add_argument("--spec-only", action="store_true")
    p_app.add_argument("--include-skipped", action="store_true")
    add_output(p_app)
    p_app.set_defaults(func=cmd_approval)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command is None:
        parser.print_help(sys.stderr)
        return 2
    try:
        root = Path(args.root).resolve()
        specs_dir = clean_rel_dir(args.specs_dir, "--specs-dir")
        specify_dir = clean_rel_dir(args.specify_dir, "--specify-dir")
        return args.func(args, root, specs_dir, specify_dir)
    except Usage as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    except Failure as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1 if args.command != "check" else 2


if __name__ == "__main__":
    sys.exit(main())
