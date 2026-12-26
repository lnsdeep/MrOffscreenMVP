"""Unit tests for Phase 2 Data Science analytics: tier lists, matchup matrices, and 5v5 draft."""

from __future__ import annotations

import json

import numpy as np
import pandas as pd

from mlbb_ds.analytics import matchup_model
from mlbb_ds.analytics.draft_engine import DraftEngine
from mlbb_ds.analytics.matchup_model import (
    MAX_MATCHUP_LIFT,
    _fit_hybrid_model,
    _split_observed_edges,
    build_matchup_matrices,
)
from mlbb_ds.analytics.tier_list import build_tier_lists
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
    # Create two distinct slices (glory 1d vs epic 30d) with reversed meta leaders.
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


def test_tier_lists_differ_by_rank_and_timeframe_and_filter_by_lane(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_sample_dataset(paths)
    report = build_tier_lists(paths)

    assert report.slices_count == 2
    assert report.global_rows == 20
    tl = pd.read_parquet(paths.analytics_dir / "tier_lists.parquet")
    glory_top = tl[(tl["rank_tier"] == "glory") & (tl["days_window"] == 1)].iloc[0]["hero_name"]
    epic_top = tl[(tl["rank_tier"] == "epic") & (tl["days_window"] == 30)].iloc[0]["hero_name"]
    assert glory_top in ("Valentina", "Fanny", "Melissa")
    assert epic_top in ("Miya", "Eudora", "Estes")
    assert glory_top != epic_top

    by_lane = pd.read_parquet(paths.analytics_dir / "tier_lists_by_lane.parquet")
    gold_glory = by_lane[
        (by_lane["rank_tier"] == "glory")
        & (by_lane["days_window"] == 1)
        & (by_lane["lane"] == "gold")
    ]
    assert set(gold_glory["hero_name"]) == {"Miya", "Melissa"}


def test_matchup_matrices_and_5v5_draft_engine(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_sample_dataset(paths)
    build_tier_lists(paths)
    m_report = build_matchup_matrices(paths)

    assert m_report.hero_count == 10
    c_mat = pd.read_parquet(paths.analytics_dir / "counter_matrix_base.parquet")
    s_mat = pd.read_parquet(paths.analytics_dir / "synergy_matrix_base.parquet")
    assert len(c_mat) == 90
    assert len(s_mat) == 90

    engine = DraftEngine(paths)
    # 5v5 symmetry check: P(A vs B) + P(B vs A) == 1.0
    ev_ab = engine.predict_draft(
        [5, 6, 8, 9, 7], [1, 10, 4, 3, 2], rank_tier="glory", days_window=1
    )
    ev_ba = engine.predict_draft(
        [1, 10, 4, 3, 2], [5, 6, 8, 9, 7], rank_tier="glory", days_window=1
    )
    assert abs((ev_ab.ally_win_prob + ev_ba.ally_win_prob) - 1.0) < 1e-5
    assert ev_ab.ally_win_prob > 0.5

    # Lane/role filtered counter recommendation when opponent picked Miya (id=1).
    recs = engine.recommend_picks(
        ally_ids=[5],
        enemy_ids=[1],
        lane="gold",
        role="Marksman",
        rank_tier="glory",
        days_window=1,
    )
    assert list(recs["hero_name"]) == ["Melissa"]

    # Double-Marksman composition penalty check: picking Miya alongside Melissa scores lower.
    single_mm = engine.predict_draft(
        [5, 6, 8, 9, 7], [2, 3, 4, 10, 1], rank_tier="glory", days_window=1
    )
    double_mm = engine.predict_draft(
        [5, 6, 1, 9, 7], [2, 3, 4, 10, 8], rank_tier="glory", days_window=1
    )
    assert single_mm.comp_edge > double_mm.comp_edge


def test_contest_rate_10_slot_calibration_and_clipping(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_sample_dataset(paths)

    # Rescale hero_rank_stats pick_rate so glory 1d sums to 1.0 and includes an >1.0 clip case.
    stats_path = paths.processed_dir / "hero_rank_stats.parquet"
    stats_df = pd.read_parquet(stats_path)
    glory_mask = (stats_df["rank_tier"] == "glory") & (stats_df["days_window"] == 1)
    glory_pick_sum = float(stats_df.loc[glory_mask, "pick_rate"].sum())
    stats_df.loc[glory_mask, "pick_rate"] = stats_df.loc[glory_mask, "pick_rate"] / glory_pick_sum
    # Set hero_id=8 ban_rate high enough that pick_rate * 10 + ban_rate > 1.0 -> clipped to 1.0.
    stats_df.loc[glory_mask & (stats_df["hero_id"] == 8), "ban_rate"] = 0.85
    stats_df.to_parquet(stats_path, index=False)
    stats_df.to_csv(paths.processed_dir / "hero_rank_stats.csv", index=False)

    build_tier_lists(paths)

    for fname in ("tier_lists.parquet", "tier_lists_by_lane.parquet", "tier_lists_by_role.parquet"):
        df = pd.read_parquet(paths.analytics_dir / fname)
        expected = (df["pick_rate"] * 10.0 + df["ban_rate"]).clip(lower=0.0, upper=1.0).round(6)
        assert np.allclose(df["contest_rate"].to_numpy(), expected.to_numpy(), atol=1e-6)

    tl = pd.read_parquet(paths.analytics_dir / "tier_lists.parquet")
    glory_slice = tl[(tl["rank_tier"] == "glory") & (tl["days_window"] == 1)]
    # Raw pick_rate remains normalized hero share (~1.0), while 10-slot presence sums to ~10.0.
    assert abs(float(glory_slice["pick_rate"].sum()) - 1.0) < 1e-6
    assert abs(float((glory_slice["pick_rate"] * 10.0).sum()) - 10.0) < 1e-5
    hero8 = glory_slice[glory_slice["hero_id"] == 8].iloc[0]
    assert float(hero8["pick_rate"]) * 10.0 + float(hero8["ban_rate"]) > 1.0
    assert float(hero8["contest_rate"]) == 1.0


def test_matchup_model_cv_no_leakage_outlier_clipping_and_zero_synergy(
    tmp_path, monkeypatch
) -> None:
    # 1. Direct CV non-leakage verification on _split_observed_edges and _fit_hybrid_model.
    raw_obs: dict[tuple[int, int], float] = {
        (0, i): round(0.01 * (i - 6), 4) for i in range(1, 13)
    }
    raw_obs[(1, 0)] = -0.04  # mirrored direction for unordered pair (0, 1)
    train_obs, val_obs = _split_observed_edges(raw_obs, val_fraction=0.15, seed=123)
    assert len(train_obs) + len(val_obs) == len(raw_obs)
    train_unordered = {(min(a, b), max(a, b)) for a, b in train_obs}
    val_unordered = {(min(a, b), max(a, b)) for a, b in val_obs}
    assert train_unordered.isdisjoint(val_unordered)
    assert _split_observed_edges({(0, i): 0.02 for i in range(1, 5)})[1] == {}

    # Seed hero_relations on pairs NOT in raw_obs (including an unsplit pair and a val pair).
    val_pair = next(iter(val_obs))
    relations_df = pd.DataFrame(
        [
            {
                "hero_id": 100 + val_pair[1],
                "target_hero_id": 100 + val_pair[0],
                "relation_type": "strong",
            },
            {"hero_id": 113, "target_hero_id": 114, "relation_type": "weak"},
        ]
    )
    id_to_idx = {100 + i: i for i in range(15)}
    x_proj = np.eye(15, dtype=np.float64)[:, :6]

    recorded_obs_calls: list[dict[tuple[int, int], float]] = []
    orig_build = matchup_model._build_training_list

    def _spy_build(obs_arg, rel_arg, idx_arg, *, is_synergy):
        recorded_obs_calls.append(dict(obs_arg))
        return orig_build(obs_arg, rel_arg, idx_arg, is_synergy=is_synergy)

    monkeypatch.setattr(matchup_model, "_build_training_list", _spy_build)
    _, _, cv_metrics = _fit_hybrid_model(
        x_proj, raw_obs, relations_df, id_to_idx, symmetric=False
    )
    monkeypatch.undo()

    assert len(recorded_obs_calls) == 2
    assert recorded_obs_calls[0] == train_obs
    assert recorded_obs_calls[1] == raw_obs
    assert cv_metrics["observed_edges"] == float(len(raw_obs))

    # Baseline RMSE must match raw train_obs mean against raw val_obs values only.
    expected_train_mean = float(np.mean(list(train_obs.values())))
    vy = np.array(list(val_obs.values()), dtype=np.float64)
    expected_baseline_rmse = round(float(np.sqrt(np.mean((vy - expected_train_mean) ** 2))), 6)
    assert cv_metrics["baseline_rmse"] == expected_baseline_rmse

    # 2. End-to-end outlier clipping ([-0.15, 0.15]) & exact 0.0 synergy preservation.
    paths = ProjectPaths(root=tmp_path)
    _seed_sample_dataset(paths)

    # Inject extreme counter outlier (+0.59964) into hero_id=1 -> sub_hero=7 in rank_glory_1d.
    rank_file = paths.raw_daily_dir / "latest" / "rank_glory_1d.json"
    rank_payload = json.loads(rank_file.read_text(encoding="utf-8"))
    for rec in rank_payload["records"]:
        if rec["main_heroid"] == 1:
            rec["sub_hero"].append({"heroid": 7, "increase_win_rate": 0.59964})
    rank_file.write_text(json.dumps(rank_payload), encoding="utf-8")

    # Inject extreme synergy outlier (-0.222166) and exact 0.0 synergy edges.
    matchups_dir = paths.raw_matchups_dir / "latest"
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
                        "sub_hero": [
                            {"heroid": 5, "increase_win_rate": 0.0},
                            {"heroid": 7, "increase_win_rate": 0.0},
                        ],
                        "sub_hero_last": [{"heroid": 6, "increase_win_rate": -0.222166}],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    (matchups_dir / "hero_synergy_glory_1d_5.json").write_text(
        json.dumps(
            {
                "snapshot_date": "2026-11-28",
                "rank": "glory",
                "days": 1,
                "hero_id": 5,
                "endpoint": "hero_synergy",
                "records": [
                    {
                        "sub_hero": [{"heroid": 1, "increase_win_rate": 0.04}],
                        "sub_hero_last": [],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    DatasetBuilder(paths).build()
    test_cfg = matchup_model.MatchupTrainingConfig(
        matchup_ranks=("glory",),
        matchup_days=(1,),
        subhero_ranks=("glory", "epic"),
        subhero_days=(1, 30),
        min_appearance_rate=0.0,
        max_abs_lift=MAX_MATCHUP_LIFT,
        cv_folds=5,
    )
    m_report = build_matchup_matrices(paths, config=test_cfg)

    c_mat = pd.read_parquet(paths.analytics_dir / "counter_matrix_base.parquet")
    s_mat = pd.read_parquet(paths.analytics_dir / "synergy_matrix_base.parquet")

    assert float(c_mat["counter_score"].abs().max()) <= MAX_MATCHUP_LIFT + 1e-9
    assert float(c_mat["predicted_lift"].abs().max()) <= MAX_MATCHUP_LIFT + 1e-9
    assert float(c_mat["observed_lift"].dropna().abs().max()) <= MAX_MATCHUP_LIFT + 1e-9
    assert float(s_mat["synergy_score"].abs().max()) <= MAX_MATCHUP_LIFT + 1e-9
    assert float(s_mat["predicted_lift"].abs().max()) <= MAX_MATCHUP_LIFT + 1e-9
    assert float(s_mat["observed_lift"].dropna().abs().max()) <= MAX_MATCHUP_LIFT + 1e-9

    c_1_7 = c_mat[(c_mat["hero_id"] == 1) & (c_mat["opponent_id"] == 7)].iloc[0]
    # Extreme counter outlier (+0.59964) is rejected rather than clipped to +0.15.
    assert c_1_7["source"] == "model_predicted"
    assert pd.isna(c_1_7["observed_lift"])
    assert abs(float(c_1_7["counter_score"])) < MAX_MATCHUP_LIFT

    s_1_6 = s_mat[(s_mat["hero_id"] == 1) & (s_mat["ally_id"] == 6)].iloc[0]
    # Extreme synergy outlier (-0.222166) is also rejected rather than clipped to -0.15.
    assert s_1_6["source"] == "model_predicted"
    assert pd.isna(s_1_6["observed_lift"])
    assert abs(float(s_1_6["synergy_score"])) < MAX_MATCHUP_LIFT

    # Exact 0.0 synergy must stay observed=0.0 (not overwritten by 0.04 or model_predicted).
    for ally_id in (5, 7):
        row = s_mat[(s_mat["hero_id"] == 1) & (s_mat["ally_id"] == ally_id)].iloc[0]
        assert row["source"] == "observed"
        assert float(row["observed_lift"]) == 0.0
        assert float(row["synergy_score"]) == 0.0

    # model_metrics.json records raw edge counts, training_config, and data_freshness.
    metrics_json = json.loads((paths.analytics_dir / "model_metrics.json").read_text("utf-8"))
    assert metrics_json["counter_model"]["observed_edges"] == float(m_report.counter_observed_edges)
    assert metrics_json["synergy_model"]["observed_edges"] == float(m_report.synergy_observed_edges)
    assert metrics_json["training_config"]["cv_folds"] == 5
    assert metrics_json["data_freshness"]["matchups_snapshot_date"] == "2026-11-28"
    assert metrics_json["data_freshness"]["rank_stats_snapshot_date"] == "2026-11-28"


def test_draft_engine_composition_rules_and_flex_lanes(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    _seed_sample_dataset(paths)

    # Extend heroes table with physical exp/mid/gold, magic, and speciality edge cases.
    heroes_path = paths.processed_dir / "heroes.parquet"
    heroes_df = pd.read_parquet(heroes_path)
    extra_heroes = pd.DataFrame(
        [
            {
                "hero_id": 11,
                "name": "Chou",
                "roles": "Fighter",
                "lanes": "exp|roam",
                "primary_lane": "exp",
                "speciality": "Chase|Control",
                "difficulty": 7,
                "ability_durability": 50,
                "ability_offense": 60,
                "ability_control": 80,
                "ability_difficulty": 70,
                "skill_tags": "CC|Mobility",
                "head_url": "",
            },
            {
                "hero_id": 12,
                "name": "Zilong",
                "roles": "Fighter|Assassin",
                "lanes": "exp|jungle",
                "primary_lane": "exp",
                "speciality": "Chase|Damage",
                "difficulty": 3,
                "ability_durability": 40,
                "ability_offense": 80,
                "ability_control": 40,
                "ability_difficulty": 30,
                "skill_tags": "Charge|Burst",
                "head_url": "",
            },
            {
                "hero_id": 13,
                "name": "Gusion",
                "roles": "Assassin",
                "lanes": "jungle|mid",
                "primary_lane": "jungle",
                "speciality": "Burst|Magic Damage",
                "difficulty": 8,
                "ability_durability": 30,
                "ability_offense": 90,
                "ability_control": 20,
                "ability_difficulty": 80,
                "skill_tags": "Burst|Mobility",
                "head_url": "",
            },
            {
                "hero_id": 14,
                "name": "Harith",
                "roles": "Mage",
                "lanes": "mid|gold",
                "primary_lane": "mid",
                "speciality": "Chase|Damage",
                "difficulty": 6,
                "ability_durability": 40,
                "ability_offense": 70,
                "ability_control": 30,
                "ability_difficulty": 60,
                "skill_tags": "Mobility|Burst",
                "head_url": "",
            },
            {
                "hero_id": 15,
                "name": "Esmeralda",
                "roles": "Tank|Mage",
                "lanes": "exp|mid",
                "primary_lane": "exp",
                "speciality": "Regen|Mixed Damage",
                "difficulty": 5,
                "ability_durability": 80,
                "ability_offense": 50,
                "ability_control": 40,
                "ability_difficulty": 50,
                "skill_tags": "Shield|AOE",
                "head_url": "",
            },
        ]
    )
    merged_heroes = pd.concat([heroes_df, extra_heroes], ignore_index=True)
    merged_heroes.to_parquet(heroes_path, index=False)
    merged_heroes.to_csv(paths.processed_dir / "heroes.csv", index=False)

    build_tier_lists(paths)
    build_matchup_matrices(paths)
    engine = DraftEngine(paths)

    # Balanced 5-lane mixed-damage baseline:
    # 5(Tigreal,roam), 6(Melissa,gold), 8(Valentina,mid), 9(Fanny,jungle), 7(Terizla,exp)
    balanced = [5, 6, 8, 9, 7]
    balanced_score = engine._composition_score(balanced)
    assert round(balanced_score, 6) == 0.20

    # Double jungle (magic-damage jungle 13 Gusion keeps magic True, isolating double jungle).
    double_jungle_score = engine._composition_score([5, 6, 13, 9, 7])
    # 4 distinct lanes (0.16) - 0.12 double jungle = 0.04
    assert round(double_jungle_score, 6) == 0.04
    assert double_jungle_score < balanced_score

    # Double mid (replace exp Fighter 7 with mid Mage 14 Harith -> double mid, phys via 6/9).
    double_mid_score = engine._composition_score([5, 6, 8, 9, 14])
    # 4 distinct lanes (0.16) - 0.10 double mid = 0.06
    assert round(double_mid_score, 6) == 0.06
    assert double_mid_score < balanced_score

    # All-physical 4+ hero comp (no Mage / Magic Damage / Mixed Damage):
    # [5(roam), 6(gold), 11(exp), 9(jungle)] -> 4 distinct (0.16) - 0.08 no magic = 0.08
    all_phys_score = engine._composition_score([5, 6, 11, 9])
    assert round(all_phys_score, 6) == 0.08

    # All-magic 4+ hero comp (including non-Mage Gusion with Magic Damage speciality):
    # [5(roam,Tank|Sup), 8(mid,Mage), 13(jungle,Assassin,Magic Damage), 4(mid,Mage)]
    # -> 3 distinct lanes (0.12) - 0.10 double mid - 0.08 no physical = -0.06
    all_magic_4 = engine._composition_score([5, 8, 13, 4])
    assert round(all_magic_4, 6) == -0.06
    # Flexing 4(Eudora) to gold isolates only the -0.08 no-physical penalty:
    all_magic_4_distinct = engine._composition_score(
        [5, 8, 13, 4], team_lanes=["roam", "mid", "jungle", "gold"]
    )
    assert round(all_magic_4_distinct, 6) == 0.08  # 4*0.04 - 0.08 (no physical)

    # Mixed Damage speciality (Esmeralda) satisfies both physical & magic in 4+ comp:
    mixed_spec_score = engine._composition_score([5, 10, 15, 3])
    # lanes: roam, roam, exp, jungle -> 3 distinct (0.12), no penalties!
    assert round(mixed_spec_score, 6) == 0.12

    # predict_draft end-to-end: double-jungle / all-physical enemy vs balanced ally.
    ev_vs_double_jungle = engine.predict_draft(
        balanced, [2, 1, 13, 3, 12], rank_tier="glory", days_window=1
    )
    assert ev_vs_double_jungle.comp_edge > 0.0

    # Flex-lane overrides: matching primary_lane (or "", None, "unassigned") equals default.
    ev_default = engine.predict_draft(
        [5, 6, 8, 9, 14], [1, 10, 4, 3, 2], rank_tier="glory", days_window=1
    )
    ev_explicit_primary = engine.predict_draft(
        [5, 6, 8, 9, 14],
        [1, 10, 4, 3, 2],
        rank_tier="glory",
        days_window=1,
        ally_lanes=["roam", "gold", "mid", "jungle", "mid"],
        enemy_lanes=["", "unassigned", "Mid Lane", "4", None],  # type: ignore[list-item]
    )
    assert ev_explicit_primary.comp_edge == ev_default.comp_edge
    assert ev_explicit_primary.ally_win_prob == ev_default.ally_win_prob

    # Flexing Harith (14, primary=mid) to exp removes double-mid penalty (+0.14 comp_edge swing).
    ev_flexed = engine.predict_draft(
        [5, 6, 8, 9, 14],
        [1, 10, 4, 3, 2],
        rank_tier="glory",
        days_window=1,
        ally_lanes=["roam", "gold", "mid", "jungle", "EXP Lane"],
    )
    assert round(ev_flexed.comp_edge - ev_default.comp_edge, 4) == 0.14
    assert ev_flexed.ally_win_prob > ev_default.ally_win_prob

    # recommend_picks forwards ally_lanes / enemy_lanes overrides cleanly.
    recs_flex = engine.recommend_picks(
        ally_ids=[5, 6, 8, 9],
        enemy_ids=[1, 10, 4, 3, 2],
        lane="gold",
        rank_tier="glory",
        days_window=1,
        ally_lanes=["roam", "exp", "mid", "jungle"],
        enemy_lanes=["gold", "roam", "mid", "jungle", "exp"],
    )
    assert not recs_flex.empty
    assert "Harith" in set(recs_flex["hero_name"])


def test_draft_engine_lane_weighting_and_uncertainty_shrinkage(tmp_path) -> None:
    from mlbb_ds.analytics.draft_engine import (
        CROSS_LANE_WEIGHT,
        OBSERVED_EDGE_WEIGHT,
        PREDICTED_EDGE_WEIGHT,
        SAME_LANE_WEIGHT,
    )

    assert OBSERVED_EDGE_WEIGHT > PREDICTED_EDGE_WEIGHT > 0
    assert SAME_LANE_WEIGHT > CROSS_LANE_WEIGHT > 0

    paths = ProjectPaths(root=tmp_path)
    _seed_sample_dataset(paths)
    build_tier_lists(paths)
    build_matchup_matrices(paths)
    engine = DraftEngine(paths)

    # Symmetry holds strictly with lane weighting + uncertainty shrinkage.
    ev_ab = engine.predict_draft(
        [5, 6, 8, 9, 14],
        [1, 10, 4, 3, 2],
        rank_tier="glory",
        days_window=1,
        ally_lanes=["roam", "gold", "mid", "jungle", "exp"],
        enemy_lanes=["gold", "roam", "mid", "jungle", "exp"],
    )
    ev_ba = engine.predict_draft(
        [1, 10, 4, 3, 2],
        [5, 6, 8, 9, 14],
        rank_tier="glory",
        days_window=1,
        ally_lanes=["gold", "roam", "mid", "jungle", "exp"],
        enemy_lanes=["roam", "gold", "mid", "jungle", "exp"],
    )
    assert abs((ev_ab.ally_win_prob + ev_ba.ally_win_prob) - 1.0) < 1e-5
    assert abs(ev_ab.counter_edge + ev_ba.counter_edge) < 1e-4

    # Same-lane pairing amplifies pairwise counter magnitude vs cross-lane pairing,
    # and model-predicted edges shrink relative to observed edges.
    engine._base_counter_map[(6, 1)] = 0.05
    engine._base_counter_map[(1, 6)] = -0.05
    engine._base_counter_observed.update({(6, 1), (1, 6)})
    engine._slice_counter_cache.clear()

    ev_same = engine.predict_draft(
        [6], [1], rank_tier="glory", days_window=7, ally_lanes=["gold"], enemy_lanes=["gold"]
    )
    ev_cross = engine.predict_draft(
        [6], [1], rank_tier="glory", days_window=7, ally_lanes=["exp"], enemy_lanes=["gold"]
    )
    assert abs(ev_same.counter_edge) > abs(ev_cross.counter_edge) > 0

    engine._base_counter_observed.discard((6, 1))
    engine._base_counter_observed.discard((1, 6))
    engine._slice_counter_cache.clear()
    ev_pred = engine.predict_draft(
        [6], [1], rank_tier="glory", days_window=7, ally_lanes=["gold"], enemy_lanes=["gold"]
    )
    assert abs(ev_pred.counter_edge) < abs(ev_same.counter_edge)
    assert round(ev_pred.counter_edge / ev_same.counter_edge, 2) == round(
        PREDICTED_EDGE_WEIGHT / OBSERVED_EDGE_WEIGHT, 2
    )


def test_m4_blend_determinism_symmetry_and_metrics_schema(tmp_path) -> None:
    paths_a = ProjectPaths(root=tmp_path / "run_a")
    paths_b = ProjectPaths(root=tmp_path / "run_b")
    _seed_sample_dataset(paths_a)
    _seed_sample_dataset(paths_b)

    # Seed enough synergy edges (>= 10 unique unordered pairs) so 5-fold CV runs for synergy too.
    syn_records = [
        {
            "sub_hero": [
                {"heroid": ((i + 1) % 10) + 1, "increase_win_rate": 0.02 + 0.002 * (i % 4)}
            ],
            "sub_hero_last": [
                {"heroid": ((i + 3) % 10) + 1, "increase_win_rate": -0.04 - 0.003 * (i % 3)}
            ],
        }
        for i in range(1, 11)
    ]
    for p_root in (paths_a, paths_b):
        for idx, rec in enumerate(syn_records, start=1):
            (p_root.raw_matchups_dir / "latest" / f"hero_synergy_glory_1d_{idx}.json").write_text(
                json.dumps(
                    {
                        "snapshot_date": "2026-11-28",
                        "rank": "glory",
                        "days": 1,
                        "hero_id": idx,
                        "endpoint": "hero_synergy",
                        "records": [rec],
                    }
                ),
                encoding="utf-8",
            )
        DatasetBuilder(p_root).build()

    cfg = matchup_model.MatchupTrainingConfig(
        matchup_ranks=("glory",),
        matchup_days=(1,),
        subhero_ranks=("glory",),
        subhero_days=(1,),
        min_appearance_rate=0.0,
        cv_folds=5,
        seed=123,
    )
    build_matchup_matrices(paths_a, config=cfg)
    build_matchup_matrices(paths_b, config=cfg)

    c_a = pd.read_parquet(paths_a.analytics_dir / "counter_matrix_base.parquet")
    c_b = pd.read_parquet(paths_b.analytics_dir / "counter_matrix_base.parquet")
    s_a = pd.read_parquet(paths_a.analytics_dir / "synergy_matrix_base.parquet")
    s_b = pd.read_parquet(paths_b.analytics_dir / "synergy_matrix_base.parquet")

    # 1. Exact determinism across repeated fixed-seed runs.
    assert np.allclose(
        c_a["predicted_lift"].to_numpy(), c_b["predicted_lift"].to_numpy(), atol=1e-12
    )
    assert np.allclose(
        s_a["predicted_lift"].to_numpy(), s_b["predicted_lift"].to_numpy(), atol=1e-12
    )

    # 2. Exact antisymmetry (M + M^T == 0) for Counter and symmetry (M == M^T) for Synergy.
    c_piv = c_a.pivot(index="hero_id", columns="opponent_id", values="predicted_lift").fillna(0.0)
    s_piv = s_a.pivot(index="hero_id", columns="ally_id", values="predicted_lift").fillna(0.0)
    assert float(np.max(np.abs(c_piv.to_numpy() + c_piv.to_numpy().T))) < 1e-6
    assert float(np.max(np.abs(s_piv.to_numpy() - s_piv.to_numpy().T))) < 1e-6

    # 3. Non-trivial predictions & full M4 metrics schema in model_metrics.json.
    metrics = json.loads((paths_a.analytics_dir / "model_metrics.json").read_text("utf-8"))
    assert metrics["training_config"]["architecture"] == "m4_static_blend_v1"
    for key in ("counter_model", "synergy_model"):
        m = metrics[key]
        for req in (
            "val_rmse",
            "val_mae",
            "baseline_rmse",
            "sign_accuracy",
            "spearman_rho",
            "hero_top5_rho",
            "hero_top5_ndcg5",
            "unobserved_stats",
            "symmetry_max_error",
            "blend_weight",
            "elapsed_seconds",
        ):
            assert req in m, f"Missing {req} in {key}"
        assert m["symmetry_max_error"] < 1e-12
        assert m["full_latent_stage_std"] > 0.0
