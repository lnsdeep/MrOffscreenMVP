"""Unit tests for compact browser JSON web export (`web_export.py` & CLI `export-web`)."""

from __future__ import annotations

import base64
import gzip
import hashlib
import json
import shutil
from pathlib import Path

import pandas as pd
import pytest
from typer.testing import CliRunner

from mlbb_ds.analytics.draft_engine import DraftEngine
from mlbb_ds.analytics.matchup_model import build_matchup_matrices
from mlbb_ds.analytics.tier_list import build_tier_lists
from mlbb_ds.analytics.web_export import export_web_bundle
from mlbb_ds.cli import app
from mlbb_ds.config import ProjectPaths
from mlbb_ds.dataset.builder import DatasetBuilder


def _seed_sample_dataset(paths: ProjectPaths) -> None:
    paths.ensure_base_dirs()
    heroes = [
        (1, "Miya", "Marksman", "gold", "Buff|Damage", "strong", 3, "weak", 2),
        (2, "Belerick", "Tank", "roam", "CC|Reduce DMG", "strong", 1, "weak", 4),
        (3, "Saber", "Assassin", "jungle", "Burst|Charge", "strong", 4, "weak", 1),
        (4, "Eudora", "Mage", "mid", "Burst|CC", "strong", 5, "weak", 2),
        (5, "Tigreal", "Tank|Support", "roam", "CC|Charge", "assist", 1, "weak", 3),
        (6, "Melissa", "Marksman", "gold", "Damage|Shield", "strong", 3, "weak", 2),
        (7, "Terizla", "Fighter", "exp", "CC|AOE", "assist", 4, "weak", 6),
        (8, "Valentina", "Mage", "mid", "Burst|Mobility", "strong", 4, "weak", 5),
        (9, "Fanny", "Assassin", "jungle", "Mobility|Burst", "strong", 1, "weak", 2),
        (10, "Estes", "Support", "roam", "Heal|Buff", "assist", 1, "weak", 4),
    ]
    details_dir = paths.raw_static_dir / "details"
    details_dir.mkdir(parents=True, exist_ok=True)
    for hid, name, roles, lane, tags, rel_a, tgt_a, rel_b, tgt_b in heroes:
        (details_dir / f"{hid}.json").write_text(
            json.dumps(
                {
                    "hero_id": hid,
                    "records": [
                        {
                            "hero_id": hid,
                            "hero": {
                                "data": {
                                    "name": name,
                                    "sortlabel": roles.split("|"),
                                    "roadsortlabel": [lane],
                                    "speciality": ["Damage"],
                                    "difficulty": 5,
                                    "abilityshow": ["40", "60", "50", "50"],
                                    "heroskilllist": [
                                        {
                                            "skilllist": [
                                                {
                                                    "skillname": f"{name} Skill",
                                                    "skilltag": tags.split("|"),
                                                }
                                            ]
                                        }
                                    ],
                                }
                            },
                            "relation": {
                                rel_a: {"target_hero_id": [tgt_a], "desc": "test"},
                                rel_b: {"target_hero_id": [tgt_b], "desc": "test"},
                            },
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )

    latest_daily = paths.raw_daily_dir / "latest"
    latest_daily.mkdir(parents=True, exist_ok=True)
    glory_1d_records = [
        {
            "main_heroid": hid,
            "main_hero": {"data": {"name": name}},
            "main_hero_win_rate": 0.56 if hid in (6, 8, 9) else 0.48,
            "main_hero_appearance_rate": 0.03 if hid in (6, 8, 9) else 0.01,
            "main_hero_ban_rate": 0.40 if hid in (8, 9) else 0.02,
            "sub_hero": [
                {"heroid": tgt_a, "increase_win_rate": 0.035},
                {"heroid": tgt_b, "increase_win_rate": -0.032},
            ],
        }
        for hid, name, _, _, _, _, tgt_a, _, tgt_b in heroes
    ]
    epic_30d_records = [
        {
            "main_heroid": hid,
            "main_hero": {"data": {"name": name}},
            "main_hero_win_rate": 0.57 if hid in (1, 4, 10) else 0.47,
            "main_hero_appearance_rate": 0.04 if hid in (1, 4, 10) else 0.01,
            "main_hero_ban_rate": 0.45 if hid == 10 else 0.01,
            "sub_hero": [
                {"heroid": tgt_a, "increase_win_rate": 0.030},
            ],
        }
        for hid, name, _, _, _, _, tgt_a, _, _ in heroes
    ]
    (latest_daily / "rank_glory_1d.json").write_text(
        json.dumps(
            {
                "snapshot_date": "2026-11-28",
                "rank": "glory",
                "days": 1,
                "records": glory_1d_records,
            }
        ),
        encoding="utf-8",
    )
    (latest_daily / "rank_epic_30d.json").write_text(
        json.dumps(
            {
                "snapshot_date": "2026-11-28",
                "rank": "epic",
                "days": 30,
                "records": epic_30d_records,
            }
        ),
        encoding="utf-8",
    )

    matchups_dir = paths.raw_matchups_dir / "latest"
    matchups_dir.mkdir(parents=True, exist_ok=True)
    (matchups_dir / "hero_synergy_glory_1d_1.json").write_text(
        json.dumps(
            {
                "snapshot_date": "2026-11-28",
                "rank": "glory",
                "days": 1,
                "hero_id": 1,
                "endpoint": "hero_synergy",
                "records": [
                    {
                        "sub_hero": [{"heroid": 5, "increase_win_rate": 0.025}],
                        "sub_hero_last": [{"heroid": 6, "increase_win_rate": -0.095}],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    DatasetBuilder(paths).build()


def _seed_full_web_fixture(paths: ProjectPaths) -> None:
    _seed_sample_dataset(paths)

    combos_dir = paths.raw_static_dir / "combos"
    combos_dir.mkdir(parents=True, exist_ok=True)
    (combos_dir / "1.json").write_text(
        json.dumps(
            {
                "hero_id": 1,
                "records": [
                    {
                        "_id": "c_miya_1",
                        "title": "Ambush Burst",
                        "desc": "Ultimate into Skill 2 root and Skill 1.",
                        "skill_id": [103, 102, 101],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    hero1_dir = paths.assets_heroes_dir / "1"
    hero1_dir.mkdir(parents=True, exist_ok=True)
    (hero1_dir / "head.png").write_bytes(b"\x89PNG\r\n\x1a\nfake-head")
    (hero1_dir / "head_big.jpg").write_bytes(b"\xff\xd8\xff\xe0fake-head-big")
    (hero1_dir / "smallmap.png").write_bytes(b"\x89PNG\r\n\x1a\nfake-smallmap")

    DatasetBuilder(paths).build()

    images_df = pd.DataFrame(
        [
            {
                "hero_id": 1,
                "asset_kind": "head",
                "url": "https://cdn.example/1/head.png",
                "local_path": "assets/heroes/1/head.png",
                "exists_locally": True,
            },
            {
                "hero_id": 1,
                "asset_kind": "head_big",
                "url": "https://cdn.example/1/head_big.jpg",
                "local_path": "assets/heroes/1/head_big.jpg",
                "exists_locally": True,
            },
            {
                "hero_id": 1,
                "asset_kind": "smallmap",
                "url": "https://cdn.example/1/smallmap.png",
                "local_path": "assets/heroes/1/smallmap.png",
                "exists_locally": True,
            },
            {
                "hero_id": 1,
                "asset_kind": "portrait",
                "url": "https://cdn.example/1/portrait.webp",
                "local_path": "assets/heroes/1/portrait.webp",
                "exists_locally": True,
            },
        ]
    )
    images_df.to_parquet(paths.processed_dir / "hero_images.parquet", index=False)
    images_df.to_csv(paths.processed_dir / "hero_images.csv", index=False)

    build_tier_lists(paths)
    build_matchup_matrices(paths)


def test_web_export_determinism_budget_bitsets_and_images(tmp_path: Path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_full_web_fixture(paths)

    report_1 = export_web_bundle(paths)
    first_bytes = {p.name: p.read_bytes() for p in report_1.output_files}

    report_2 = export_web_bundle(paths)
    second_bytes = {p.name: p.read_bytes() for p in report_2.output_files}

    assert set(first_bytes.keys()) == {
        "manifest.min.json",
        "heroes.min.json",
        "tier_lists.min.json",
        "matrices.min.json",
        "hero_details.min.json",
    }
    assert first_bytes == second_bytes
    assert report_1.boot_gzip_bytes == report_2.boot_gzip_bytes
    assert report_1.boot_gzip_bytes < 200 * 1024

    manifest = json.loads(first_bytes["manifest.min.json"].decode("utf-8"))
    boot_files = (
        "manifest.min.json",
        "heroes.min.json",
        "tier_lists.min.json",
        "matrices.min.json",
    )
    actual_boot_gz = sum(
        len(gzip.compress(first_bytes[name], compresslevel=9, mtime=0)) for name in boot_files
    )
    assert abs(manifest["boot_gzip_bytes"] - actual_boot_gz) <= 1
    assert report_1.boot_gzip_bytes == actual_boot_gz
    assert manifest["hero_count"] == 10

    for key, fname in (
        ("heroes", "heroes.min.json"),
        ("tier_lists", "tier_lists.min.json"),
        ("matrices", "matrices.min.json"),
        ("hero_details", "hero_details.min.json"),
    ):
        entry = manifest["files"][key]
        assert entry["bytes"] == len(first_bytes[fname])
        assert entry["sha256"] == hashlib.sha256(first_bytes[fname]).hexdigest()

    heroes_json = json.loads(first_bytes["heroes.min.json"].decode("utf-8"))
    assert list(heroes_json.keys()) == [str(i) for i in range(1, 11)]
    hero1 = heroes_json["1"]
    assert hero1["images"] == {
        "head": "assets/heroes/1/head.png",
        "head_big": "assets/heroes/1/head_big.jpg",
    }
    for h_obj in heroes_json.values():
        for lp in h_obj["images"].values():
            assert (paths.root / lp).is_file()

    tier_json = json.loads(first_bytes["tier_lists.min.json"].decode("utf-8"))
    assert tier_json["rate_scale"] == 10000
    assert tier_json["pick_scale"] == 100000
    assert tier_json["score_scale"] == 100
    assert "lane_tiers" not in tier_json
    assert "role_tiers" not in tier_json
    assert "glory:1" in tier_json["slices"]
    glory_slice = tier_json["slices"]["glory:1"]
    assert set(glory_slice.keys()) == {
        "hero_id",
        "win_rate_i",
        "pick_rate_i",
        "ban_rate_i",
        "smoothed_wr_i",
        "meta_score_i",
        "tier",
    }
    assert all(len(col) == 10 for col in glory_slice.values())

    mat_json = json.loads(first_bytes["matrices.min.json"].decode("utf-8"))
    hero_ids = mat_json["hero_ids"]
    n = len(hero_ids)
    assert hero_ids == sorted(hero_ids)
    scale = mat_json["scale"]
    assert scale == 10000
    for i in range(n):
        assert mat_json["counter_base"][i * n + i] == 0
        assert mat_json["synergy_base"][i * n + i] == 0

    id_to_idx = {hid: idx for idx, hid in enumerate(hero_ids)}
    c_bits = base64.b64decode(mat_json["counter_observed_bits"])
    s_bits = base64.b64decode(mat_json["synergy_observed_bits"])
    assert len(c_bits) == (n * n + 7) // 8
    assert len(s_bits) == (n * n + 7) // 8

    c_df = pd.read_parquet(paths.analytics_dir / "counter_matrix_base.parquet")
    for row in c_df.itertuples(index=False):
        ia, ib = id_to_idx[int(row.hero_id)], id_to_idx[int(row.opponent_id)]
        idx = ia * n + ib
        assert abs((mat_json["counter_base"][idx] / scale) - float(row.counter_score)) <= 0.0001
        decoded_bit = (c_bits[idx >> 3] >> (idx & 7)) & 1
        assert decoded_bit == (1 if row.source == "observed" else 0)

    s_df = pd.read_parquet(paths.analytics_dir / "synergy_matrix_base.parquet")
    for row in s_df.itertuples(index=False):
        ia, ib = id_to_idx[int(row.hero_id)], id_to_idx[int(row.ally_id)]
        idx = ia * n + ib
        assert abs((mat_json["synergy_base"][idx] / scale) - float(row.synergy_score)) <= 0.0001
        decoded_bit = (s_bits[idx >> 3] >> (idx & 7)) & 1
        assert decoded_bit == (1 if row.source == "observed" else 0)

    engine = DraftEngine(paths)
    for slice_key, ov in mat_json["slice_overrides"].items():
        rank_tier, days_str = slice_key.split(":")
        days_window = int(days_str)
        c_ov = {
            (ia, ib): d
            for ia, ib, d in zip(
                ov["counter"]["ia"],
                ov["counter"]["ib"],
                ov["counter"]["delta"],
                strict=True,
            )
        }
        s_ov = {
            (ia, ib): d
            for ia, ib, d in zip(
                ov["synergy"]["ia"],
                ov["synergy"]["ib"],
                ov["synergy"]["delta"],
                strict=True,
            )
        }
        for (a, b), val in engine._get_counter_map(rank_tier, days_window).items():
            ia, ib = id_to_idx[a], id_to_idx[b]
            reconstructed = (mat_json["counter_base"][ia * n + ib] + c_ov.get((ia, ib), 0)) / scale
            assert abs(reconstructed - val) <= 0.0001
        for (a, b), val in engine._get_synergy_map(rank_tier, days_window).items():
            ia, ib = id_to_idx[a], id_to_idx[b]
            reconstructed = (mat_json["synergy_base"][ia * n + ib] + s_ov.get((ia, ib), 0)) / scale
            assert abs(reconstructed - val) <= 0.0001

    details_json = json.loads(first_bytes["hero_details.min.json"].decode("utf-8"))
    assert len(details_json["1"]["skills"]) == 1
    assert details_json["1"]["combos"] == [
        {
            "combo_id": "c_miya_1",
            "title": "Ambush Burst",
            "desc": "Ultimate into Skill 2 root and Skill 1.",
            "skill_ids": ["103", "102", "101"],
        }
    ]
    assert details_json["1"]["relations"]["strong"] == [{"target_id": 3, "desc": "test"}]


def test_cli_export_web_and_analyze_flag(tmp_path: Path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_full_web_fixture(paths)

    runner = CliRunner()
    res_no_export = runner.invoke(
        app, ["analyze", "--no-export-web", "--root", str(tmp_path)]
    )
    assert res_no_export.exit_code == 0
    assert not (paths.web_dir / "manifest.min.json").exists()

    res_export = runner.invoke(app, ["export-web", "--root", str(tmp_path)])
    assert res_export.exit_code == 0
    assert (paths.web_dir / "manifest.min.json").exists()

    (paths.web_dir / "manifest.min.json").unlink()
    res_analyze = runner.invoke(app, ["analyze", "--root", str(tmp_path)])
    assert res_analyze.exit_code == 0
    assert (paths.web_dir / "manifest.min.json").exists()


def test_real_repo_web_bundle_within_budget_and_zero_broken_paths() -> None:
    repo_root = Path(__file__).resolve().parents[1]
    paths = ProjectPaths(root=repo_root)
    if not (paths.web_dir / "manifest.min.json").exists():
        pytest.skip("data/web/manifest.min.json not generated in workspace")

    manifest = json.loads((paths.web_dir / "manifest.min.json").read_text(encoding="utf-8"))
    assert manifest["boot_gzip_bytes"] < 200 * 1024

    tier_lists = json.loads((paths.web_dir / "tier_lists.min.json").read_text(encoding="utf-8"))
    assert "lane_tiers" not in tier_lists
    assert "role_tiers" not in tier_lists

    heroes = json.loads((paths.web_dir / "heroes.min.json").read_text(encoding="utf-8"))
    assert len(heroes) == manifest["hero_count"]
    for hero in heroes.values():
        for local_path in hero["images"].values():
            assert (repo_root / local_path).is_file()


def test_six_slice_hero_matchups_budget_stress(tmp_path: Path) -> None:
    repo_root = Path(__file__).resolve().parents[1]
    real_paths = ProjectPaths(root=repo_root)
    sim_paths = ProjectPaths(root=tmp_path)
    sim_paths.ensure_base_dirs()

    real_matchups_pq = real_paths.processed_dir / "hero_matchups.parquet"
    real_tier_pq = real_paths.analytics_dir / "tier_lists.parquet"

    if real_matchups_pq.exists() and real_tier_pq.exists():
        for src in real_paths.processed_dir.glob("*.parquet"):
            shutil.copy2(src, sim_paths.processed_dir / src.name)
        if real_paths.processed_meta_file.exists():
            shutil.copy2(real_paths.processed_meta_file, sim_paths.processed_meta_file)
        for src in real_paths.analytics_dir.glob("*.parquet"):
            shutil.copy2(src, sim_paths.analytics_dir / src.name)
        real_metrics = real_paths.analytics_dir / "model_metrics.json"
        if real_metrics.exists():
            shutil.copy2(real_metrics, sim_paths.analytics_dir / "model_metrics.json")

        images_pq = sim_paths.processed_dir / "hero_images.parquet"
        if images_pq.exists():
            images_df = pd.read_parquet(images_pq)
            for row in images_df.itertuples(index=False):
                if bool(getattr(row, "exists_locally", False)):
                    lp = str(getattr(row, "local_path", "") or "").replace("\\", "/")
                    if lp:
                        target = tmp_path / lp
                        target.parent.mkdir(parents=True, exist_ok=True)
                        target.touch()
    else:
        _seed_full_web_fixture(sim_paths)

    base_matchups = pd.read_parquet(sim_paths.processed_dir / "hero_matchups.parquet")
    assert not base_matchups.empty
    first_rank = base_matchups.iloc[0]["rank_tier"]
    first_days = int(base_matchups.iloc[0]["days_window"])
    template_slice = base_matchups[
        (base_matchups["rank_tier"] == first_rank)
        & (base_matchups["days_window"] == first_days)
    ].copy()

    target_slices = [
        ("glory", 7),
        ("glory", 30),
        ("honor", 7),
        ("honor", 30),
        ("mythic", 7),
        ("mythic", 30),
    ]
    cloned_parts: list[pd.DataFrame] = []
    for idx, (rank_tier, days_window) in enumerate(target_slices):
        part = template_slice.copy()
        part["rank_tier"] = rank_tier
        part["days_window"] = days_window
        part["increase_win_rate"] = (
            part["increase_win_rate"].astype("float64") + 0.003 * (idx + 1)
        ).clip(-0.15, 0.15)
        cloned_parts.append(part)

    six_slice_df = pd.concat(cloned_parts, ignore_index=True)
    six_slice_df.to_parquet(sim_paths.processed_dir / "hero_matchups.parquet", index=False)

    report = export_web_bundle(sim_paths)
    assert report.boot_gzip_bytes < 200 * 1024

    tier_json = json.loads((sim_paths.web_dir / "tier_lists.min.json").read_text(encoding="utf-8"))
    assert "lane_tiers" not in tier_json
    assert "role_tiers" not in tier_json

    mat_json = json.loads((sim_paths.web_dir / "matrices.min.json").read_text(encoding="utf-8"))
    for rank_tier, days_window in target_slices:
        key = f"{rank_tier}:{days_window}"
        assert key in mat_json["slice_overrides"]
        ov = mat_json["slice_overrides"][key]
        assert len(ov["counter"]["delta"]) > 0 or len(ov["synergy"]["delta"]) > 0


def test_hero_details_skill_desc_strips_font_and_stat_tokens(tmp_path: Path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_full_web_fixture(paths)

    skills_df = pd.DataFrame(
        [
            {
                "hero_id": 1,
                "skill_index": "0.0",
                "skill_name": "Moon Blessing",
                "skill_cd": "0",
                "skill_cost": "0",
                "skill_desc": (
                    '<font color="#fb1f1f">Deals 100 (+50% <1020>)</font> and '
                    '<FONT color="#00ff00">gains <1005>, <1030>, <1060>, <1070>, '
                    "<1997>, <1998>, and <1999>.</FONT>\n\n\nExtra line"
                ),
                "skill_icon_url": "https://cdn.example/skill.png",
                "tags": "Buff|Damage",
            }
        ]
    )
    skills_df.to_parquet(paths.processed_dir / "hero_skills.parquet", index=False)
    skills_df.to_csv(paths.processed_dir / "hero_skills.csv", index=False)

    export_web_bundle(paths)
    details = json.loads((paths.web_dir / "hero_details.min.json").read_text(encoding="utf-8"))
    desc = details["1"]["skills"][0]["desc"]

    assert "<font" not in desc.lower()
    assert "</font" not in desc.lower()
    for token in ("<1005>", "<1020>", "<1030>", "<1060>", "<1070>", "<1997>", "<1998>", "<1999>"):
        assert token not in desc
    assert "Max HP" in desc
    assert "Physical Attack" in desc
    assert "Magic Power" in desc
    assert "Physical Defense" in desc
    assert "Magic Defense" in desc
    assert "Lost HP" in desc
    assert "Hybrid Defense" in desc
    assert "\n\n\n" not in desc


def test_hero_builds_export_is_lazy_and_excluded_from_boot_budget(tmp_path: Path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_full_web_fixture(paths)

    pd.DataFrame(
        [
            {
                "equip_id": 3005,
                "name": "Windtalker",
                "gold_cost": 1880,
                "tier": "completed",
                "category_name": "Attack",
                "icon_local_path": "",
                "icon_url": "https://cdn.example/3005.png",
                "stats_clean": "+40% Attack Speed",
                "passives_clean": "Typhoon",
            }
        ]
    ).to_parquet(paths.processed_dir / "equipment.parquet", index=False)
    pd.DataFrame(
        [
            {
                "source_item_id": 3005,
                "source_name": "Windtalker",
                "mapped_equip_id": 3005,
                "mapped_equip_name": "Windtalker",
                "mapping_status": "exact_id",
                "gold_cost": 1880,
                "tier": "completed",
                "icon_local_path": "",
                "icon_url": "https://cdn.example/3005.png",
                "usage_count": 1,
            }
        ]
    ).to_parquet(paths.processed_dir / "build_item_mapping.parquet", index=False)
    pd.DataFrame(
        [
            {
                "emblem_id": 20012,
                "name": "Marksman",
                "attributes_clean": "+15% Attack Speed",
                "icon_local_path": "",
                "icon_url": "https://cdn.example/20012.png",
            }
        ]
    ).to_parquet(paths.processed_dir / "emblems.parquet", index=False)
    pd.DataFrame(
        [
            {
                "talent_id": "t1_fatal",
                "name": "Fatal",
                "tier": 1,
                "description": "+5% Crit Chance",
            }
        ]
    ).to_parquet(paths.processed_dir / "emblem_talents.parquet", index=False)
    pd.DataFrame(
        [
            {
                "spell_id": 20030,
                "name": "Inspire",
                "cooldown_sec": 75,
                "description_clean": "Attack speed burst.",
                "icon_local_path": "",
                "icon_url": "https://cdn.example/20030.png",
            }
        ]
    ).to_parquet(paths.processed_dir / "battle_spells.parquet", index=False)
    pd.DataFrame(
        [
            {
                "hero_id": 1,
                "hero_name": "Miya",
                "lane": "gold",
                "rank_tier": "glory",
                "rank_order": 1,
                "pick_rate": 0.168,
                "win_rate": 0.563,
                "spell_id": 20030,
                "spell_name": "Inspire",
                "emblem_id": 20012,
                "emblem_name": "Marksman",
                "talent_ids": "t1_fatal",
                "core_equip_ids": "3005",
                "core_equip_names": "Windtalker",
                "mapping_status": "exact",
                "data_source": "mlbbcore",
                "source_day": "2026-12-22",
                "source_updated_at": "2026-12-22T02:11:06.783Z",
                "is_stale_vs_patch": False,
            }
        ]
    ).to_parquet(paths.processed_dir / "hero_builds.parquet", index=False)

    pd.DataFrame(
        [
            {
                "equip_id": 1010,
                "name": "Power Potion",
                "category_name": "Attack",
                "tier": "completed",
                "gold_cost": 1500,
                "is_special": True,
                "full_build_count": 0,
                "flex_count": 0,
                "core_hero_count": 0,
                "core_pick_sum": 0.0,
                "hero_count": 0,
                "popular_score": 0.0,
                "popular_rank": None,
                "data_source": "mlbbhub+mlbbcore",
            },
            {
                "equip_id": 3005,
                "name": "Windtalker",
                "category_name": "Attack",
                "tier": "completed",
                "gold_cost": 1880,
                "is_special": False,
                "full_build_count": 12,
                "flex_count": 4,
                "core_hero_count": 8,
                "core_pick_sum": 1.25,
                "hero_count": 10,
                "popular_score": 14.25,
                "popular_rank": 1,
                "data_source": "mlbbhub+mlbbcore",
            },
        ]
    ).to_parquet(paths.processed_dir / "popular.parquet", index=False)

    report = export_web_bundle(paths)
    builds_path = paths.web_dir / "hero_builds.min.json"
    assert builds_path.exists()
    builds = json.loads(builds_path.read_text(encoding="utf-8"))
    assert builds["source"] == "mlbbcore"
    assert builds["items"]["3005"]["name"] == "Windtalker"
    assert builds["items"]["3005"]["gold"] == 1880
    assert builds["heroes"]["1"]["gold"]["glory"][0][5] == [3005]

    manifest = json.loads((paths.web_dir / "manifest.min.json").read_text(encoding="utf-8"))
    assert "hero_builds" in manifest["files"]
    assert "reference_catalog" in manifest["files"]
    catalog_path = paths.web_dir / "reference_catalog.min.json"
    assert catalog_path.exists()
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    assert len(catalog["items"]) == 1
    assert catalog["items"][0]["name"] == "Windtalker"
    assert catalog["items"][0]["popular_rank"] == 1
    assert catalog["items"][0]["popular_score"] == 14.25
    assert catalog["items"][0]["hero_count"] == 10
    assert catalog["items"][0]["is_special"] is False
    assert len(catalog["emblems"]) == 1
    assert len(catalog["talents"]) == 1
    assert len(catalog["spells"]) == 1
    boot_files = (
        "manifest.min.json",
        "heroes.min.json",
        "tier_lists.min.json",
        "matrices.min.json",
    )
    actual_boot_gz = sum(
        len(gzip.compress((paths.web_dir / name).read_bytes(), compresslevel=9, mtime=0))
        for name in boot_files
    )
    assert report.boot_gzip_bytes == actual_boot_gz
    assert report.boot_gzip_bytes < 200 * 1024
    assert report.lazy_gzip_bytes > manifest["files"]["hero_details"]["gzip_bytes"]


