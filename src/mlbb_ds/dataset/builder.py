"""Normalizes raw Phase 1 snapshots into validated Parquet and CSV datasets."""

from __future__ import annotations

import importlib.util
import json
import re
import shutil
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pandas as pd

from mlbb_ds.config import LANE_ALIASES, RANK_TIERS, TIMEFRAME_DAYS, ProjectPaths
from mlbb_ds.dataset.reference_builder import build_reference_tables
from mlbb_ds.scraper.collectors import extract_hero_id
from mlbb_ds.scraper.models import EndpointRegistry, unwrap_gms_record


def _unwrap_nested(obj: Any) -> dict[str, Any]:
    if not isinstance(obj, dict):
        return {}
    return unwrap_gms_record(obj)


def _safe_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _normalize_lane(raw: Any) -> str:
    text = str(raw).strip().lower()
    return LANE_ALIASES.get(text, text)


def _extract_string_list(raw: Any) -> list[str]:
    if isinstance(raw, list):
        items: list[str] = []
        for entry in raw:
            if isinstance(entry, dict):
                label = (
                    entry.get("label")
                    or entry.get("name")
                    or entry.get("title")
                    or entry.get("tagname")
                    or entry.get("id")
                )
                if label is not None and str(label).strip():
                    items.append(str(label).strip())
            elif entry is not None and str(entry).strip():
                items.append(str(entry).strip())
        return items
    if isinstance(raw, str) and raw.strip():
        return [part.strip() for part in raw.split(",") if part.strip()]
    return []


_CORE_HERO_KEYS = {
    "hero_id",
    "heroid",
    "id",
    "name",
    "sortlabel",
    "roles",
    "roadsortlabel",
    "road_sort",
    "speciality",
    "head",
    "head_big",
    "smallmap",
    "painting",
    "squarehead",
    "squarehead_big",
    "squareheadbig",
    "story",
    "heroskilllist",
    "abilityshow",
    "difficulty",
    "recommendlevel",
    "recommendlevellabel",
    "heroskin",
    "recommendmasterplan",
    "tale",
    "roadsort",
    "roadsorticon1",
    "roadsorticon2",
    "sorticon1",
    "sorticon2",
    "sortid",
    "_id",
    "_object",
    "caption",
    "configId",
    "createdAt",
    "createdUser",
    "updatedAt",
    "updatedUser",
    "dynamic",
    "linkId",
    "sort",
    "url",
}

_CORE_RANK_KEYS = {
    "main_heroid",
    "main_hero_id",
    "hero_id",
    "heroid",
    "id",
    "name",
    "main_hero",
    "main_hero_win_rate",
    "win_rate",
    "main_hero_appearance_rate",
    "appearance_rate",
    "pick_rate",
    "main_hero_ban_rate",
    "ban_rate",
    "sub_hero",
    "sub_hero_last",
    "main_hero_channel",
    "bigrank",
    "camp_type",
    "match_type",
    "_id",
    "_createdAt",
    "_updatedAt",
}


def _extract_extra_scalars(record: dict[str, Any], ignore_keys: set[str]) -> dict[str, Any]:
    """Automatically surface unseen scalar GMS fields as normalized ``extra_*`` columns."""
    extras: dict[str, Any] = {}
    for raw_key, val in record.items():
        if raw_key in ignore_keys or raw_key.startswith("_"):
            continue
        if isinstance(val, (bool, int, float, str)):
            slug = re.sub(r"[^a-z0-9]+", "_", raw_key.lower()).strip("_")
            if slug:
                extras[f"extra_{slug}"] = val
    return extras


_FONT_TAG_RE = re.compile(r"</?font\b[^>]*>", re.IGNORECASE)
_HARD_CC_RE = re.compile(
    r"\b(?:stun(?:s|ned|ning)?|airborne|knock(?:s|ed|ing)?\s+up|suppress(?:es|ed|ing)?|"
    r"taunt(?:s|ed|ing)?|freez(?:e|es|ing)|frozen|morph(?:s|ed|ing)?|petrif(?:y|ies|ied)|"
    r"immobiliz(?:e|es|ed|ing)|terrif(?:y|ies|ied)|hook(?:s|ed|ing)?)\b|"
    r"\bpull(?:s|ed|ing)?\b(?!\s+(?:herself|himself|itself|themselves)\b)",
    re.IGNORECASE,
)
_TRANSFORM_CC_RE = re.compile(
    r"\btransform(?:s|ed|ing)?\s+(?:the\s+)?(?:target|enem\w+|hit\s+enem\w+)",
    re.IGNORECASE,
)
_SOFT_CC_RE = re.compile(
    r"\bslow(?:s|ed|ing)?\b|\bsilenc(?:e|es|ed|ing)\b|"
    r"\bknock(?:s|ed|ing)?\s*back\b|\bpush(?:es|ed)?\s*back\b",
    re.IGNORECASE,
)
_MOBILITY_RE = re.compile(
    r"\bdash(?:es|ed|ing)?\b|\bblink(?:s|ed|ing)?\b|\bteleport(?:s|ed|ing)?\b|"
    r"\bcharge(?:s|d|ing)?\b",
    re.IGNORECASE,
)
_SUSTAIN_RE = re.compile(
    r"\bshield(?:s|ed|ing)?\b|\bheal(?:s|ed|ing)?\b|\bregen(?:erat\w*)?\b|"
    r"\blifesteal\b|\bspell vamp\b|\brestor(?:e|es|ed)?\s+(?:\w+\s+)?hp\b",
    re.IGNORECASE,
)
_TRUE_DMG_RE = re.compile(r"\btrue damage\b", re.IGNORECASE)


def parse_skill_tags_from_desc(skill_desc: str) -> list[str]:
    """Deterministically infer precision mechanic tags from skill descriptions.

    Plain slows are stored as ``soft_cc`` (never ``cc``) so Draft composition checks
    only credit reliable hard-CC / lockdown mechanics as ``cc``.
    """
    if not skill_desc:
        return []
    cleaned = _FONT_TAG_RE.sub("", skill_desc)
    tags: list[str] = []
    if _HARD_CC_RE.search(cleaned) or _TRANSFORM_CC_RE.search(cleaned):
        tags.append("cc")
    if _SOFT_CC_RE.search(cleaned):
        tags.append("soft_cc")
    if _MOBILITY_RE.search(cleaned):
        tags.append("mobility")
    if _SUSTAIN_RE.search(cleaned):
        tags.append("sustain")
    if _TRUE_DMG_RE.search(cleaned):
        tags.append("true_dmg")
    return tags


def _safe_int(val: Any) -> int | None:
    if val is None or val == "":
        return None
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None


@dataclass(slots=True)
class BuildReport:
    """Row counts and output files produced by DatasetBuilder."""

    table_rows: dict[str, int] = field(default_factory=dict)
    output_files: list[Path] = field(default_factory=list)


class DatasetBuilder:
    """Transforms immutable raw JSON snapshots into staged, validated Parquet/CSV tables."""

    def __init__(self, paths: ProjectPaths) -> None:
        self.paths = paths

    def build(self, *, include_history: bool = False) -> BuildReport:
        """Build all Phase 1 tables in ``.staging/``, validate, and promote atomically."""
        self.paths.ensure_base_dirs()
        staging = self.paths.staging_dir
        if staging.exists():
            shutil.rmtree(staging)
        staging.mkdir(parents=True, exist_ok=True)

        heroes_df, images_df, skills_df, relations_df, combos_df = self._build_static_tables()
        rank_stats_df, rank_subheroes_df = self._build_rank_tables(include_history=include_history)
        matchups_df = self._build_matchup_table(include_history=include_history)

        if heroes_df.empty and not rank_stats_df.empty:
            heroes_df = (
                rank_stats_df[["hero_id", "hero_name"]]
                .drop_duplicates(subset=["hero_id"])
                .rename(columns={"hero_name": "name"})
                .assign(
                    roles="",
                    lanes="",
                    primary_lane="",
                    speciality="",
                    difficulty=pd.NA,
                    ability_durability=pd.NA,
                    ability_offense=pd.NA,
                    ability_control=pd.NA,
                    ability_difficulty=pd.NA,
                    recommend_level="",
                    skill_tags="",
                    head_url="",
                    portrait_url="",
                    story="",
                )
            )

        tables: dict[str, pd.DataFrame] = {
            "heroes": heroes_df,
            "hero_images": images_df,
            "hero_skills": skills_df,
            "hero_relations": relations_df,
            "hero_combos": combos_df,
            "hero_rank_stats": rank_stats_df,
            "hero_rank_subheroes": rank_subheroes_df,
            "hero_matchups": matchups_df,
        }
        ref_tables, ref_freshness = build_reference_tables(self.paths, heroes_df=heroes_df)
        tables.update(ref_tables)
        self._validate_tables(tables)

        report = BuildReport()
        has_parquet = importlib.util.find_spec("pyarrow") is not None
        staged_files: list[Path] = []
        for name, df in tables.items():
            report.table_rows[name] = len(df)
            csv_path = staging / f"{name}.csv"
            df.to_csv(csv_path, index=False)
            staged_files.append(csv_path)
            if has_parquet:
                parquet_path = staging / f"{name}.parquet"
                df.to_parquet(parquet_path, index=False)
                staged_files.append(parquet_path)

        if ref_freshness is not None:
            fresh_stage = staging / "reference_freshness.json"
            fresh_stage.write_text(
                json.dumps(ref_freshness, indent=2, ensure_ascii=False),
                encoding="utf-8",
            )
            staged_files.append(fresh_stage)

        meta_payload = self._build_metadata_manifest(tables)
        meta_stage = staging / "meta.json"
        meta_stage.write_text(
            json.dumps(meta_payload, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        staged_files.append(meta_stage)

        for staged_file in staged_files:
            target = self.paths.processed_dir / staged_file.name
            staged_file.replace(target)
            report.output_files.append(target)

        shutil.rmtree(staging, ignore_errors=True)
        return report

    def _build_metadata_manifest(self, tables: dict[str, pd.DataFrame]) -> dict[str, Any]:
        cms_meta: dict[str, Any] = {}
        if self.paths.endpoints_cache_file.exists():
            try:
                reg = EndpointRegistry.model_validate(
                    json.loads(self.paths.endpoints_cache_file.read_text(encoding="utf-8"))
                )
                if reg.metadata is not None:
                    cms_meta = reg.metadata.model_dump()
            except (OSError, ValueError):
                pass

        return {
            "last_updated_utc": datetime.now(UTC).isoformat(),
            "season_start_time_ms": cms_meta.get("season_start_time_ms"),
            "season_start_iso": cms_meta.get("season_start_iso"),
            "ranks": cms_meta.get("ranks") or dict(RANK_TIERS),
            "rank_labels": cms_meta.get("rank_labels") or {},
            "timeframes": cms_meta.get("timeframes")
            or {str(d): f"Past {d} days" for d in TIMEFRAME_DAYS},
            "roles": cms_meta.get("roles") or {},
            "lanes": cms_meta.get("lanes") or {},
            "tables": {
                name: {
                    "rows": len(df),
                    "columns": {col: str(dtype) for col, dtype in df.dtypes.items()},
                }
                for name, df in tables.items()
            },
        }

    def _build_static_tables(
        self,
    ) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame]:
        hero_rows: dict[int, dict[str, Any]] = {}
        image_rows: list[dict[str, Any]] = []
        skill_rows: list[dict[str, Any]] = []
        relation_rows: list[dict[str, Any]] = []
        combo_rows: list[dict[str, Any]] = []
        seen_images: set[tuple[int, str]] = set()
        seen_relations: set[tuple[int, str, int]] = set()

        catalog_path = self.paths.raw_static_dir / "heroes_catalog.json"
        if catalog_path.exists():
            payload = json.loads(catalog_path.read_text(encoding="utf-8"))
            for rec in payload.get("records", []):
                self._ingest_static_record(
                    rec,
                    hero_rows,
                    image_rows,
                    skill_rows,
                    relation_rows,
                    seen_images,
                    seen_relations,
                )

        details_dir = self.paths.raw_static_dir / "details"
        if details_dir.exists():
            for detail_file in sorted(details_dir.glob("*.json")):
                payload = json.loads(detail_file.read_text(encoding="utf-8"))
                for rec in payload.get("records", []):
                    self._ingest_static_record(
                        rec,
                        hero_rows,
                        image_rows,
                        skill_rows,
                        relation_rows,
                        seen_images,
                        seen_relations,
                    )

        # Reconcile already-committed local hero assets (e.g., squarehead/portrait) whose
        # URLs were omitted in later GMS detail responses so GitHub Pages always surfaces them.
        known_asset_kinds = (
            "head",
            "head_big",
            "smallmap",
            "portrait",
            "squarehead",
            "squarehead_big",
        )
        manifest_assets: dict[str, dict[str, Any]] = {}
        if self.paths.image_manifest_file.exists():
            try:
                raw_manifest = json.loads(
                    self.paths.image_manifest_file.read_text(encoding="utf-8")
                )
                if isinstance(raw_manifest, dict) and isinstance(raw_manifest.get("assets"), dict):
                    manifest_assets = raw_manifest["assets"]
            except (OSError, ValueError):
                pass
        if self.paths.assets_heroes_dir.exists():
            for hero_dir in sorted(self.paths.assets_heroes_dir.iterdir()):
                if not hero_dir.is_dir() or not hero_dir.name.isdigit():
                    continue
                hid = int(hero_dir.name)
                if hid not in hero_rows:
                    continue
                for img_file in sorted(hero_dir.iterdir()):
                    if (
                        not img_file.is_file()
                        or img_file.stat().st_size == 0
                        or img_file.stem not in known_asset_kinds
                    ):
                        continue
                    asset_kind = img_file.stem
                    if (hid, asset_kind) in seen_images:
                        continue
                    seen_images.add((hid, asset_kind))
                    rel_path = img_file.relative_to(self.paths.root).as_posix()
                    manifest_url = str(
                        (manifest_assets.get(f"{hid}:{asset_kind}") or {}).get("url") or ""
                    )
                    image_rows.append(
                        {
                            "hero_id": hid,
                            "asset_kind": asset_kind,
                            "url": manifest_url,
                            "local_path": rel_path,
                            "exists_locally": True,
                        }
                    )

        combos_dir = self.paths.raw_static_dir / "combos"
        if combos_dir.exists():
            for combo_file in sorted(combos_dir.glob("*.json")):
                payload = json.loads(combo_file.read_text(encoding="utf-8"))
                hid = payload.get("hero_id")
                for rec in payload.get("records", []):
                    rec_hid = extract_hero_id(rec) or _safe_int(hid)
                    if rec_hid is None:
                        continue
                    skill_ids = rec.get("skill_id")
                    if skill_ids is None:
                        skill_ids = rec.get("skill_ids")
                    icon_parts: list[str] = []
                    if isinstance(skill_ids, list):
                        parts: list[str] = []
                        for item in skill_ids:
                            if isinstance(item, dict):
                                data_obj = (
                                    item.get("data") if isinstance(item.get("data"), dict) else {}
                                )
                                val = (
                                    data_obj.get("skillid")
                                    or data_obj.get("skill_id")
                                    or item.get("skillid")
                                    or item.get("skill_id")
                                    or item.get("id")
                                )
                                icon_url = str(
                                    data_obj.get("skillicon") or item.get("skillicon") or ""
                                ).strip()
                                if val is not None:
                                    parts.append(str(val))
                                    icon_parts.append(icon_url)
                            elif item is not None:
                                parts.append(str(item))
                                icon_parts.append("")
                        skill_ids_str = "|".join(parts)
                        skill_icons_str = "|".join(icon_parts)
                    else:
                        skill_ids_str = str(skill_ids or "")
                        skill_icons_str = ""
                    combo_rows.append(
                        {
                            "hero_id": rec_hid,
                            "combo_id": str(rec.get("_id") or rec.get("id") or ""),
                            "title": str(rec.get("title") or ""),
                            "desc": str(rec.get("desc") or ""),
                            "skill_ids": skill_ids_str,
                            "skill_icons": skill_icons_str,
                        }
                    )

        # Aggregate unique skill tags back onto hero rows for fast ML/tier filtering.
        # Backfill precision mechanic tags from skill_desc whenever Moonton omits skilltag.
        tags_by_hero: dict[int, set[str]] = {}
        for srow in skill_rows:
            hid = srow["hero_id"]
            raw_tags = [t for t in str(srow.get("tags") or "").split("|") if t]
            if not raw_tags:
                raw_tags = parse_skill_tags_from_desc(str(srow.get("skill_desc") or ""))
                if raw_tags:
                    srow["tags"] = "|".join(raw_tags)
            for tag in raw_tags:
                tags_by_hero.setdefault(hid, set()).add(tag)
        for hid, row in hero_rows.items():
            row["skill_tags"] = "|".join(sorted(tags_by_hero.get(hid, set())))

        base_hero_cols = [
            "hero_id",
            "name",
            "roles",
            "lanes",
            "primary_lane",
            "speciality",
            "difficulty",
            "ability_durability",
            "ability_offense",
            "ability_control",
            "ability_difficulty",
            "recommend_level",
            "skill_tags",
            "head_url",
            "portrait_url",
            "story",
        ]
        if hero_rows:
            heroes_df = pd.DataFrame(list(hero_rows.values()))
            for col in base_hero_cols:
                if col not in heroes_df.columns:
                    heroes_df[col] = pd.NA
            extra_cols = [c for c in heroes_df.columns if c not in base_hero_cols]
            heroes_df = heroes_df[base_hero_cols + sorted(extra_cols)]
        else:
            heroes_df = pd.DataFrame(columns=base_hero_cols)

        images_df = pd.DataFrame(
            image_rows,
            columns=["hero_id", "asset_kind", "url", "local_path", "exists_locally"],
        )
        skills_df = pd.DataFrame(
            skill_rows,
            columns=[
                "hero_id",
                "skill_index",
                "skill_name",
                "skill_cd",
                "skill_cost",
                "skill_desc",
                "skill_icon_url",
                "tags",
            ],
        )
        relations_df = pd.DataFrame(
            relation_rows,
            columns=["hero_id", "relation_type", "target_hero_id", "description"],
        )
        combos_df = pd.DataFrame(
            combo_rows,
            columns=["hero_id", "combo_id", "title", "desc", "skill_ids", "skill_icons"],
        )
        return heroes_df, images_df, skills_df, relations_df, combos_df

    def _ingest_static_record(
        self,
        rec: dict[str, Any],
        hero_rows: dict[int, dict[str, Any]],
        image_rows: list[dict[str, Any]],
        skill_rows: list[dict[str, Any]],
        relation_rows: list[dict[str, Any]],
        seen_images: set[tuple[int, str]],
        seen_relations: set[tuple[int, str, int]],
    ) -> None:
        hid = extract_hero_id(rec)
        if hid is None:
            return
        hero_obj = _unwrap_nested(rec.get("hero")) or rec

        roles = _extract_string_list(
            hero_obj.get("sortlabel") or hero_obj.get("roles") or rec.get("sortlabel")
        )
        raw_lanes = _extract_string_list(
            hero_obj.get("roadsortlabel") or hero_obj.get("road_sort") or rec.get("roadsortlabel")
        )
        lanes = [_normalize_lane(item) for item in raw_lanes if _normalize_lane(item)]
        speciality = _extract_string_list(hero_obj.get("speciality") or rec.get("speciality"))

        ability = hero_obj.get("abilityshow")
        if not isinstance(ability, list):
            ability = []
        difficulty = _safe_int(hero_obj.get("difficulty") or rec.get("difficulty"))
        ability_durability = _safe_int(ability[0]) if len(ability) > 0 else None
        ability_offense = _safe_int(ability[1]) if len(ability) > 1 else None
        ability_control = _safe_int(ability[2]) if len(ability) > 2 else None
        ability_difficulty = _safe_int(ability[3]) if len(ability) > 3 else None
        recommend_level = str(
            hero_obj.get("recommendlevellabel") or rec.get("recommendlevellabel") or ""
        )

        head_url = str(hero_obj.get("head") or rec.get("head") or "")
        portrait_url = str(hero_obj.get("painting") or rec.get("painting") or "")
        story = str(hero_obj.get("story") or rec.get("story") or "")
        name = str(hero_obj.get("name") or rec.get("name") or f"hero_{hid}")

        existing = hero_rows.get(hid, {})
        row_data: dict[str, Any] = {
            **existing,
            "hero_id": hid,
            "name": name or existing.get("name", ""),
            "roles": "|".join(roles) if roles else existing.get("roles", ""),
            "lanes": "|".join(lanes) if lanes else existing.get("lanes", ""),
            "primary_lane": lanes[0] if lanes else existing.get("primary_lane", ""),
            "speciality": "|".join(speciality) if speciality else existing.get("speciality", ""),
            "difficulty": difficulty if difficulty is not None else existing.get("difficulty"),
            "ability_durability": (
                ability_durability
                if ability_durability is not None
                else existing.get("ability_durability")
            ),
            "ability_offense": (
                ability_offense
                if ability_offense is not None
                else existing.get("ability_offense")
            ),
            "ability_control": (
                ability_control
                if ability_control is not None
                else existing.get("ability_control")
            ),
            "ability_difficulty": (
                ability_difficulty
                if ability_difficulty is not None
                else existing.get("ability_difficulty")
            ),
            "recommend_level": recommend_level or existing.get("recommend_level", ""),
            "skill_tags": existing.get("skill_tags", ""),
            "head_url": head_url or existing.get("head_url", ""),
            "portrait_url": portrait_url or existing.get("portrait_url", ""),
            "story": story or existing.get("story", ""),
        }
        row_data.update(_extract_extra_scalars(hero_obj, _CORE_HERO_KEYS))
        hero_rows[hid] = row_data

        for field_name, asset_kind in (
            ("head", "head"),
            ("head_big", "head_big"),
            ("smallmap", "smallmap"),
            ("painting", "portrait"),
            ("squarehead", "squarehead"),
            ("squarehead_big", "squarehead_big"),
            ("squareheadbig", "squarehead_big"),
        ):
            url = hero_obj.get(field_name) or rec.get(field_name)
            if isinstance(url, str) and url.startswith(("http://", "https://")):
                if (hid, asset_kind) not in seen_images:
                    seen_images.add((hid, asset_kind))
                    ext = Path(urlparse(url).path).suffix or ".png"
                    local_path = self.paths.assets_heroes_dir / str(hid) / f"{asset_kind}{ext}"
                    image_rows.append(
                        {
                            "hero_id": hid,
                            "asset_kind": asset_kind,
                            "url": url,
                            "local_path": local_path.relative_to(self.paths.root).as_posix(),
                            "exists_locally": local_path.exists(),
                        }
                    )

        relation_obj = rec.get("relation")
        if isinstance(relation_obj, dict):
            for rel_type in ("strong", "weak", "assist"):
                rel_data = relation_obj.get(rel_type)
                if not isinstance(rel_data, dict):
                    continue
                desc = str(rel_data.get("desc") or "")
                for raw_target in rel_data.get("target_hero_id") or []:
                    target_id = _safe_int(raw_target)
                    if target_id and target_id > 0 and target_id != hid:
                        sig = (hid, rel_type, target_id)
                        if sig not in seen_relations:
                            seen_relations.add(sig)
                            relation_rows.append(
                                {
                                    "hero_id": hid,
                                    "relation_type": rel_type,
                                    "target_hero_id": target_id,
                                    "description": desc,
                                }
                            )

        skill_list = hero_obj.get("heroskilllist") or rec.get("heroskilllist") or []
        if isinstance(skill_list, list):
            for idx, group in enumerate(skill_list):
                group_dict = _unwrap_nested(group)
                raw_skills = group_dict.get("skilllist")
                nested_skills = raw_skills if isinstance(raw_skills, list) else [group_dict]
                for sub_idx, skill in enumerate(nested_skills):
                    if not isinstance(skill, dict):
                        continue
                    skill_name = str(skill.get("skillname") or skill.get("name") or "")
                    if not skill_name:
                        continue
                    skill_rows.append(
                        {
                            "hero_id": hid,
                            "skill_index": f"{idx}.{sub_idx}",
                            "skill_name": skill_name,
                            "skill_cd": str(
                                skill.get("skillcd&cost") or skill.get("skillcd") or ""
                            ),
                            "skill_cost": str(skill.get("skillcost") or ""),
                            "skill_desc": str(skill.get("skilldesc") or skill.get("desc") or ""),
                            "skill_icon_url": str(
                                skill.get("skillicon") or skill.get("icon") or ""
                            ),
                            "tags": "|".join(_extract_string_list(skill.get("skilltag"))),
                        }
                    )

    def _select_snapshot_dirs(self, base_dir: Path, *, include_history: bool) -> list[Path]:
        if not base_dir.exists():
            return []
        latest_dir = base_dir / "latest"
        if not include_history and latest_dir.is_dir():
            return [latest_dir]
        return [d for d in sorted(base_dir.iterdir()) if d.is_dir()]

    def _build_rank_tables(
        self, *, include_history: bool = False
    ) -> tuple[pd.DataFrame, pd.DataFrame]:
        rank_rows: list[dict[str, Any]] = []
        subhero_rows: list[dict[str, Any]] = []

        day_dirs = self._select_snapshot_dirs(
            self.paths.raw_daily_dir, include_history=include_history
        )
        if not day_dirs:
            return self._empty_rank_frames()

        for day_dir in day_dirs:
            for json_file in sorted(day_dir.glob("rank_*.json")):
                payload = json.loads(json_file.read_text(encoding="utf-8"))
                snap_date = str(payload.get("snapshot_date") or day_dir.name)
                rank_tier = str(payload.get("rank") or "unknown")
                days_window = int(payload.get("days") or 0)

                for rec in payload.get("records", []):
                    hid = extract_hero_id(rec)
                    if hid is None:
                        continue
                    main_hero = _unwrap_nested(rec.get("main_hero"))
                    hero_name = str(main_hero.get("name") or rec.get("name") or f"hero_{hid}")

                    row: dict[str, Any] = {
                        "snapshot_date": snap_date,
                        "rank_tier": rank_tier,
                        "days_window": days_window,
                        "hero_id": hid,
                        "hero_name": hero_name,
                        "win_rate": _safe_float(
                            rec.get("main_hero_win_rate") or rec.get("win_rate")
                        ),
                        "pick_rate": _safe_float(
                            rec.get("main_hero_appearance_rate")
                            or rec.get("appearance_rate")
                            or rec.get("pick_rate")
                        ),
                        "ban_rate": _safe_float(
                            rec.get("main_hero_ban_rate") or rec.get("ban_rate")
                        ),
                    }
                    row.update(_extract_extra_scalars(rec, _CORE_RANK_KEYS))
                    rank_rows.append(row)

                    sub_list = rec.get("sub_hero")
                    if isinstance(sub_list, list):
                        for order_idx, sub in enumerate(sub_list, start=1):
                            sub_dict = _unwrap_nested(sub)
                            sub_hero_meta = _unwrap_nested(sub_dict.get("hero"))
                            sub_id = extract_hero_id(sub_dict) or extract_hero_id(sub_hero_meta)
                            if sub_id is None:
                                continue
                            sub_name = (
                                sub_hero_meta.get("name")
                                or sub_dict.get("name")
                                or f"hero_{sub_id}"
                            )
                            subhero_rows.append(
                                {
                                    "snapshot_date": snap_date,
                                    "rank_tier": rank_tier,
                                    "days_window": days_window,
                                    "hero_id": hid,
                                    "sub_hero_id": sub_id,
                                    "sub_hero_name": str(sub_name),
                                    "sub_hero_head_url": str(
                                        sub_hero_meta.get("head") or sub_dict.get("head") or ""
                                    ),
                                    "increase_win_rate": _safe_float(
                                        sub_dict.get("increase_win_rate")
                                    ),
                                    "sub_win_rate": _safe_float(sub_dict.get("hero_win_rate")),
                                    "sub_appearance_rate": _safe_float(
                                        sub_dict.get("hero_appearance_rate")
                                    ),
                                    "rank_order": order_idx,
                                }
                            )

        if not rank_rows:
            return self._empty_rank_frames()

        rank_df = pd.DataFrame(rank_rows).drop_duplicates(
            subset=["snapshot_date", "rank_tier", "days_window", "hero_id"],
            keep="last",
        )
        sub_df = pd.DataFrame(
            subhero_rows,
            columns=[
                "snapshot_date",
                "rank_tier",
                "days_window",
                "hero_id",
                "sub_hero_id",
                "sub_hero_name",
                "sub_hero_head_url",
                "increase_win_rate",
                "sub_win_rate",
                "sub_appearance_rate",
                "rank_order",
            ],
        )
        return rank_df, sub_df

    def _build_matchup_table(self, *, include_history: bool = False) -> pd.DataFrame:
        rows: list[dict[str, Any]] = []
        cols = [
            "snapshot_date",
            "rank_tier",
            "days_window",
            "relation_type",
            "rank_side",
            "rank_order",
            "hero_id",
            "target_hero_id",
            "increase_win_rate",
            "win_rate",
            "appearance_rate",
        ]
        snap_dirs = self._select_snapshot_dirs(
            self.paths.raw_matchups_dir, include_history=include_history
        )
        if not snap_dirs:
            return pd.DataFrame(columns=cols)

        for snap_dir in snap_dirs:
            for json_file in sorted(snap_dir.glob("hero_*.json")):
                payload = json.loads(json_file.read_text(encoding="utf-8"))
                snap_date = str(payload.get("snapshot_date") or snap_dir.name)
                rank_tier = str(payload.get("rank") or "unknown")
                days_window = int(payload.get("days") or 0)
                hero_id = payload.get("hero_id")
                rel_type = str(payload.get("endpoint") or "hero_counter")

                for rec in payload.get("records", []):
                    for key, side in (
                        ("sub_hero", "best"),
                        ("sub_hero_last", "worst"),
                        ("records", "best"),
                    ):
                        nested = rec.get(key)
                        if isinstance(nested, list):
                            for order_idx, item in enumerate(nested, start=1):
                                item_dict = _unwrap_nested(item)
                                target_id = extract_hero_id(item_dict)
                                if target_id is None or hero_id is None:
                                    continue
                                rows.append(
                                    {
                                        "snapshot_date": snap_date,
                                        "rank_tier": rank_tier,
                                        "days_window": days_window,
                                        "relation_type": f"{rel_type}:{key}",
                                        "rank_side": side,
                                        "rank_order": order_idx,
                                        "hero_id": int(hero_id),
                                        "target_hero_id": target_id,
                                        "increase_win_rate": _safe_float(
                                            item_dict.get("increase_win_rate")
                                        ),
                                        "win_rate": _safe_float(item_dict.get("hero_win_rate")),
                                        "appearance_rate": _safe_float(
                                            item_dict.get("hero_appearance_rate")
                                        ),
                                    }
                                )
                    target_id = extract_hero_id(rec)
                    if target_id is not None and hero_id is not None and target_id != int(hero_id):
                        rows.append(
                            {
                                "snapshot_date": snap_date,
                                "rank_tier": rank_tier,
                                "days_window": days_window,
                                "relation_type": rel_type,
                                "rank_side": "direct",
                                "rank_order": 1,
                                "hero_id": int(hero_id),
                                "target_hero_id": target_id,
                                "increase_win_rate": _safe_float(rec.get("increase_win_rate")),
                                "win_rate": _safe_float(rec.get("hero_win_rate")),
                                "appearance_rate": _safe_float(rec.get("hero_appearance_rate")),
                            }
                        )

        return pd.DataFrame(rows, columns=cols)

    @staticmethod
    def _empty_rank_frames() -> tuple[pd.DataFrame, pd.DataFrame]:
        rank_cols = [
            "snapshot_date",
            "rank_tier",
            "days_window",
            "hero_id",
            "hero_name",
            "win_rate",
            "pick_rate",
            "ban_rate",
        ]
        sub_cols = [
            "snapshot_date",
            "rank_tier",
            "days_window",
            "hero_id",
            "sub_hero_id",
            "sub_hero_name",
            "sub_hero_head_url",
            "increase_win_rate",
            "sub_win_rate",
            "sub_appearance_rate",
            "rank_order",
        ]
        return pd.DataFrame(columns=rank_cols), pd.DataFrame(columns=sub_cols)

    @staticmethod
    def _validate_tables(tables: dict[str, pd.DataFrame]) -> None:
        heroes_df = tables["heroes"]
        if not heroes_df.empty and heroes_df["hero_id"].isna().any():
            raise ValueError("Invalid heroes dataset: null hero_id detected.")
        rank_df = tables["hero_rank_stats"]
        if not rank_df.empty and rank_df["hero_id"].isna().any():
            raise ValueError("Invalid hero_rank_stats dataset: null hero_id detected.")
