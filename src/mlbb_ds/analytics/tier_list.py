"""Dynamic rank x timeframe x lane/role Tier List engine using Empirical Bayes smoothing."""

from __future__ import annotations

import importlib.util
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from mlbb_ds.config import ProjectPaths


@dataclass(slots=True)
class TierListReport:
    """Summary of generated tier list tables."""

    global_rows: int = 0
    lane_rows: int = 0
    role_rows: int = 0
    slices_count: int = 0
    output_files: list[Path] = field(default_factory=list)


def _zscore(series: pd.Series) -> pd.Series:
    std = float(series.std(ddof=0))
    if std <= 1e-12 or np.isnan(std):
        return pd.Series(0.0, index=series.index, dtype="float64")
    return (series - float(series.mean())) / std


def _assign_tier(z_val: float) -> str:
    if z_val >= 1.50:
        return "S+"
    if z_val >= 0.75:
        return "S"
    if z_val >= 0.10:
        return "A"
    if z_val >= -0.60:
        return "B"
    if z_val >= -1.25:
        return "C"
    return "D"


def _score_group(df: pd.DataFrame) -> pd.DataFrame:
    """Compute Empirical Bayes smoothed win rate, meta score (0-100), and tier within a slice."""
    out = df.copy()
    win = out["win_rate"].fillna(0.5).astype("float64")
    pick = out["pick_rate"].fillna(0.0).clip(lower=0.0).astype("float64")
    ban = out["ban_rate"].fillna(0.0).clip(lower=0.0).astype("float64")

    # Empirical Bayes shrinkage toward slice mean weighted by pick rate exposure.
    prior_alpha = max(0.004, float(pick.median()) * 0.5)
    prior_wr = float(win.mean()) if len(win) else 0.5
    smoothed_wr = (pick * win + prior_alpha * prior_wr) / (pick + prior_alpha)

    out["smoothed_win_rate"] = smoothed_wr.round(6)
    out["contest_rate"] = (pick * 10.0 + ban).clip(lower=0.0, upper=1.0).round(6)

    z_win = _zscore(smoothed_wr)
    z_ban = _zscore(np.log1p(ban * 100.0))
    z_pick = _zscore(np.log1p(pick * 100.0))

    raw_z = 0.52 * z_win + 0.30 * z_ban + 0.18 * z_pick
    slice_z = _zscore(raw_z)

    # Smooth 0-100 logistic scaling centered at 50 for intuitive UI/data science comparison.
    out["meta_z"] = slice_z.round(4)
    out["meta_score"] = (100.0 / (1.0 + np.exp(-slice_z * 1.15))).round(2)
    out["tier"] = [ _assign_tier(float(z)) for z in slice_z ]
    out = out.sort_values(["meta_score", "smoothed_win_rate"], ascending=[False, False])
    out["meta_rank"] = np.arange(1, len(out) + 1, dtype="int64")
    return out


def _explode_pipe_column(df: pd.DataFrame, col: str, out_col: str) -> pd.DataFrame:
    work = df.copy()
    work[out_col] = (
        work[col]
        .fillna("")
        .astype(str)
        .apply(lambda s: [p.strip() for p in s.split("|") if p.strip()])
    )
    work = work.explode(out_col)
    work = work[work[out_col].notna() & (work[out_col] != "")]
    return work


def _save_table(df: pd.DataFrame, staging_dir: Path, target_dir: Path, name: str) -> list[Path]:
    saved: list[Path] = []
    csv_stage = staging_dir / f"{name}.csv"
    df.to_csv(csv_stage, index=False)
    csv_target = target_dir / f"{name}.csv"
    csv_stage.replace(csv_target)
    saved.append(csv_target)

    if importlib.util.find_spec("pyarrow") is not None:
        pq_stage = staging_dir / f"{name}.parquet"
        df.to_parquet(pq_stage, index=False)
        pq_target = target_dir / f"{name}.parquet"
        pq_stage.replace(pq_target)
        saved.append(pq_target)
    return saved


def build_tier_lists(paths: ProjectPaths) -> TierListReport:
    """Compute global, lane-normalized, and role-normalized tier lists for all rank/day slices."""
    paths.ensure_base_dirs()
    rank_path = paths.processed_dir / "hero_rank_stats.parquet"
    heroes_path = paths.processed_dir / "heroes.parquet"

    rank_df = (
        pd.read_parquet(rank_path)
        if rank_path.exists()
        else pd.read_csv(paths.processed_dir / "hero_rank_stats.csv")
    )
    heroes_df = (
        pd.read_parquet(heroes_path)
        if heroes_path.exists()
        else pd.read_csv(paths.processed_dir / "heroes.csv")
    )

    if rank_df.empty:
        return TierListReport()

    hero_meta_cols = [
        c
        for c in (
            "hero_id",
            "name",
            "roles",
            "lanes",
            "primary_lane",
            "speciality",
            "skill_tags",
            "head_url",
        )
        if c in heroes_df.columns
    ]
    merged = rank_df.merge(
        heroes_df[hero_meta_cols].drop_duplicates(subset=["hero_id"]),
        on="hero_id",
        how="left",
    )
    if "name" in merged.columns:
        merged["hero_name"] = merged["name"].fillna(merged["hero_name"])
        merged = merged.drop(columns=["name"])

    # 1. Global tier lists per (rank_tier, days_window)
    global_parts = [
        _score_group(grp)
        for _, grp in merged.groupby(["rank_tier", "days_window"], sort=True)
    ]
    global_df = pd.concat(global_parts, ignore_index=True)

    # 2. Lane-normalized tier lists per (rank_tier, days_window, lane)
    lane_exploded = _explode_pipe_column(merged, "lanes", "lane")
    if not lane_exploded.empty:
        lane_parts = [
            _score_group(grp)
            for _, grp in lane_exploded.groupby(["rank_tier", "days_window", "lane"], sort=True)
        ]
        lane_df = pd.concat(lane_parts, ignore_index=True)
    else:
        lane_df = pd.DataFrame(columns=list(global_df.columns) + ["lane"])

    # 3. Role-normalized tier lists per (rank_tier, days_window, role)
    role_exploded = _explode_pipe_column(merged, "roles", "role")
    if not role_exploded.empty:
        role_parts = [
            _score_group(grp)
            for _, grp in role_exploded.groupby(["rank_tier", "days_window", "role"], sort=True)
        ]
        role_df = pd.concat(role_parts, ignore_index=True)
    else:
        role_df = pd.DataFrame(columns=list(global_df.columns) + ["role"])

    staging = paths.analytics_dir / ".staging"
    staging.mkdir(parents=True, exist_ok=True)
    output_files: list[Path] = []
    output_files.extend(_save_table(global_df, staging, paths.analytics_dir, "tier_lists"))
    output_files.extend(_save_table(lane_df, staging, paths.analytics_dir, "tier_lists_by_lane"))
    output_files.extend(_save_table(role_df, staging, paths.analytics_dir, "tier_lists_by_role"))
    for leftover in staging.glob("*"):
        leftover.unlink(missing_ok=True)
    staging.rmdir()

    return TierListReport(
        global_rows=len(global_df),
        lane_rows=len(lane_df),
        role_rows=len(role_df),
        slices_count=merged.groupby(["rank_tier", "days_window"]).ngroups,
        output_files=output_files,
    )
