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

from mlbb_ds.analytics.matchup_model import (
    DEFAULT_MIN_APPEARANCE_RATE,
    MAX_MATCHUP_LIFT,
)
from mlbb_ds.config import MLBBCORE_SITE_URL, MLBBHUB_SITE_URL, ProjectPaths
from mlbb_ds.dataset.reference_builder import extract_blessing_name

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
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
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
                lift_val = float(lift)
                # Reject extreme raw sub_hero spikes (>15%) so slice overrides never surface
                # tiny-sample anomalies (e.g. +44% / +60% new-hero inflation).
                if abs(lift_val) > MAX_MATCHUP_LIFT:
                    continue
                ia = id_to_idx.get(int(row.hero_id))
                ib = id_to_idx.get(int(row.sub_hero_id))
                if ia is not None and ib is not None and ia != ib:
                    c_map[(ia, ib)] = lift_val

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
                # Mirror matchup_model filtering: drop >±15% anomalies and tiny-sample pairs.
                if abs(val) > MAX_MATCHUP_LIFT:
                    continue
                app_raw = getattr(row, "appearance_rate", None)
                if app_raw is not None and not pd.isna(app_raw):
                    if float(app_raw) < DEFAULT_MIN_APPEARANCE_RATE:
                        continue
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
            raw_ids = _split_pipe(getattr(row, "skill_ids", ""))
            raw_icons_str = _clean_str(getattr(row, "skill_icons", ""))
            raw_icons = raw_icons_str.split("|") if raw_icons_str else []
            hero_skills_list = skills_by_hero.get(hid, [])
            icon_to_skill: dict[str, tuple[str, str]] = {}
            for sk in hero_skills_list:
                sk_icon = _clean_str(sk.get("icon_url"))
                if not sk_icon:
                    continue
                idx_str = _clean_str(sk.get("index"))
                slot_part = idx_str.split(".")[-1] if "." in idx_str else idx_str
                slot_label = "P" if slot_part == "0" else f"S{slot_part}"
                icon_to_skill[sk_icon] = (_clean_str(sk.get("name")), slot_label)

            steps: list[dict[str, str]] = []
            for pos, sid in enumerate(raw_ids):
                icon_url = raw_icons[pos].strip() if pos < len(raw_icons) else ""
                sk_name, sk_label = icon_to_skill.get(icon_url, ("", ""))
                if not sk_label and len(sid) >= 2 and sid.isdigit():
                    # Standard Moonton skill IDs end in 40 (P), 10 (S1), 20 (S2), 30 (S3).
                    suffix = sid[-2:]
                    if suffix == "40":
                        sk_label = "P"
                    elif suffix in ("10", "20", "30"):
                        sk_label = f"S{suffix[0]}"
                steps.append(
                    {
                        "id": sid,
                        "name": sk_name,
                        "icon_url": icon_url,
                        "label": sk_label,
                    }
                )

            raw_title = _clean_str(getattr(row, "title", ""))
            clean_title = raw_title.title() if raw_title.isupper() else raw_title
            combo_entry: dict[str, Any] = {
                "combo_id": _clean_str(getattr(row, "combo_id", "")),
                "title": clean_title,
                "desc": _clean_str(getattr(row, "desc", "")),
                "skill_ids": raw_ids,
            }
            if steps and any(st["icon_url"] or st["name"] or st["label"] for st in steps):
                combo_entry["steps"] = steps
            combos_by_hero.setdefault(hid, []).append(combo_entry)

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


def _build_hero_builds_payload(
    paths: ProjectPaths,
    hero_builds_df: pd.DataFrame,
    build_item_map_df: pd.DataFrame,
    equipment_df: pd.DataFrame,
    emblems_df: pd.DataFrame,
    emblem_talents_df: pd.DataFrame,
    battle_spells_df: pd.DataFrame,
    hero_full_builds_df: pd.DataFrame | None = None,
) -> tuple[dict[str, Any] | None, int]:
    """Build compact lazy-loaded ``hero_builds.min.json`` payload mapped onto official refs."""
    if hero_builds_df.empty:
        return None, 0

    # Pull optional Moonton CDN icon URLs for the 26 talents from raw mlbbcore builds.json
    # (Fandom Emblems page has text/tiers but no icon URLs).
    talent_icon_by_norm: dict[str, str] = {}
    raw_builds = _read_json_if_exists(paths.raw_reference_dir / "mlbbcore_builds.json")
    for entry in ((raw_builds.get("catalog") or {}).get("talents") or {}).values():
        if isinstance(entry, dict) and entry.get("name") and entry.get("icon"):
            nm = re.sub(r"[^a-z0-9]+", " ", str(entry["name"]).lower()).strip()
            talent_icon_by_norm[nm] = str(entry["icon"])
            if nm == "weapons master":
                talent_icon_by_norm["weapon master"] = str(entry["icon"])

    equip_by_id: dict[int, dict[str, Any]] = {}
    if not equipment_df.empty:
        for rec in equipment_df.to_dict(orient="records"):
            eid = _clean_int(rec.get("equip_id"), -1)
            if eid >= 0:
                equip_by_id[eid] = rec

    map_by_id: dict[int, dict[str, Any]] = {}
    if not build_item_map_df.empty:
        for rec in build_item_map_df.to_dict(orient="records"):
            mid_raw = rec.get("mapped_equip_id")
            sid_raw = rec.get("source_item_id")
            mid = _clean_int(mid_raw if pd.notna(mid_raw) else sid_raw, -1)
            if mid >= 0:
                map_by_id[mid] = rec

    emblems_by_id: dict[int, dict[str, Any]] = {}
    if not emblems_df.empty:
        for rec in emblems_df.to_dict(orient="records"):
            eid = _clean_int(rec.get("emblem_id"), -1)
            if eid >= 0:
                emblems_by_id[eid] = rec

    talents_by_id: dict[str, dict[str, Any]] = {}
    if not emblem_talents_df.empty:
        for rec in emblem_talents_df.to_dict(orient="records"):
            tid = _clean_str(rec.get("talent_id"))
            if tid:
                talents_by_id[tid] = rec

    spells_by_id: dict[int, dict[str, Any]] = {}
    if not battle_spells_df.empty:
        for rec in battle_spells_df.to_dict(orient="records"):
            sid = _clean_int(rec.get("spell_id"), -1)
            if sid >= 0:
                spells_by_id[sid] = rec

    used_items: set[int] = set()
    used_emblems: set[int] = set()
    used_talents: set[str] = set()
    used_spells: set[int] = set()

    heroes_out: dict[str, dict[str, dict[str, list[list[Any]]]]] = {}
    source_day = ""
    source_updated = ""
    is_stale: bool | None = None

    ordered = hero_builds_df.sort_values(
        ["hero_id", "lane", "rank_tier", "rank_order"], ascending=[True, True, True, True]
    )
    for row in ordered.itertuples(index=False):
        hid = str(int(row.hero_id))
        lane = _clean_str(getattr(row, "lane", ""))
        rank_tier = _clean_str(getattr(row, "rank_tier", ""))
        spell_id = _clean_int(getattr(row, "spell_id", None), -1)
        emblem_id = _clean_int(getattr(row, "emblem_id", None), -1)
        t_ids = _split_pipe(getattr(row, "talent_ids", ""))
        eq_ids = [_clean_int(x, -1) for x in _split_pipe(getattr(row, "core_equip_ids", ""))]
        eq_ids = [x for x in eq_ids if x >= 0]

        if spell_id >= 0:
            used_spells.add(spell_id)
        if emblem_id >= 0:
            used_emblems.add(emblem_id)
        for tid in t_ids:
            used_talents.add(tid)
        for eid in eq_ids:
            used_items.add(eid)

        if not source_day:
            source_day = _clean_str(getattr(row, "source_day", ""))
        if not source_updated:
            source_updated = _clean_str(getattr(row, "source_updated_at", ""))
        stale_raw = getattr(row, "is_stale_vs_patch", None)
        if is_stale is None and stale_raw is not None and not pd.isna(stale_raw):
            is_stale = bool(stale_raw)

        heroes_out.setdefault(hid, {}).setdefault(lane, {}).setdefault(rank_tier, []).append(
            [
                round(_clean_float(getattr(row, "pick_rate", 0.0)), 6),
                round(_clean_float(getattr(row, "win_rate", 0.0)), 6),
                spell_id if spell_id >= 0 else None,
                emblem_id if emblem_id >= 0 else None,
                t_ids,
                eq_ids,
            ]
        )

    items_out: dict[str, dict[str, Any]] = {}
    for eid in sorted(used_items):
        eq = equip_by_id.get(eid) or {}
        mp = map_by_id.get(eid) or {}
        icon_local = _clean_str(eq.get("icon_local_path") or mp.get("icon_local_path")).replace(
            "\\", "/"
        )
        if icon_local and not (paths.root / icon_local).is_file():
            icon_local = ""
        gold_raw = eq.get("gold_cost", mp.get("gold_cost"))
        gold_val = (
            int(round(float(gold_raw)))
            if gold_raw is not None and not pd.isna(gold_raw)
            else None
        )
        items_out[str(eid)] = {
            "id": eid,
            "name": _clean_str(eq.get("name") or mp.get("mapped_equip_name") or f"item_{eid}"),
            "gold": gold_val,
            "tier": _clean_str(eq.get("tier") or mp.get("tier")),
            "cat": _clean_str(eq.get("category_name")),
            "icon": icon_local,
            "icon_url": _clean_str(eq.get("icon_url") or mp.get("icon_url")),
            "stats": _clean_str(eq.get("stats_clean")),
            "passive": _clean_str(eq.get("passives_clean")),
            "status": _clean_str(mp.get("mapping_status") or ("exact_id" if eq else "unmapped")),
        }

    emblems_out: dict[str, dict[str, Any]] = {}
    for eid in sorted(used_emblems):
        em = emblems_by_id.get(eid) or {}
        icon_local = _clean_str(em.get("icon_local_path")).replace("\\", "/")
        if icon_local and not (paths.root / icon_local).is_file():
            icon_local = ""
        emblems_out[str(eid)] = {
            "id": eid,
            "name": _clean_str(em.get("name") or f"emblem_{eid}"),
            "attr": _clean_str(em.get("attributes_clean")),
            "icon": icon_local,
            "icon_url": _clean_str(em.get("icon_url")),
        }

    talents_out: dict[str, dict[str, Any]] = {}
    for tid in sorted(used_talents):
        tl = talents_by_id.get(tid) or {}
        t_name = _clean_str(tl.get("name") or tid)
        norm_nm = re.sub(r"[^a-z0-9]+", " ", t_name.lower()).strip()
        talents_out[tid] = {
            "id": tid,
            "name": t_name,
            "tier": _clean_int(tl.get("tier"), 1),
            "desc": _clean_str(tl.get("description")),
            "icon_url": talent_icon_by_norm.get(norm_nm, ""),
        }

    spells_out: dict[str, dict[str, Any]] = {}
    for sid in sorted(used_spells):
        sp = spells_by_id.get(sid) or {}
        icon_local = _clean_str(sp.get("icon_local_path")).replace("\\", "/")
        if icon_local and not (paths.root / icon_local).is_file():
            icon_local = ""
        cd_raw = sp.get("cooldown_sec")
        cd_val = int(round(float(cd_raw))) if cd_raw is not None and not pd.isna(cd_raw) else None
        spells_out[str(sid)] = {
            "id": sid,
            "name": _clean_str(sp.get("name") or f"spell_{sid}"),
            "cd": cd_val,
            "desc": _clean_str(sp.get("description_clean")),
            "icon": icon_local,
            "icon_url": _clean_str(sp.get("icon_url")),
        }

    full_builds_out: dict[str, Any] | None = None
    if hero_full_builds_df is not None and not hero_full_builds_df.empty:
        fb_heroes: dict[str, list[dict[str, Any]]] = {}
        fb_patch = ""
        fb_day = ""
        for row in hero_full_builds_df.itertuples(index=False):
            hid = str(int(getattr(row, "hero_id", 0)))
            item_ids = [int(x) for x in _split_pipe(getattr(row, "item_ids", "")) if x.isdigit()]
            core_ids = [
                int(x) for x in _split_pipe(getattr(row, "core_item_ids", "")) if x.isdigit()
            ]
            t_ids = _split_pipe(getattr(row, "talent_ids", ""))
            spell_raw = getattr(row, "spell_id", None)
            spell_id = (
                int(round(float(spell_raw)))
                if spell_raw is not None and not pd.isna(spell_raw)
                else None
            )
            em_raw = getattr(row, "emblem_id", None)
            em_id = (
                int(round(float(em_raw)))
                if em_raw is not None and not pd.isna(em_raw)
                else None
            )
            for eid in item_ids:
                if str(eid) not in items_out:
                    used_items.add(eid)
            flex_raw = _clean_str(getattr(row, "flex_items_json", ""))
            flex_list: list[dict[str, Any]] = []
            if flex_raw:
                try:
                    parsed_fx = json.loads(flex_raw)
                    if isinstance(parsed_fx, list):
                        for fx in parsed_fx:
                            if not isinstance(fx, dict):
                                continue
                            fx_id = fx.get("item_id")
                            if isinstance(fx_id, int):
                                used_items.add(fx_id)
                            rep_id = fx.get("replace_id")
                            if isinstance(rep_id, int):
                                used_items.add(rep_id)
                            flex_list.append(fx)
                except json.JSONDecodeError:
                    pass
            if spell_id is not None:
                used_spells.add(spell_id)
            if em_id is not None:
                used_emblems.add(em_id)
            for tid in t_ids:
                used_talents.add(tid)
            if not fb_patch:
                fb_patch = _clean_str(getattr(row, "patch", ""))
            if not fb_day:
                fb_day = _clean_str(getattr(row, "source_day", ""))
            fb_heroes.setdefault(hid, []).append(
                {
                    "slot": _clean_int(getattr(row, "slot", 1), 1),
                    "name": _clean_str(getattr(row, "build_name", "")),
                    "role": _clean_str(getattr(row, "role_context", "")),
                    "items": item_ids,
                    "core": core_ids,
                    "spell_id": spell_id,
                    "blessing": extract_blessing_name(_clean_str(getattr(row, "blessing", ""))),
                    "emblem_id": em_id,
                    "talents": t_ids,
                    "flex": flex_list,
                }
            )
        # Backfill any newly referenced item/emblem/spell/talent details from official tables
        for eid in sorted(used_items):
            if str(eid) in items_out:
                continue
            eq = equip_by_id.get(eid) or {}
            icon_local = _clean_str(eq.get("icon_local_path")).replace("\\", "/")
            if icon_local and not (paths.root / icon_local).is_file():
                icon_local = ""
            gold_raw = eq.get("gold_cost")
            gold_val = (
                int(round(float(gold_raw)))
                if gold_raw is not None and not pd.isna(gold_raw)
                else None
            )
            items_out[str(eid)] = {
                "id": eid,
                "name": _clean_str(eq.get("name") or f"item_{eid}"),
                "gold": gold_val,
                "tier": _clean_str(eq.get("tier")),
                "cat": _clean_str(eq.get("category_name")),
                "icon": icon_local,
                "icon_url": _clean_str(eq.get("icon_url")),
                "stats": _clean_str(eq.get("stats_clean")),
                "passive": _clean_str(eq.get("passives_clean")),
                "status": "exact_id" if eq else "unmapped",
            }
        for eid in sorted(used_emblems):
            if str(eid) in emblems_out:
                continue
            em = emblems_by_id.get(eid) or {}
            icon_local = _clean_str(em.get("icon_local_path")).replace("\\", "/")
            if icon_local and not (paths.root / icon_local).is_file():
                icon_local = ""
            emblems_out[str(eid)] = {
                "id": eid,
                "name": _clean_str(em.get("name") or f"emblem_{eid}"),
                "attr": _clean_str(em.get("attributes_clean")),
                "icon": icon_local,
                "icon_url": _clean_str(em.get("icon_url")),
            }
        for tid in sorted(used_talents):
            if tid in talents_out:
                continue
            tl = talents_by_id.get(tid) or {}
            t_name = _clean_str(tl.get("name") or tid)
            norm_nm = re.sub(r"[^a-z0-9]+", " ", t_name.lower()).strip()
            talents_out[tid] = {
                "id": tid,
                "name": t_name,
                "tier": _clean_int(tl.get("tier"), 1),
                "desc": _clean_str(tl.get("description")),
                "icon_url": talent_icon_by_norm.get(norm_nm, ""),
            }
        for sid in sorted(used_spells):
            if str(sid) in spells_out:
                continue
            sp = spells_by_id.get(sid) or {}
            icon_local = _clean_str(sp.get("icon_local_path")).replace("\\", "/")
            if icon_local and not (paths.root / icon_local).is_file():
                icon_local = ""
            cd_raw = sp.get("cooldown_sec")
            cd_val = (
                int(round(float(cd_raw))) if cd_raw is not None and not pd.isna(cd_raw) else None
            )
            spells_out[str(sid)] = {
                "id": sid,
                "name": _clean_str(sp.get("name") or f"spell_{sid}"),
                "cd": cd_val,
                "desc": _clean_str(sp.get("description_clean")),
                "icon": icon_local,
                "icon_url": _clean_str(sp.get("icon_url")),
            }
        full_builds_out = {
            "source": "mlbbhub",
            "source_url": MLBBHUB_SITE_URL,
            "patch": fb_patch,
            "day": fb_day,
            "heroes": fb_heroes,
        }

    payload: dict[str, Any] = {
        "source": "mlbbcore",
        "source_url": MLBBCORE_SITE_URL,
        "day": source_day,
        "updated_at": source_updated,
        "is_stale_vs_patch": is_stale,
        "items": items_out,
        "emblems": emblems_out,
        "talents": talents_out,
        "spells": spells_out,
        "heroes": heroes_out,
    }
    if full_builds_out is not None:
        payload["full_builds"] = full_builds_out
    return payload, len(hero_builds_df)


def _build_reference_catalog_payload(
    paths: ProjectPaths,
    equipment_df: pd.DataFrame,
    emblems_df: pd.DataFrame,
    emblem_talents_df: pd.DataFrame,
    battle_spells_df: pd.DataFrame,
    builds_payload: dict[str, Any] | None,
    popular_df: pd.DataFrame | None = None,
) -> tuple[dict[str, Any] | None, int]:
    """Build lazy full official + Fandom reference catalog for Armory & Build Lab."""
    if (
        equipment_df.empty
        and emblems_df.empty
        and emblem_talents_df.empty
        and battle_spells_df.empty
    ):
        return None, 0

    # Reuse talent icon URLs already matched in hero_builds payload when available.
    talent_icon_by_id: dict[str, str] = {}
    if builds_payload and isinstance(builds_payload.get("talents"), dict):
        for tid, tinfo in builds_payload["talents"].items():
            url = _clean_str(tinfo.get("icon_url")) if isinstance(tinfo, dict) else ""
            if url:
                talent_icon_by_id[str(tid)] = url

    popular_by_id: dict[int, dict[str, Any]] = {}
    if popular_df is not None and not popular_df.empty:
        for rec in popular_df.to_dict(orient="records"):
            peid_raw = rec.get("equip_id")
            if peid_raw is None or pd.isna(peid_raw):
                continue
            peid = _clean_int(peid_raw, -1)
            if peid >= 0:
                popular_by_id[peid] = rec

    items_out: list[dict[str, Any]] = []
    if not equipment_df.empty:
        eq_sorted = equipment_df.sort_values("equip_id").drop_duplicates(subset=["equip_id"])
        for row in eq_sorted.itertuples(index=False):
            eid = _clean_int(getattr(row, "equip_id", -1), -1)
            if eid < 0:
                continue
            icon_local = _clean_str(getattr(row, "icon_local_path", "")).replace("\\", "/")
            if icon_local and not (paths.root / icon_local).is_file():
                icon_local = ""
            gold_raw = getattr(row, "gold_cost", None)
            gold_val = (
                int(round(float(gold_raw)))
                if gold_raw is not None and not pd.isna(gold_raw)
                else None
            )
            upg_raw = getattr(row, "upgrade_cost", None)
            upg_val = (
                int(round(float(upg_raw)))
                if upg_raw is not None and not pd.isna(upg_raw)
                else None
            )
            stale_raw = getattr(row, "is_stale_vs_patch", None)
            stale_val = (
                bool(stale_raw) if stale_raw is not None and not pd.isna(stale_raw) else None
            )
            built_from = [
                int(x) for x in _split_pipe(getattr(row, "built_from_ids", "")) if x.isdigit()
            ]
            builds_into = [
                int(x) for x in _split_pipe(getattr(row, "builds_into_ids", "")) if x.isdigit()
            ]
            item_name = _clean_str(getattr(row, "name", "")) or f"item_{eid}"
            salability = _clean_str(getattr(row, "salability", ""))
            pop = popular_by_id.get(eid)
            if pop is not None:
                pr_raw = pop.get("popular_rank")
                pop_rank = (
                    int(round(float(pr_raw)))
                    if pr_raw is not None and not pd.isna(pr_raw)
                    else None
                )
                pop_score = round(_clean_float(pop.get("popular_score"), 0.0), 2)
                hero_cnt = _clean_int(pop.get("hero_count"), 0)
                build_cnt = _clean_int(pop.get("full_build_count"), 0)
                flex_cnt = _clean_int(pop.get("flex_count"), 0)
                sp_raw = pop.get("is_special")
                is_special = bool(sp_raw) if sp_raw is not None and not pd.isna(sp_raw) else False
            else:
                pop_rank = None
                pop_score = 0.0
                hero_cnt = 0
                build_cnt = 0
                flex_cnt = 0
                is_special = (
                    gold_val is None
                    or gold_val <= 0
                    or salability.lower() == "no"
                    or "potion" in item_name.lower()
                )
            items_out.append(
                {
                    "id": eid,
                    "name": item_name,
                    "cat": _clean_str(getattr(row, "category_name", "")),
                    "tier": _clean_str(getattr(row, "tier", "")),
                    "gold": gold_val,
                    "upgrade_cost": upg_val,
                    "built_from": built_from,
                    "builds_into": builds_into,
                    "stats": _clean_str(getattr(row, "stats_clean", "")),
                    "passive": _clean_str(getattr(row, "passives_clean", "")),
                    "salability": salability,
                    "availability": _clean_str(getattr(row, "availability", "")),
                    "icon": icon_local,
                    "icon_url": _clean_str(getattr(row, "icon_url", "")),
                    "source": _clean_str(getattr(row, "data_source", "")),
                    "is_stale": stale_val,
                    "popular_rank": pop_rank,
                    "popular_score": pop_score,
                    "hero_count": hero_cnt,
                    "build_count": build_cnt,
                    "flex_count": flex_cnt,
                    "is_special": is_special,
                }
            )
        items_out.sort(
            key=lambda it: (
                -float(it["popular_score"]),
                bool(it["is_special"]),
                -int(it["hero_count"]),
                -(int(it["gold"]) if it["gold"] is not None else 0),
                int(it["id"]),
            )
        )

    emblems_out: list[dict[str, Any]] = []
    if not emblems_df.empty:
        em_sorted = emblems_df.sort_values("emblem_id").drop_duplicates(subset=["emblem_id"])
        for row in em_sorted.itertuples(index=False):
            eid = _clean_int(getattr(row, "emblem_id", -1), -1)
            if eid < 0:
                continue
            icon_local = _clean_str(getattr(row, "icon_local_path", "")).replace("\\", "/")
            if icon_local and not (paths.root / icon_local).is_file():
                icon_local = ""
            emblems_out.append(
                {
                    "id": eid,
                    "name": _clean_str(getattr(row, "name", "")) or f"emblem_{eid}",
                    "level": _clean_int(getattr(row, "level", 60), 60),
                    "attr": _clean_str(getattr(row, "attributes_clean", "")),
                    "icon": icon_local,
                    "icon_url": _clean_str(getattr(row, "icon_url", "")),
                    "source": _clean_str(getattr(row, "data_source", "")),
                }
            )

    talents_out: list[dict[str, Any]] = []
    if not emblem_talents_df.empty:
        tl_sorted = emblem_talents_df.sort_values(["tier", "name"]).drop_duplicates(
            subset=["talent_id"]
        )
        for row in tl_sorted.itertuples(index=False):
            tid = _clean_str(getattr(row, "talent_id", ""))
            if not tid:
                continue
            stale_raw = getattr(row, "is_stale_vs_patch", None)
            stale_val = (
                bool(stale_raw) if stale_raw is not None and not pd.isna(stale_raw) else None
            )
            talents_out.append(
                {
                    "id": tid,
                    "name": _clean_str(getattr(row, "name", "")) or tid,
                    "tier": _clean_int(getattr(row, "tier", 1), 1),
                    "tier_label": _clean_str(getattr(row, "tier_label", "")),
                    "origin": _clean_str(getattr(row, "origin_emblem", "")),
                    "desc": _clean_str(getattr(row, "description", "")),
                    "icon_url": talent_icon_by_id.get(tid, ""),
                    "source": _clean_str(getattr(row, "data_source", "")),
                    "is_stale": stale_val,
                }
            )

    spells_out: list[dict[str, Any]] = []
    if not battle_spells_df.empty:
        sp_sorted = battle_spells_df.sort_values("spell_id").drop_duplicates(
            subset=["spell_id"]
        )
        for row in sp_sorted.itertuples(index=False):
            sid = _clean_int(getattr(row, "spell_id", -1), -1)
            if sid < 0:
                continue
            icon_local = _clean_str(getattr(row, "icon_local_path", "")).replace("\\", "/")
            if icon_local and not (paths.root / icon_local).is_file():
                icon_local = ""
            cd_raw = getattr(row, "cooldown_sec", None)
            cd_val = (
                int(round(float(cd_raw)))
                if cd_raw is not None and not pd.isna(cd_raw)
                else None
            )
            lv_raw = getattr(row, "unlock_level", None)
            lv_val = (
                int(round(float(lv_raw)))
                if lv_raw is not None and not pd.isna(lv_raw)
                else None
            )
            stale_raw = getattr(row, "is_stale_vs_patch", None)
            stale_val = (
                bool(stale_raw) if stale_raw is not None and not pd.isna(stale_raw) else None
            )
            spells_out.append(
                {
                    "id": sid,
                    "name": _clean_str(getattr(row, "name", "")) or f"spell_{sid}",
                    "cd": cd_val,
                    "unlock_level": lv_val,
                    "desc": _clean_str(getattr(row, "description_clean", "")),
                    "icon": icon_local,
                    "icon_url": _clean_str(getattr(row, "icon_url", "")),
                    "source": _clean_str(getattr(row, "data_source", "")),
                    "is_stale": stale_val,
                }
            )

    freshness_raw = _read_json_if_exists(paths.processed_dir / "reference_freshness.json")
    latest_patch = freshness_raw.get("latest_official_patch")
    patch_title = ""
    patch_date = ""
    if isinstance(latest_patch, dict):
        patch_title = _clean_str(latest_patch.get("title"))
        patch_date = _clean_str(latest_patch.get("published_at_iso"))

    payload: dict[str, Any] = {
        "generated_at_utc": _clean_str(freshness_raw.get("generated_at_utc")),
        "latest_patch_title": patch_title,
        "latest_patch_date": patch_date,
        "items": items_out,
        "emblems": emblems_out,
        "talents": talents_out,
        "spells": spells_out,
    }
    total_rows = len(items_out) + len(emblems_out) + len(talents_out) + len(spells_out)
    return payload, total_rows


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

    hero_builds_df = _read_table(paths.processed_dir, "hero_builds")
    hero_full_builds_df = _read_table(paths.processed_dir, "hero_full_builds")
    build_item_map_df = _read_table(paths.processed_dir, "build_item_mapping")
    equipment_df = _read_table(paths.processed_dir, "equipment")
    popular_df = _read_table(paths.processed_dir, "popular")
    emblems_df = _read_table(paths.processed_dir, "emblems")
    emblem_talents_df = _read_table(paths.processed_dir, "emblem_talents")
    battle_spells_df = _read_table(paths.processed_dir, "battle_spells")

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
    builds_payload, builds_rows = _build_hero_builds_payload(
        paths,
        hero_builds_df,
        build_item_map_df,
        equipment_df,
        emblems_df,
        emblem_talents_df,
        battle_spells_df,
        hero_full_builds_df=hero_full_builds_df,
    )
    catalog_payload, catalog_rows = _build_reference_catalog_payload(
        paths,
        equipment_df,
        emblems_df,
        emblem_talents_df,
        battle_spells_df,
        builds_payload,
        popular_df=popular_df,
    )

    data_specs: list[tuple[str, str, Any, int]] = [
        ("heroes", "heroes.min.json", heroes_payload, len(hero_ids)),
        ("tier_lists", "tier_lists.min.json", tier_payload, tier_rows),
        ("matrices", "matrices.min.json", matrices_payload, len(hero_ids) * len(hero_ids)),
        ("hero_details", "hero_details.min.json", details_payload, len(hero_ids)),
    ]
    if builds_payload is not None:
        data_specs.append(("hero_builds", "hero_builds.min.json", builds_payload, builds_rows))
    if catalog_payload is not None:
        data_specs.append(
            ("reference_catalog", "reference_catalog.min.json", catalog_payload, catalog_rows)
        )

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
        if key in ("hero_details", "hero_builds", "reference_catalog"):
            lazy_raw += len(raw_bytes)
            lazy_gz += gz_len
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
                "training_config",
                "data_freshness",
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
