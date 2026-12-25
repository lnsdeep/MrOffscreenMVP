"""Compact, deterministic browser JSON bundle exporter for GitHub Pages (`data/web/`)."""

from __future__ import annotations

import base64
import gzip
import hashlib
import json
import re
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pandas as pd

from mlbb_ds.config import ProjectPaths

MATRIX_SCALE = 10000
RATE_SCALE = 10000
PICK_SCALE = 100000
SCORE_SCALE = 100
ALLOWED_WEB_IMAGE_KINDS: tuple[str, ...] = ("head", "squarehead", "head_big", "portrait")

_FONT_TAG_RE = re.compile(r"</?font\b[^>]*>", re.IGNORECASE)
_STAT_TOKEN_MAP: dict[str, str] = {
    "<1005>": "Max HP",
    "<1020>": "Physical Attack",
    "<1030>": "Magic Power",
    "<1060>": "Physical Defense",
    "<1070>": "Magic Defense",
    "<1997>": "HP",
    "<1998>": "Lost HP",
    "<1999>": "Hybrid Defense",
}


def _format_skill_desc(raw: str) -> str:
    """Strip Moonton `<font>` markup and expand numeric stat tokens."""
    if not raw:
        return ""
    cleaned = _FONT_TAG_RE.sub("", raw)
    for token, label in _STAT_TOKEN_MAP.items():
        if token in cleaned:
            cleaned = cleaned.replace(token, label)
    cleaned = re.sub(r"[ \t]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


@dataclass(slots=True)
class WebExportReport:
    """Summary metrics and output artifact paths for ``mlbb-ds export-web``."""

    output_files: list[Path] = field(default_factory=list)
    boot_raw_bytes: int = 0
    boot_gzip_bytes: int = 0
    lazy_raw_bytes: int = 0
    lazy_gzip_bytes: int = 0
    hero_count: int = 0
    file_stats: dict[str, dict[str, Any]] = field(default_factory=dict)


def _read_table(base_dir: Path, name: str) -> pd.DataFrame:
    pq = base_dir / f"{name}.parquet"
    csv = base_dir / f"{name}.csv"
    if pq.exists():
        return pd.read_parquet(pq)
    if csv.exists():
        return pd.read_csv(csv)
    return pd.DataFrame()


def _read_json_if_exists(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else {}


def _clean_str(val: Any) -> str:
    if val is None or pd.isna(val):
        return ""
    return str(val).strip()


def _clean_int(val: Any, default: int = 0) -> int:
    if val is None or pd.isna(val):
        return default
    return int(round(float(val)))


def _clean_float(val: Any, default: float = 0.0) -> float:
    if val is None or pd.isna(val):
        return default
    return float(val)


def _split_pipe(val: Any) -> list[str]:
    text = _clean_str(val)
    if not text:
        return []
    return [part.strip() for part in text.split("|") if part.strip()]


def _quantize_int16(val: float, scale: int = MATRIX_SCALE) -> int:
    q = int(round(val * scale))
    return max(-32767, min(32767, q))


def _encode_json_bytes(payload: Any) -> bytes:
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def _gzip_size(raw: bytes) -> int:
    return len(gzip.compress(raw, compresslevel=9, mtime=0))


def _build_heroes_payload(
    paths: ProjectPaths,
    ordered_heroes: pd.DataFrame,
    images_df: pd.DataFrame,
) -> dict[str, dict[str, Any]]:
    images_by_hero: dict[int, dict[str, str]] = {}
    if not images_df.empty:
        for row in images_df.itertuples(index=False):
            hid_raw = getattr(row, "hero_id", None)
            if hid_raw is None or pd.isna(hid_raw):
                continue
            kind = _clean_str(getattr(row, "asset_kind", ""))
            if kind not in ALLOWED_WEB_IMAGE_KINDS:
                continue
            exists_raw = getattr(row, "exists_locally", False)
            exists_locally = bool(exists_raw) if not pd.isna(exists_raw) else False
            local_path = _clean_str(getattr(row, "local_path", "")).replace("\\", "/")
            if not exists_locally or not local_path:
                continue
            if not (paths.root / local_path).is_file():
                continue
            images_by_hero.setdefault(int(hid_raw), {})[kind] = local_path

    payload: dict[str, dict[str, Any]] = {}
    for row in ordered_heroes.itertuples(index=False):
        hid = int(row.hero_id)
        hero_imgs_raw = images_by_hero.get(hid, {})
        ordered_imgs = {
            kind: hero_imgs_raw[kind]
            for kind in ALLOWED_WEB_IMAGE_KINDS
            if kind in hero_imgs_raw
        }
        payload[str(hid)] = {
            "id": hid,
            "name": _clean_str(getattr(row, "name", "")) or f"hero_{hid}",
            "roles": _split_pipe(getattr(row, "roles", "")),
            "lanes": _split_pipe(getattr(row, "lanes", "")),
            "primary_lane": _clean_str(getattr(row, "primary_lane", "")),
            "speciality": _split_pipe(getattr(row, "speciality", "")),
            "difficulty": _clean_int(getattr(row, "difficulty", 0)),
            "ability": [
                _clean_int(getattr(row, "ability_durability", 0)),
                _clean_int(getattr(row, "ability_offense", 0)),
                _clean_int(getattr(row, "ability_control", 0)),
                _clean_int(getattr(row, "ability_difficulty", 0)),
            ],
            "skill_tags": _split_pipe(getattr(row, "skill_tags", "")),
            "head_url": _clean_str(getattr(row, "head_url", "")),
            "images": ordered_imgs,
        }
    return payload


def _sort_tier_group(grp: pd.DataFrame) -> pd.DataFrame:
    if "meta_rank" in grp.columns:
        return grp.sort_values(["meta_rank", "hero_id"], ascending=[True, True])
    return grp.sort_values(
        ["meta_score", "smoothed_win_rate", "hero_id"],
        ascending=[False, False, True],
    )


def _build_tier_lists_payload(
    tier_df: pd.DataFrame,
) -> tuple[dict[str, Any], int]:
    slices: dict[str, dict[str, list[Any]]] = {}
    if not tier_df.empty:
        for (rank_tier, days_window), grp in tier_df.groupby(
            ["rank_tier", "days_window"], sort=True
        ):
            ordered = _sort_tier_group(grp)
            key = f"{_clean_str(rank_tier)}:{int(days_window)}"
            slices[key] = {
                "hero_id": [int(x) for x in ordered["hero_id"].tolist()],
                "win_rate_i": [
                    int(round(_clean_float(x, 0.5) * RATE_SCALE))
                    for x in ordered["win_rate"].tolist()
                ],
                "pick_rate_i": [
                    int(round(_clean_float(x, 0.0) * PICK_SCALE))
                    for x in ordered["pick_rate"].tolist()
                ],
                "ban_rate_i": [
                    int(round(_clean_float(x, 0.0) * RATE_SCALE))
                    for x in ordered["ban_rate"].tolist()
                ],
                "smoothed_wr_i": [
                    int(round(_clean_float(x, 0.5) * RATE_SCALE))
                    for x in ordered["smoothed_win_rate"].tolist()
                ],
                "meta_score_i": [
                    int(round(_clean_float(x, 50.0) * SCORE_SCALE))
                    for x in ordered["meta_score"].tolist()
                ],
                "tier": [_clean_str(x) or "B" for x in ordered["tier"].tolist()],
            }

    payload = {
        "rate_scale": RATE_SCALE,
        "pick_scale": PICK_SCALE,
        "score_scale": SCORE_SCALE,
        "slices": slices,
    }
    return payload, len(tier_df)


def _build_matrices_payload(
    hero_ids: list[int],
    counter_df: pd.DataFrame,
    synergy_df: pd.DataFrame,
    subheroes_df: pd.DataFrame,
    matchups_df: pd.DataFrame,
    tier_df: pd.DataFrame,
) -> dict[str, Any]:
    n = len(hero_ids)
    id_to_idx = {hid: idx for idx, hid in enumerate(hero_ids)}

    counter_base = [0] * (n * n)
    synergy_base = [0] * (n * n)
    bit_bytes = (n * n + 7) // 8
    counter_bits = bytearray(bit_bytes)
    synergy_bits = bytearray(bit_bytes)

    if not counter_df.empty:
        for row in counter_df.itertuples(index=False):
            ia = id_to_idx.get(int(row.hero_id))
            ib = id_to_idx.get(int(row.opponent_id))
            if ia is None or ib is None or ia == ib:
                continue
            idx = ia * n + ib
            counter_base[idx] = _quantize_int16(_clean_float(row.counter_score), MATRIX_SCALE)
            if _clean_str(getattr(row, "source", "")) == "observed":
                counter_bits[idx >> 3] |= 1 << (idx & 7)

    if not synergy_df.empty:
        for row in synergy_df.itertuples(index=False):
            ia = id_to_idx.get(int(row.hero_id))
            ib = id_to_idx.get(int(row.ally_id))
            if ia is None or ib is None or ia == ib:
                continue
            idx = ia * n + ib
            synergy_base[idx] = _quantize_int16(_clean_float(row.synergy_score), MATRIX_SCALE)
            if _clean_str(getattr(row, "source", "")) == "observed":
                synergy_bits[idx >> 3] |= 1 << (idx & 7)

    slice_keys: set[tuple[str, int]] = set()
    for df in (tier_df, subheroes_df, matchups_df):
        if not df.empty and {"rank_tier", "days_window"}.issubset(df.columns):
            for r_tier, d_win in df[["rank_tier", "days_window"]].drop_duplicates().itertuples(
                index=False
            ):
                if pd.notna(r_tier) and pd.notna(d_win):
                    slice_keys.add((_clean_str(r_tier), int(d_win)))

    subheroes_by_slice: dict[tuple[str, int], pd.DataFrame] = {}
    if not subheroes_df.empty:
        for (r_tier, d_win), grp in subheroes_df.groupby(["rank_tier", "days_window"], sort=False):
            subheroes_by_slice[(_clean_str(r_tier), int(d_win))] = grp

    matchups_by_slice: dict[tuple[str, int], pd.DataFrame] = {}
    if not matchups_df.empty:
        for (r_tier, d_win), grp in matchups_df.groupby(["rank_tier", "days_window"], sort=False):
            matchups_by_slice[(_clean_str(r_tier), int(d_win))] = grp

    slice_overrides: dict[str, dict[str, dict[str, list[int]]]] = {}
    for rank_tier, days_window in sorted(slice_keys):
        c_map: dict[tuple[int, int], float] = {}
        s_map: dict[tuple[int, int], float] = {}

        sub_grp = subheroes_by_slice.get((rank_tier, days_window))
        if sub_grp is not None and not sub_grp.empty:
            for row in sub_grp.itertuples(index=False):
                lift = getattr(row, "increase_win_rate", None)
                if lift is None or pd.isna(lift):
                    continue
                ia = id_to_idx.get(int(row.hero_id))
                ib = id_to_idx.get(int(row.sub_hero_id))
                if ia is not None and ib is not None and ia != ib:
                    c_map[(ia, ib)] = float(lift)

        m_grp = matchups_by_slice.get((rank_tier, days_window))
        if m_grp is not None and not m_grp.empty:
            for row in m_grp.itertuples(index=False):
                lift = getattr(row, "increase_win_rate", None)
                if lift is None or pd.isna(lift):
                    continue
                ia = id_to_idx.get(int(row.hero_id))
                ib = id_to_idx.get(int(row.target_hero_id))
                if ia is None or ib is None or ia == ib:
                    continue
                rel = _clean_str(getattr(row, "relation_type", ""))
                val = float(lift)
                if "synergy" in rel:
                    s_map[(ia, ib)] = val
                    s_map.setdefault((ib, ia), val)
                else:
                    c_map[(ia, ib)] = val

        c_ia: list[int] = []
        c_ib: list[int] = []
        c_delta: list[int] = []
        for (ia, ib), val in sorted(c_map.items()):
            delta = _quantize_int16(val, MATRIX_SCALE) - counter_base[ia * n + ib]
            if delta != 0:
                c_ia.append(ia)
                c_ib.append(ib)
                c_delta.append(delta)

        s_ia: list[int] = []
        s_ib: list[int] = []
        s_delta: list[int] = []
        for (ia, ib), val in sorted(s_map.items()):
            delta = _quantize_int16(val, MATRIX_SCALE) - synergy_base[ia * n + ib]
            if delta != 0:
                s_ia.append(ia)
                s_ib.append(ib)
                s_delta.append(delta)

        slice_overrides[f"{rank_tier}:{days_window}"] = {
            "counter": {"ia": c_ia, "ib": c_ib, "delta": c_delta},
            "synergy": {"ia": s_ia, "ib": s_ib, "delta": s_delta},
        }

    return {
        "hero_ids": hero_ids,
        "scale": MATRIX_SCALE,
        "counter_base": counter_base,
        "synergy_base": synergy_base,
        "counter_observed_bits": base64.b64encode(bytes(counter_bits)).decode("ascii"),
        "synergy_observed_bits": base64.b64encode(bytes(synergy_bits)).decode("ascii"),
        "slice_overrides": slice_overrides,
    }


def _build_hero_details_payload(
    ordered_heroes: pd.DataFrame,
    skills_df: pd.DataFrame,
    relations_df: pd.DataFrame,
    combos_df: pd.DataFrame,
) -> dict[str, dict[str, Any]]:
    skills_by_hero: dict[int, list[dict[str, Any]]] = {}
    if not skills_df.empty:
        for row in skills_df.itertuples(index=False):
            hid_raw = getattr(row, "hero_id", None)
            if hid_raw is None or pd.isna(hid_raw):
                continue
            hid = int(float(hid_raw))
            skills_by_hero.setdefault(hid, []).append(
                {
                    "index": _clean_str(getattr(row, "skill_index", "")),
                    "name": _clean_str(getattr(row, "skill_name", "")),
                    "cd": _clean_str(getattr(row, "skill_cd", "")),
                    "cost": _clean_str(getattr(row, "skill_cost", "")),
                    "desc": _format_skill_desc(_clean_str(getattr(row, "skill_desc", ""))),
                    "icon_url": _clean_str(getattr(row, "skill_icon_url", "")),
                    "tags": _split_pipe(getattr(row, "tags", "")),
                }
            )

    relations_by_hero: dict[int, dict[str, list[dict[str, Any]]]] = {}
    if not relations_df.empty:
        for row in relations_df.itertuples(index=False):
            hid_raw = getattr(row, "hero_id", None)
            tgt_raw = getattr(row, "target_hero_id", None)
            if hid_raw is None or tgt_raw is None or pd.isna(hid_raw) or pd.isna(tgt_raw):
                continue
            hid = int(float(hid_raw))
            rel_type = _clean_str(getattr(row, "relation_type", ""))
            if rel_type not in ("strong", "weak", "assist"):
                continue
            bucket = relations_by_hero.setdefault(
                hid, {"strong": [], "weak": [], "assist": []}
            )
            bucket[rel_type].append(
                {
                    "target_id": int(float(tgt_raw)),
                    "desc": _clean_str(getattr(row, "description", "")),
                }
            )

    combos_by_hero: dict[int, list[dict[str, Any]]] = {}
    if not combos_df.empty:
        for row in combos_df.itertuples(index=False):
            hid_raw = getattr(row, "hero_id", None)
            if hid_raw is None or pd.isna(hid_raw) or str(hid_raw).strip() == "":
                continue
            hid = int(float(hid_raw))
            combos_by_hero.setdefault(hid, []).append(
                {
                    "combo_id": _clean_str(getattr(row, "combo_id", "")),
                    "title": _clean_str(getattr(row, "title", "")),
                    "desc": _clean_str(getattr(row, "desc", "")),
                    "skill_ids": _split_pipe(getattr(row, "skill_ids", "")),
                }
            )

    details: dict[str, dict[str, Any]] = {}
    for row in ordered_heroes.itertuples(index=False):
        hid = int(row.hero_id)
        rels = relations_by_hero.get(hid, {"strong": [], "weak": [], "assist": []})
        details[str(hid)] = {
            "story": _clean_str(getattr(row, "story", "")),
            "skills": skills_by_hero.get(hid, []),
            "relations": rels,
            "combos": combos_by_hero.get(hid, []),
        }
    return details


def export_web_bundle(paths: ProjectPaths) -> WebExportReport:
    """Export compact, deterministic JSON files into ``data/web/`` atomically."""
    paths.ensure_base_dirs()

    heroes_df = _read_table(paths.processed_dir, "heroes")
    if heroes_df.empty:
        raise ValueError(
            "Cannot export web bundle: processed `heroes` table is empty. "
            "Run `mlbb-ds build` and `mlbb-ds analyze` first."
        )

    tier_df = _read_table(paths.analytics_dir, "tier_lists")
    if tier_df.empty:
        raise ValueError(
            "Cannot export web bundle: analytics `tier_lists` table is empty. "
            "Run `mlbb-ds analyze` first."
        )

    images_df = _read_table(paths.processed_dir, "hero_images")
    skills_df = _read_table(paths.processed_dir, "hero_skills")
    relations_df = _read_table(paths.processed_dir, "hero_relations")
    combos_df = _read_table(paths.processed_dir, "hero_combos")
    subheroes_df = _read_table(paths.processed_dir, "hero_rank_subheroes")
    matchups_df = _read_table(paths.processed_dir, "hero_matchups")

    counter_df = _read_table(paths.analytics_dir, "counter_matrix_base")
    synergy_df = _read_table(paths.analytics_dir, "synergy_matrix_base")

    meta = _read_json_if_exists(paths.processed_meta_file)
    model_metrics = _read_json_if_exists(paths.analytics_dir / "model_metrics.json")

    ordered_heroes = heroes_df.sort_values("hero_id").drop_duplicates(subset=["hero_id"])
    hero_ids = [int(x) for x in ordered_heroes["hero_id"].tolist()]

    heroes_payload = _build_heroes_payload(paths, ordered_heroes, images_df)
    tier_payload, tier_rows = _build_tier_lists_payload(tier_df)
    matrices_payload = _build_matrices_payload(
        hero_ids,
        counter_df,
        synergy_df,
        subheroes_df,
        matchups_df,
        tier_df,
    )
    details_payload = _build_hero_details_payload(
        ordered_heroes, skills_df, relations_df, combos_df
    )

    data_specs: list[tuple[str, str, Any, int]] = [
        ("heroes", "heroes.min.json", heroes_payload, len(hero_ids)),
        ("tier_lists", "tier_lists.min.json", tier_payload, tier_rows),
        ("matrices", "matrices.min.json", matrices_payload, len(hero_ids) * len(hero_ids)),
        ("hero_details", "hero_details.min.json", details_payload, len(hero_ids)),
    ]

    staging = paths.web_dir / ".staging"
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True, exist_ok=True)

    staged_paths: list[Path] = []
    file_stats: dict[str, dict[str, Any]] = {}
    files_manifest: dict[str, dict[str, Any]] = {}
    data_boot_raw = 0
    data_boot_gz = 0
    lazy_raw = 0
    lazy_gz = 0

    for key, filename, payload, row_count in data_specs:
        raw_bytes = _encode_json_bytes(payload)
        gz_len = _gzip_size(raw_bytes)
        digest = hashlib.sha256(raw_bytes).hexdigest()
        stage_file = staging / filename
        stage_file.write_bytes(raw_bytes)
        staged_paths.append(stage_file)

        stat_entry = {
            "path": f"data/web/{filename}",
            "rows": row_count,
            "bytes": len(raw_bytes),
            "gzip_bytes": gz_len,
            "sha256": digest,
        }
        files_manifest[key] = stat_entry
        file_stats[filename] = dict(stat_entry)
        if key == "hero_details":
            lazy_raw = len(raw_bytes)
            lazy_gz = gz_len
        else:
            data_boot_raw += len(raw_bytes)
            data_boot_gz += gz_len

    generated_at_utc = str(
        model_metrics.get("generated_at_utc") or meta.get("last_updated_utc") or ""
    )
    manifest_payload: dict[str, Any] = {
        "generated_at_utc": generated_at_utc,
        "last_updated_utc": str(meta.get("last_updated_utc") or ""),
        "season_start_time_ms": meta.get("season_start_time_ms"),
        "season_start_iso": str(meta.get("season_start_iso") or ""),
        "ranks": meta.get("ranks") or {},
        "rank_labels": meta.get("rank_labels") or {},
        "timeframes": meta.get("timeframes") or {},
        "roles": meta.get("roles") or {},
        "lanes": meta.get("lanes") or {},
        "hero_count": len(hero_ids),
        "model_metrics": {
            k: v
            for k, v in model_metrics.items()
            if k
            in (
                "generated_at_utc",
                "hero_count",
                "total_directed_pairs",
                "counter_model",
                "synergy_model",
            )
        },
        "boot_gzip_bytes": data_boot_gz,
        "files": files_manifest,
    }

    # Fixed-point convergence so manifest.min.json records exact total boot gzip bytes.
    manifest_bytes = b""
    manifest_gz = 0
    seen_candidates: list[int] = []
    converged = False
    for _ in range(6):
        cand = int(manifest_payload["boot_gzip_bytes"])
        seen_candidates.append(cand)
        manifest_bytes = _encode_json_bytes(manifest_payload)
        manifest_gz = _gzip_size(manifest_bytes)
        next_boot_gz = data_boot_gz + manifest_gz
        if next_boot_gz == cand:
            converged = True
            break
        manifest_payload["boot_gzip_bytes"] = next_boot_gz

    if not converged:
        low = min(seen_candidates) - 4
        high = max(seen_candidates) + 12
        best_choice: tuple[int, int, int, bytes, int] | None = None
        for cand in range(low, high + 1):
            manifest_payload["boot_gzip_bytes"] = cand
            cand_bytes = _encode_json_bytes(manifest_payload)
            cand_gz = _gzip_size(cand_bytes)
            actual = data_boot_gz + cand_gz
            if actual == cand:
                manifest_bytes = cand_bytes
                manifest_gz = cand_gz
                converged = True
                break
            score = (abs(cand - actual), 0 if cand >= actual else 1, cand)
            if best_choice is None or score < best_choice[:3]:
                best_choice = (*score, cand_bytes, cand_gz)
        if not converged and best_choice is not None:
            _, _, best_cand, manifest_bytes, manifest_gz = best_choice
            manifest_payload["boot_gzip_bytes"] = best_cand

    actual_boot_gz = data_boot_gz + manifest_gz

    manifest_stage = staging / "manifest.min.json"
    manifest_stage.write_bytes(manifest_bytes)
    staged_paths.append(manifest_stage)

    file_stats["manifest.min.json"] = {
        "path": "data/web/manifest.min.json",
        "rows": 1,
        "bytes": len(manifest_bytes),
        "gzip_bytes": manifest_gz,
        "sha256": hashlib.sha256(manifest_bytes).hexdigest(),
    }

    output_files: list[Path] = []
    for staged_file in staged_paths:
        target = paths.web_dir / staged_file.name
        staged_file.replace(target)
        output_files.append(target)

    shutil.rmtree(staging, ignore_errors=True)

    return WebExportReport(
        output_files=output_files,
        boot_raw_bytes=data_boot_raw + len(manifest_bytes),
        boot_gzip_bytes=actual_boot_gz,
        lazy_raw_bytes=lazy_raw,
        lazy_gzip_bytes=lazy_gz,
        hero_count=len(hero_ids),
        file_stats=file_stats,
    )
