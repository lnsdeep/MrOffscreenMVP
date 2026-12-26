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


def test_dataset_builder_auto_evolves_schema_and_writes_meta_json(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()

    daily_dir = paths.raw_daily_dir / "latest"
    daily_dir.mkdir(parents=True, exist_ok=True)
    (daily_dir / "rank_glory_7d.json").write_text(
        json.dumps(
            {
                "snapshot_date": "2026-11-28",
                "rank": "glory",
                "days": 7,
                "records": [
                    {
                        "main_heroid": 1,
                        "main_hero": {"data": {"name": "Miya"}},
                        "main_hero_win_rate": 0.51,
                        "main_hero_appearance_rate": 0.02,
                        "main_hero_ban_rate": 0.01,
                        "new_upstream_metric": 42.5,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    DatasetBuilder(paths).build()
    rank_df = pd.read_parquet(paths.processed_dir / "hero_rank_stats.parquet")
    assert "extra_new_upstream_metric" in rank_df.columns
    assert float(rank_df.loc[0, "extra_new_upstream_metric"]) == 42.5

    meta = json.loads(paths.processed_meta_file.read_text(encoding="utf-8"))
    assert "hero_rank_stats" in meta["tables"]
    assert "extra_new_upstream_metric" in meta["tables"]["hero_rank_stats"]["columns"]


def test_dataset_builder_ingests_hero_combos(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()

    combos_dir = paths.raw_static_dir / "combos"
    combos_dir.mkdir(parents=True, exist_ok=True)
    (combos_dir / "18.json").write_text(
        json.dumps(
            {
                "hero_id": 18,
                "records": [
                    {
                        "_id": "combo_1",
                        "title": "Burst Chase",
                        "desc": "Use Skill 2 to close gap, then 1 + Ultimate.",
                        "skill_id": [1802, 1801, 1803],
                    },
                    {
                        "id": "combo_2",
                        "title": "Poke",
                        "desc": "Skill 1 wave clear.",
                        "skill_ids": [{"skillid": 1801}, {"id": 1802}],
                    },
                ],
            }
        ),
        encoding="utf-8",
    )

    report = DatasetBuilder(paths).build()
    assert report.table_rows["hero_combos"] == 2

    combos_df = pd.read_csv(paths.processed_dir / "hero_combos.csv")
    assert list(combos_df.columns) == [
        "hero_id",
        "combo_id",
        "title",
        "desc",
        "skill_ids",
        "skill_icons",
    ]
    assert len(combos_df) == 2
    assert int(combos_df.loc[0, "hero_id"]) == 18
    assert combos_df.loc[0, "combo_id"] == "combo_1"
    assert combos_df.loc[0, "title"] == "Burst Chase"
    assert combos_df.loc[0, "skill_ids"] == "1802|1801|1803"
    assert combos_df.loc[1, "skill_ids"] == "1801|1802"

    if importlib.util.find_spec("pyarrow") is not None:
        combos_pq = pd.read_parquet(paths.processed_dir / "hero_combos.parquet")
        assert list(combos_pq.columns) == [
            "hero_id",
            "combo_id",
            "title",
            "desc",
            "skill_ids",
            "skill_icons",
        ]
        assert len(combos_pq) == 2


def test_dataset_builder_prefers_nested_combo_skillid_and_icon(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    combos_dir = paths.raw_static_dir / "combos"
    combos_dir.mkdir(parents=True, exist_ok=True)
    (combos_dir / "134.json").write_text(
        json.dumps(
            {
                "hero_id": 134,
                "records": [
                    {
                        "_id": "c-134",
                        "hero_id": 134,
                        "title": "TEAMFIGHT COMBOS",
                        "desc": "Use S3 then S2.",
                        "skill_id": [
                            {
                                "id": 122639,
                                "data": {
                                    "skillid": 13430,
                                    "skillicon": "https://cdn.example/s3.png",
                                },
                            },
                            {
                                "id": 122642,
                                "data": {
                                    "skillid": 13420,
                                    "skillicon": "https://cdn.example/s2.png",
                                },
                            },
                        ],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    DatasetBuilder(paths).build()
    df = pd.read_csv(paths.processed_dir / "hero_combos.csv")
    assert df.loc[0, "skill_ids"] == "13430|13420"
    assert df.loc[0, "skill_icons"] == "https://cdn.example/s3.png|https://cdn.example/s2.png"


def test_dataset_builder_backfills_precision_hard_cc_skill_tags(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()

    (paths.raw_static_dir / "heroes_catalog.json").write_text(
        json.dumps(
            {
                "records": [
                    {
                        "hero_id": 1,
                        "hero": {
                            "data": {
                                "name": "GrangerTest",
                                "sortlabel": ["Marksman"],
                                "roadsortlabel": ["Gold Lane"],
                                "heroskilllist": [
                                    {
                                        "skilllist": [
                                            {
                                                "skillname": "S1",
                                                "skilldesc": (
                                                    "<font>Slows enemies by 30%</font> and dashes."
                                                ),
                                                "skilltag": [],
                                            }
                                        ]
                                    }
                                ],
                            }
                        },
                    },
                    {
                        "hero_id": 2,
                        "hero": {
                            "data": {
                                "name": "FannyTest",
                                "sortlabel": ["Assassin"],
                                "roadsortlabel": ["Jungle"],
                                "heroskilllist": [
                                    {
                                        "skilllist": [
                                            {
                                                "skillname": "Cable",
                                                "skilldesc": (
                                                    "Shoots a cable, pulling herself toward a wall."
                                                ),
                                                "skilltag": [],
                                            }
                                        ]
                                    }
                                ],
                            }
                        },
                    },
                    {
                        "hero_id": 3,
                        "hero": {
                            "data": {
                                "name": "FrancoTest",
                                "sortlabel": ["Tank"],
                                "roadsortlabel": ["Roam"],
                                "heroskilllist": [
                                    {
                                        "skilllist": [
                                            {
                                                "skillname": "Hook",
                                                "skilldesc": (
                                                    "Launches an iron hook and suppresses target."
                                                ),
                                                "skilltag": [],
                                            }
                                        ]
                                    }
                                ],
                            }
                        },
                    },
                    {
                        "hero_id": 4,
                        "hero": {
                            "data": {
                                "name": "LesleyTest",
                                "sortlabel": ["Marksman"],
                                "roadsortlabel": ["Gold Lane"],
                                "heroskilllist": [
                                    {
                                        "skilllist": [
                                            {
                                                "skillname": "Passive",
                                                "skilldesc": (
                                                    "Deals True Damage and grants a shield."
                                                ),
                                                "skilltag": [],
                                            }
                                        ]
                                    }
                                ],
                            }
                        },
                    },
                ]
            }
        ),
        encoding="utf-8",
    )

    DatasetBuilder(paths).build()
    heroes_df = pd.read_parquet(paths.processed_dir / "heroes.parquet").set_index("hero_id")

    # Plain slows & self-pulls MUST NOT be tagged as hard "cc".
    assert heroes_df.loc[1, "skill_tags"] == "mobility|soft_cc"
    assert heroes_df.loc[2, "skill_tags"] == ""
    assert heroes_df.loc[3, "skill_tags"] == "cc"
    assert heroes_df.loc[4, "skill_tags"] == "sustain|true_dmg"
