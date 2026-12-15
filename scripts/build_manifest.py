#!/usr/bin/env python3
"""
Be Heard Grammar Question Bank (v2) — Manifest Builder.

Scans data/topics/<topic>/<mode>.json and generates
data/manifest.json for lazy-loaded GitHub Pages hosting.
Gracefully skips missing topic files during partial authoring waves unless
--require-all is specified.

Usage examples:
  python3 scripts/build_manifest.py
  python3 scripts/build_manifest.py --require-all
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Configured Metadata loaded from scripts/topics_registry.json
# ---------------------------------------------------------------------------

REGISTRY_PATH = Path(__file__).resolve().parent / "topics_registry.json"


def load_registry(registry_path: Path = REGISTRY_PATH) -> dict[str, Any]:
    if not registry_path.is_file():
        raise FileNotFoundError(f"Missing topics registry: {registry_path}")
    reg = json.loads(registry_path.read_text(encoding="utf-8"))
    if not isinstance(reg, dict) or not isinstance(reg.get("topics"), list):
        raise ValueError(f"Invalid topics registry format in {registry_path}")
    seen_ids: set[str] = set()
    seen_prefixes: set[str] = set()
    for t in reg["topics"]:
        tid = t.get("id")
        pref = t.get("prefix")
        if not isinstance(tid, str) or not tid:
            raise ValueError(f"Invalid topic id in registry: {t!r}")
        if not isinstance(pref, str) or not pref:
            raise ValueError(f"Invalid topic prefix in registry for {tid!r}")
        if tid in seen_ids:
            raise ValueError(f"Duplicate topic id in registry: {tid!r}")
        if pref in seen_prefixes:
            raise ValueError(f"Duplicate topic prefix in registry: {pref!r}")
        seen_ids.add(tid)
        seen_prefixes.add(pref)
    return reg


_REGISTRY = load_registry()
SCHEMA_VERSION = int(_REGISTRY.get("schemaVersion", 2))
MANIFEST_VERSION = str(_REGISTRY.get("manifestVersion", "3.4.0"))
MODES_META: list[dict[str, str]] = list(_REGISTRY["modes"])
CATEGORIES_META: list[dict[str, str]] = list(_REGISTRY["categories"])
CONTEXTS_META: list[dict[str, str]] = list(_REGISTRY["contexts"])
TOPICS_META: list[dict[str, Any]] = list(_REGISTRY["topics"])

DIFFICULTY_ORDER = ("easy", "medium", "hard")
CONTEXT_IDS = [c["id"] for c in CONTEXTS_META]
MODE_IDS = [m["id"] for m in MODES_META]

RE_DIALOGUE_A = re.compile(r"(?m)^\s*A:\s*\S")
RE_DIALOGUE_B = re.compile(r"(?m)^\s*B:\s*\S")


def is_mini_dialogue(item: dict[str, Any]) -> bool:
    q = item.get("q")
    return isinstance(q, str) and "\n" in q and bool(RE_DIALOGUE_A.search(q)) and bool(RE_DIALOGUE_B.search(q))


def ordered_counts(counter: Counter[str], keys: list[str] | tuple[str, ...]) -> dict[str, int]:
    return {k: int(counter.get(k, 0)) for k in keys}


CORE_SOURCES = frozenset({"curated", "manual"})


def build_manifest(
    data_dir: Path,
    *,
    require_all: bool = False,
    quiet: bool = False,
) -> tuple[dict[str, Any], list[str], list[str]]:
    topics_dir = data_dir / "topics"
    missing_files: list[str] = []
    errors: list[str] = []
    topic_entries: list[dict[str, Any]] = []
    total_questions = 0
    total_core_questions = 0

    for tmeta in TOPICS_META:
        tid = tmeta["id"]
        topic_diff: Counter[str] = Counter()
        topic_ctx: Counter[str] = Counter()
        topic_src: Counter[str] = Counter()
        topic_subskills: set[str] = set()
        topic_total = 0
        topic_core_total = 0
        topic_dialogues = 0
        topic_tips = 0
        modes_out: dict[str, dict[str, Any]] = {}

        for mid in MODE_IDS:
            fpath = topics_dir / tid / f"{mid}.json"
            rel_path = f"data/topics/{tid}/{mid}.json"

            if not fpath.is_file():
                missing_files.append(rel_path)
                modes_out[mid] = {
                    "file": rel_path,
                    "available": False,
                    "count": 0,
                    "difficulties": ordered_counts(Counter(), DIFFICULTY_ORDER),
                    "contexts": {},
                    "subskills": [],
                    "sources": {"curated": 0, "authored": 0, "manual": 0},
                    "miniDialogues": 0,
                    "tips": 0,
                    "core": {
                        "count": 0,
                        "difficulties": ordered_counts(Counter(), DIFFICULTY_ORDER),
                        "contexts": {},
                        "miniDialogues": 0,
                    },
                }
                continue

            try:
                payload = json.loads(fpath.read_text(encoding="utf-8"))
            except Exception as exc:
                errors.append(f"Failed to parse {rel_path}: {exc}")
                continue

            if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
                errors.append(f"Invalid wrapper structure in {rel_path}")
                continue

            items: list[dict[str, Any]] = payload["items"]
            mdiff: Counter[str] = Counter()
            mctx: Counter[str] = Counter()
            msrc: Counter[str] = Counter()
            msub: set[str] = set()
            mdlg = 0
            mtip = 0
            mcore_cnt = 0
            mcore_diff: Counter[str] = Counter()
            mcore_ctx: Counter[str] = Counter()
            mcore_dlg = 0

            for it in items:
                if not isinstance(it, dict):
                    continue
                d = it.get("difficulty")
                c = it.get("context")
                s = it.get("source")
                is_core = isinstance(s, str) and s in CORE_SOURCES
                is_dlg = is_mini_dialogue(it)

                if isinstance(d, str) and d in DIFFICULTY_ORDER:
                    mdiff[d] += 1
                    topic_diff[d] += 1
                    if is_core:
                        mcore_diff[d] += 1
                if isinstance(c, str) and c:
                    mctx[c] += 1
                    topic_ctx[c] += 1
                    if is_core:
                        mcore_ctx[c] += 1
                if s == "generated":
                    errors.append(f"Forbidden source='generated' found in {rel_path} (id={it.get('id')})")
                elif isinstance(s, str) and s:
                    msrc[s] += 1
                    topic_src[s] += 1
                if is_core:
                    mcore_cnt += 1
                sub = it.get("subskill")
                if isinstance(sub, str) and sub:
                    msub.add(sub)
                    topic_subskills.add(sub)
                if is_dlg:
                    mdlg += 1
                    topic_dialogues += 1
                    if is_core:
                        mcore_dlg += 1
                tip = it.get("tip")
                if isinstance(tip, str) and tip.strip():
                    mtip += 1
                    topic_tips += 1

            cnt = len(items)
            topic_total += cnt
            total_questions += cnt
            topic_core_total += mcore_cnt
            total_core_questions += mcore_cnt

            modes_out[mid] = {
                "file": rel_path,
                "available": cnt > 0,
                "count": cnt,
                "difficulties": ordered_counts(mdiff, DIFFICULTY_ORDER),
                "contexts": {k: int(mctx[k]) for k in CONTEXT_IDS if mctx.get(k, 0) > 0},
                "subskills": sorted(msub),
                "sources": {
                    "curated": int(msrc.get("curated", 0)),
                    "authored": int(msrc.get("authored", 0)),
                    "manual": int(msrc.get("manual", 0)),
                },
                "miniDialogues": mdlg,
                "tips": mtip,
                "core": {
                    "count": mcore_cnt,
                    "difficulties": ordered_counts(mcore_diff, DIFFICULTY_ORDER),
                    "contexts": {k: int(mcore_ctx[k]) for k in CONTEXT_IDS if mcore_ctx.get(k, 0) > 0},
                    "miniDialogues": mcore_dlg,
                },
            }

        topic_entries.append(
            {
                "id": tid,
                "name": tmeta["name"],
                "nameVi": tmeta["nameVi"],
                "category": tmeta["category"],
                "level": tmeta["level"],
                "prefix": tmeta["prefix"],
                "icon": tmeta.get("icon", "book-open"),
                "status": tmeta.get("status", "published"),
                "count": topic_total,
                "coreCount": topic_core_total,
                "difficulties": ordered_counts(topic_diff, DIFFICULTY_ORDER),
                "contexts": {k: int(topic_ctx[k]) for k in CONTEXT_IDS if topic_ctx.get(k, 0) > 0},
                "subskills": sorted(topic_subskills),
                "sources": {
                    "curated": int(topic_src.get("curated", 0)),
                    "authored": int(topic_src.get("authored", 0)),
                    "manual": int(topic_src.get("manual", 0)),
                },
                "miniDialogues": topic_dialogues,
                "tips": topic_tips,
                "modes": modes_out,
            }
        )

    if require_all and missing_files:
        errors.append(
            f"--require-all failed: {len(missing_files)} missing topic/mode file(s) "
            f"(first 5: {', '.join(missing_files[:5])})"
        )

    manifest: dict[str, Any] = {
        "schemaVersion": SCHEMA_VERSION,
        "version": MANIFEST_VERSION,
        "updatedAt": datetime.now(timezone.utc).date().isoformat(),
        "totalQuestions": total_questions,
        "coreQuestions": total_core_questions,
        "modes": MODES_META,
        "categories": CATEGORIES_META,
        "contexts": CONTEXTS_META,
        "topics": topic_entries,
    }

    if not quiet and missing_files and not require_all:
        print(
            f"Note: skipped {len(missing_files)}/{len(TOPICS_META) * len(MODE_IDS)} missing topic/mode file(s) "
            f"(partial wave mode; pass --require-all to enforce completeness)."
        )

    return manifest, missing_files, errors


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    default_data_dir = Path(__file__).resolve().parent.parent / "data"
    parser = argparse.ArgumentParser(
        description="Build data/manifest.json from data/topics/<topic>/<mode>.json."
    )
    parser.add_argument(
        "--require-all",
        action="store_true",
        help=f"Exit non-zero if any of the {len(TOPICS_META) * len(MODE_IDS)} topic/mode files is missing.",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=default_data_dir,
        help="Path to data directory (default: auto-detected).",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Override output manifest path (default: <data-dir>/manifest.json).",
    )
    parser.add_argument("--quiet", action="store_true", help="Suppress informational output.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    data_dir: Path = args.data_dir.resolve()
    out_path: Path = (args.output if args.output is not None else data_dir / "manifest.json").resolve()

    manifest, missing_files, errors = build_manifest(
        data_dir,
        require_all=args.require_all,
        quiet=args.quiet,
    )

    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if not args.quiet:
        present = len(TOPICS_META) * len(MODE_IDS) - len(missing_files)
        print(
            f"Wrote {out_path} | schemaVersion={manifest['schemaVersion']} | "
            f"version={manifest['version']} | files={present}/{len(TOPICS_META) * len(MODE_IDS)} | "
            f"totalQuestions={manifest['totalQuestions']}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
