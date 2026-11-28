"""Unit tests for DatasetBuilder normalization and atomic staging promotion."""

from __future__ import annotations

import importlib.util
import json

import pandas as pd

from mlbb_ds.config import ProjectPaths
from mlbb_ds.dataset.builder import DatasetBuilder


def test_dataset_builder_normalizes_all_tables_and_cleans_staging(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()

    (paths.raw_static_dir / "heroes_catalog.json").write_text(
        json.dumps(
            {
                "records": [
                    {
                        "hero_id": 18,
                        "hero": {
                            "data": {
                                "name": "Cyclops",
                                "sortlabel": ["Mage"],
                                "roadsortlabel": ["Mid Lane"],
                                "head": "https://akmweb.youngjoygame.com/cyclops_head.png",
                                "painting": "https://akmweb.youngjoygame.com/cyclops_art.png",
                                "story": "Stars are my eyes.",
                                "heroskilllist": [
                                    {
                                        "skilllist": [
                                            {
                                                "skillname": "Stardust Shock",
                                                "skillcd&cost": "9.0s",
                                                "skilldesc": "Deals magic damage.",
                                                "skillicon": "https://akmweb.youngjoygame.com/s1.png",
                                                "skilltag": ["Burst"],
                                            }
                                        ]
                                    }
                                ],
                            }
                        },
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    daily_dir = paths.raw_daily_dir / "2026-11-28"
    daily_dir.mkdir(parents=True, exist_ok=True)
    (daily_dir / "rank_glory_7d.json").write_text(
        json.dumps(
            {
                "snapshot_date": "2026-11-28",
                "rank": "glory",
                "days": 7,
                "records": [
                    {
                        "main_heroid": 18,
                        "main_hero": {"data": {"name": "Cyclops"}},
                        "main_hero_win_rate": 0.525,
                        "main_hero_appearance_rate": 0.018,
                        "main_hero_ban_rate": 0.004,
                        "sub_hero": [
                            {
                                "heroid": 17,
                                "hero": {"data": {"name": "Fanny", "head": "https://akmweb.youngjoygame.com/fanny.png"}},
                                "increase_win_rate": -0.032,
                                "hero_win_rate": 0.51,
                                "hero_appearance_rate": 0.02,
                            }
                        ],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    report = DatasetBuilder(paths).build()

    assert not paths.staging_dir.exists()
    assert report.table_rows["heroes"] == 1
    assert report.table_rows["hero_images"] == 2
    assert report.table_rows["hero_skills"] == 1
    assert report.table_rows["hero_rank_stats"] == 1
    assert report.table_rows["hero_rank_subheroes"] == 1
    assert report.table_rows["hero_matchups"] == 0

    heroes_df = pd.read_csv(paths.processed_dir / "heroes.csv")
    assert heroes_df.loc[0, "primary_lane"] == "mid"
    assert heroes_df.loc[0, "name"] == "Cyclops"

    if importlib.util.find_spec("pyarrow") is not None:
        heroes_pq = pd.read_parquet(paths.processed_dir / "heroes.parquet")
        assert heroes_pq.loc[0, "name"] == "Cyclops"

    rank_df = pd.read_csv(paths.processed_dir / "hero_rank_stats.csv")
    assert rank_df.loc[0, "rank_tier"] == "glory"
    assert float(rank_df.loc[0, "win_rate"]) == 0.525


def test_dataset_builder_builds_minimal_heroes_from_rank_tables_only(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()

    daily_dir = paths.raw_daily_dir / "2026-11-28"
    daily_dir.mkdir(parents=True, exist_ok=True)
    (daily_dir / "rank_all_1d.json").write_text(
        json.dumps(
            {
                "snapshot_date": "2026-11-28",
                "rank": "all",
                "days": 1,
                "records": [
                    {
                        "main_heroid": 1,
                        "main_hero": {"data": {"name": "Miya"}},
                        "main_hero_win_rate": 0.501,
                        "main_hero_appearance_rate": 0.035,
                        "main_hero_ban_rate": 0.002,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    report = DatasetBuilder(paths).build()
    assert report.table_rows["heroes"] == 1
    assert report.table_rows["hero_rank_stats"] == 1
