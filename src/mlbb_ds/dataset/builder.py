"""Normalizes raw Phase 1 snapshots into validated Parquet and CSV datasets."""

from __future__ import annotations

import importlib.util
import json
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pandas as pd

from mlbb_ds.config import LANE_ALIASES, ProjectPaths
from mlbb_ds.scraper.collectors import extract_hero_id
from mlbb_ds.scraper.models import unwrap_gms_record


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


@dataclass(slots=True)
class BuildReport:
    """Row counts and output files produced by DatasetBuilder."""

    table_rows: dict[str, int] = field(default_factory=dict)
    output_files: list[Path] = field(default_factory=list)


class DatasetBuilder:
    """Transforms immutable raw JSON snapshots into staged, validated Parquet/CSV tables."""

    def __init__(self, paths: ProjectPaths) -> None:
        self.paths = paths

    def build(self) -> BuildReport:
        """Build all Phase 1 tables in ``.staging/``, validate, and promote atomically."""
        self.paths.ensure_base_dirs()
        staging = self.paths.staging_dir
        if staging.exists():
            shutil.rmtree(staging)
        staging.mkdir(parents=True, exist_ok=True)

        heroes_df, images_df, skills_df = self._build_static_tables()
        rank_stats_df, rank_subheroes_df = self._build_rank_tables()
        matchups_df = self._build_matchup_table()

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
                    head_url="",
                    portrait_url="",
                    story="",
                )
            )

        tables: dict[str, pd.DataFrame] = {
            "heroes": heroes_df,
            "hero_images": images_df,
            "hero_skills": skills_df,
            "hero_rank_stats": rank_stats_df,
            "hero_rank_subheroes": rank_subheroes_df,
            "hero_matchups": matchups_df,
        }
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

        for staged_file in staged_files:
            target = self.paths.processed_dir / staged_file.name
            staged_file.replace(target)
            report.output_files.append(target)

        shutil.rmtree(staging, ignore_errors=True)
        return report

    def _build_static_tables(self) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
        hero_rows: dict[int, dict[str, Any]] = {}
        image_rows: list[dict[str, Any]] = []
        skill_rows: list[dict[str, Any]] = []
        seen_images: set[tuple[int, str]] = set()

        catalog_path = self.paths.raw_static_dir / "heroes_catalog.json"
        if catalog_path.exists():
            payload = json.loads(catalog_path.read_text(encoding="utf-8"))
            for rec in payload.get("records", []):
                self._ingest_static_record(rec, hero_rows, image_rows, skill_rows, seen_images)

        details_dir = self.paths.raw_static_dir / "details"
        if details_dir.exists():
            for detail_file in sorted(details_dir.glob("*.json")):
                payload = json.loads(detail_file.read_text(encoding="utf-8"))
                for rec in payload.get("records", []):
                    self._ingest_static_record(rec, hero_rows, image_rows, skill_rows, seen_images)

        heroes_df = pd.DataFrame(
            list(hero_rows.values()),
            columns=[
                "hero_id",
                "name",
                "roles",
                "lanes",
                "primary_lane",
                "speciality",
                "head_url",
                "portrait_url",
                "story",
            ],
        )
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
        return heroes_df, images_df, skills_df

    def _ingest_static_record(
        self,
        rec: dict[str, Any],
        hero_rows: dict[int, dict[str, Any]],
        image_rows: list[dict[str, Any]],
        skill_rows: list[dict[str, Any]],
        seen_images: set[tuple[int, str]],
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

        head_url = str(hero_obj.get("head") or rec.get("head") or "")
        portrait_url = str(hero_obj.get("painting") or rec.get("painting") or "")
        story = str(hero_obj.get("story") or rec.get("story") or "")
        name = str(hero_obj.get("name") or rec.get("name") or f"hero_{hid}")

        existing = hero_rows.get(hid, {})
        hero_rows[hid] = {
            "hero_id": hid,
            "name": name or existing.get("name", ""),
            "roles": "|".join(roles) if roles else existing.get("roles", ""),
            "lanes": "|".join(lanes) if lanes else existing.get("lanes", ""),
            "primary_lane": lanes[0] if lanes else existing.get("primary_lane", ""),
            "speciality": "|".join(speciality) if speciality else existing.get("speciality", ""),
            "head_url": head_url or existing.get("head_url", ""),
            "portrait_url": portrait_url or existing.get("portrait_url", ""),
            "story": story or existing.get("story", ""),
        }

        for field_name, asset_kind in (
            ("head", "head"),
            ("head_big", "head_big"),
            ("smallmap", "smallmap"),
            ("painting", "portrait"),
            ("squarehead", "squarehead"),
            ("squarehead_big", "squarehead_big"),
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
                            "local_path": str(local_path.relative_to(self.paths.root)),
                            "exists_locally": local_path.exists(),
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

    def _build_rank_tables(self) -> tuple[pd.DataFrame, pd.DataFrame]:
        rank_rows: list[dict[str, Any]] = []
        subhero_rows: list[dict[str, Any]] = []

        if not self.paths.raw_daily_dir.exists():
            return self._empty_rank_frames()

        for day_dir in sorted(self.paths.raw_daily_dir.iterdir()):
            if not day_dir.is_dir():
                continue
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

                    rank_rows.append(
                        {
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
                    )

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

    def _build_matchup_table(self) -> pd.DataFrame:
        rows: list[dict[str, Any]] = []
        cols = [
            "snapshot_date",
            "rank_tier",
            "days_window",
            "relation_type",
            "hero_id",
            "target_hero_id",
            "increase_win_rate",
            "win_rate",
            "appearance_rate",
        ]
        if not self.paths.raw_matchups_dir.exists():
            return pd.DataFrame(columns=cols)

        for snap_dir in sorted(self.paths.raw_matchups_dir.iterdir()):
            if not snap_dir.is_dir():
                continue
            for json_file in sorted(snap_dir.glob("hero_*.json")):
                payload = json.loads(json_file.read_text(encoding="utf-8"))
                snap_date = str(payload.get("snapshot_date") or snap_dir.name)
                rank_tier = str(payload.get("rank") or "unknown")
                days_window = int(payload.get("days") or 0)
                hero_id = payload.get("hero_id")
                rel_type = str(payload.get("endpoint") or "hero_counter")

                for rec in payload.get("records", []):
                    for key in ("sub_hero", "sub_hero_last", "records"):
                        nested = rec.get(key)
                        if isinstance(nested, list):
                            for item in nested:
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
