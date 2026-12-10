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
# Configured Metadata (aligned with scripts/validate_db.py & docs/AUTHORING_GUIDE.md)
# ---------------------------------------------------------------------------

SCHEMA_VERSION = 2
MANIFEST_VERSION = "3.4.0"
PHASE1_TARGET_PER_MODE = 50
TARGET_PER_MODE = 500

MODES_META: list[dict[str, str]] = [
    {
        "id": "mc",
        "name": "Multiple Choice",
        "nameVi": "Trắc nghiệm",
        "description": "Choose the single best American English option for the blank.",
    },
    {
        "id": "order",
        "name": "Sentence Order",
        "nameVi": "Sắp xếp câu",
        "description": "Arrange single-word tokens into a natural American English sentence.",
    },
    {
        "id": "fill",
        "name": "Fill in the Blank",
        "nameVi": "Điền vào chỗ trống",
        "description": "Type the correct form using the provided cue.",
    },
    {
        "id": "error",
        "name": "Error Identification",
        "nameVi": "Tìm và sửa lỗi sai",
        "description": "Spot the single erroneous slot [A]–[D] and learn the fix.",
    },
]

CATEGORIES_META: list[dict[str, str]] = [
    {"id": "tenses", "name": "Verb Tenses", "nameVi": "Các thì động từ"},
    {"id": "clauses", "name": "Conditionals & Wishes", "nameVi": "Câu điều kiện & Câu ước"},
    {"id": "structures", "name": "Core Structures", "nameVi": "Cấu trúc trọng tâm"},
    {"id": "modifiers", "name": "Comparisons & Possessives", "nameVi": "So sánh & Sở hữu"},
    {"id": "vocabulary", "name": "Word Forms", "nameVi": "Từ loại"},
]

CONTEXTS_META: list[dict[str, str]] = [
    {"id": "daily_life", "name": "Daily Life & Routines", "nameVi": "Đời sống hằng ngày"},
    {"id": "family_friends", "name": "Family & Friends", "nameVi": "Gia đình & Bạn bè"},
    {"id": "food_cafe", "name": "Food & Coffee Shops", "nameVi": "Ẩm thực & Quán cà phê"},
    {"id": "work_online", "name": "Work & Online Meetings", "nameVi": "Công việc & Họp online"},
    {"id": "study_campus", "name": "Study & Campus", "nameVi": "Học tập & Giảng đường"},
    {"id": "travel_airport", "name": "Travel & Airports", "nameVi": "Du lịch & Sân bay"},
    {"id": "shopping", "name": "Shopping & Errands", "nameVi": "Mua sắm & Giao dịch"},
    {"id": "health_sports", "name": "Health & Sports", "nameVi": "Sức khỏe & Thể thao"},
    {"id": "weather_weekend", "name": "Weather & Weekends", "nameVi": "Thời tiết & Cuối tuần"},
    {"id": "entertainment", "name": "Entertainment & Media", "nameVi": "Giải trí & Truyền thông"},
]

TOPICS_META: list[dict[str, str]] = [
    {
        "id": "present_simple",
        "name": "Present Simple",
        "nameVi": "Hiện tại đơn",
        "category": "tenses",
        "level": "A1",
        "prefix": "ps",
    },
    {
        "id": "past_simple",
        "name": "Past Simple",
        "nameVi": "Quá khứ đơn",
        "category": "tenses",
        "level": "A1",
        "prefix": "pas",
    },
    {
        "id": "future_simple",
        "name": "Future Simple",
        "nameVi": "Tương lai đơn",
        "category": "tenses",
        "level": "A1-A2",
        "prefix": "fs",
    },
    {
        "id": "present_cont",
        "name": "Present Continuous",
        "nameVi": "Hiện tại tiếp diễn",
        "category": "tenses",
        "level": "A1",
        "prefix": "pc",
    },
    {
        "id": "past_cont",
        "name": "Past Continuous",
        "nameVi": "Quá khứ tiếp diễn",
        "category": "tenses",
        "level": "A2",
        "prefix": "pac",
    },
    {
        "id": "future_cont",
        "name": "Future Continuous",
        "nameVi": "Tương lai tiếp diễn",
        "category": "tenses",
        "level": "B1",
        "prefix": "fc",
    },
    {
        "id": "present_perf",
        "name": "Present Perfect",
        "nameVi": "Hiện tại hoàn thành",
        "category": "tenses",
        "level": "A2",
        "prefix": "pp",
    },
    {
        "id": "past_perf",
        "name": "Past Perfect",
        "nameVi": "Quá khứ hoàn thành",
        "category": "tenses",
        "level": "B1",
        "prefix": "pap",
    },
    {
        "id": "future_perf",
        "name": "Future Perfect",
        "nameVi": "Tương lai hoàn thành",
        "category": "tenses",
        "level": "B1",
        "prefix": "fp",
    },
    {
        "id": "present_perf_cont",
        "name": "Present Perfect Continuous",
        "nameVi": "Hiện tại hoàn thành tiếp diễn",
        "category": "tenses",
        "level": "B1",
        "prefix": "ppc",
    },
    {
        "id": "past_perf_cont",
        "name": "Past Perfect Continuous",
        "nameVi": "Quá khứ hoàn thành tiếp diễn",
        "category": "tenses",
        "level": "B1",
        "prefix": "papc",
    },
    {
        "id": "future_perf_cont",
        "name": "Future Perfect Continuous",
        "nameVi": "Tương lai hoàn thành tiếp diễn",
        "category": "tenses",
        "level": "B1",
        "prefix": "fpc",
    },
    {
        "id": "cond_3",
        "name": "Conditional Type 3",
        "nameVi": "Câu điều kiện loại 3",
        "category": "clauses",
        "level": "B1",
        "prefix": "c3",
    },
    {
        "id": "wish",
        "name": "Wish Sentences",
        "nameVi": "Câu ước với Wish",
        "category": "clauses",
        "level": "A2-B1",
        "prefix": "wsh",
    },
    {
        "id": "passive",
        "name": "Passive Voice",
        "nameVi": "Câu bị động",
        "category": "structures",
        "level": "A2-B1",
        "prefix": "pasv",
    },
    {
        "id": "modal_verbs",
        "name": "Modal Verbs",
        "nameVi": "Động từ khuyết thiếu",
        "category": "structures",
        "level": "A1-A2",
        "prefix": "mod",
    },
    {
        "id": "comp_adj",
        "name": "Comparative Adjectives",
        "nameVi": "So sánh hơn",
        "category": "modifiers",
        "level": "A1-A2",
        "prefix": "cmp",
    },
    {
        "id": "sup_adj",
        "name": "Superlative Adjectives",
        "nameVi": "So sánh nhất",
        "category": "modifiers",
        "level": "A1-A2",
        "prefix": "sup",
    },
    {
        "id": "possessive",
        "name": "Possessive Case",
        "nameVi": "Sở hữu cách & Đại từ sở hữu",
        "category": "modifiers",
        "level": "A1",
        "prefix": "pos",
    },
    {
        "id": "word_type",
        "name": "Word Type",
        "nameVi": "Từ loại",
        "category": "vocabulary",
        "level": "A2-B1",
        "prefix": "wt",
    },
]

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
                    "phase1Target": PHASE1_TARGET_PER_MODE,
                    "targetCount": TARGET_PER_MODE,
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
                "available": True,
                "count": cnt,
                "phase1Target": PHASE1_TARGET_PER_MODE,
                "targetCount": TARGET_PER_MODE,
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
                "count": topic_total,
                "coreCount": topic_core_total,
                "phase1Target": PHASE1_TARGET_PER_MODE * len(MODE_IDS),
                "targetCount": TARGET_PER_MODE * len(MODE_IDS),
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
        "phase1Target": PHASE1_TARGET_PER_MODE,
        "targetPerMode": TARGET_PER_MODE,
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
