"""Deterministic static hero & pair feature extraction for matchup modeling.

Pure NumPy + Pandas (zero external ML dependencies). Intentionally excludes
pairwise ``min_win_rate*`` curves to keep the production pipeline static and leak-free.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from mlbb_ds.config import ProjectPaths

_CD_RE = re.compile(r"CD:\s*([0-9]+(?:\.[0-9]+)?)", re.IGNORECASE)
_FONT_TAG_RE = re.compile(r"</?font\b[^>]*>", re.IGNORECASE)

# Empirical priors calibrated against observed BI increase_win_rate means.
RELATION_PRIOR_STRONG = 0.028
RELATION_PRIOR_WEAK = -0.016
RELATION_PRIOR_ASSIST = 0.010

_HARD_CC_PATTERNS: dict[str, str] = {
    "stun": r"\bstun(?:s|ned|ning)?\b",
    "airborne": r"\bairborne\b|\bknock(?:s|ed|ing)?\s+(?:up|into the air)\b|\blaunch(?:es|ed)?\b",
    "suppress": r"\bsuppress(?:es|ed|ing)?\b",
    "taunt": r"\btaunt(?:s|ed|ing)?\b",
    "freeze": r"\bfreez(?:e|es|ing)\b|\bfrozen\b",
    "morph": r"\bmorph(?:s|ed|ing)?\b",
    "transform_cc": r"\btransform(?:s|ed|ing)?\s+(?:the\s+)?(?:target|enem\w+|hit\s+enem\w+)",
    "petrify": r"\bpetrif(?:y|ies|ied)\b",
    "immobilize": r"\bimmobiliz(?:e|es|ed|ing)\b|\broot(?:s|ed)?\b",
    "terrify": r"\bterrif(?:y|ies|ied)\b",
    "hook": r"\bhook(?:s|ed|ing)?\b",
    "pull": r"\bpull(?:s|ed|ing)?\b(?!\s+(?:herself|himself|itself|themselves)\b)",
}
_SOFT_CC_PATTERNS: dict[str, str] = {
    "slow": r"\bslow(?:s|ed|ing)?\b",
    "silence": r"\bsilenc(?:e|es|ed|ing)\b",
    "knockback": r"\bknock(?:s|ed|ing)?\s*back\b|\bpush(?:es|ed)?\s*back\b|\bdisplac(?:e|es|ed)\b",
}
_MOBILITY_PATTERNS: dict[str, str] = {
    "dash": r"\bdash(?:es|ed|ing)?\b",
    "blink": r"\bblink(?:s|ed|ing)?\b",
    "teleport": r"\bteleport(?:s|ed|ing)?\b",
    "charge": r"\bcharge(?:s|d|ing)?\b",
}
_DEFENSE_PATTERNS: dict[str, str] = {
    "shield": r"\bshield(?:s|ed|ing)?\b",
    "heal": r"\bheal(?:s|ed|ing)?\b|\brecover(?:s|ed)?\s+.*hp\b|\brestor(?:e|es|ed)?\s+.*hp\b",
    "regen": r"\bregen(?:erat\w*)?\b",
    "lifesteal_vamp": r"\blifesteal\b|\bspell vamp\b|\bvamp\b",
    "immune_untarget": r"\bimmun(?:e|ity)\b|\buntargetable\b|\binvincib(?:le|ility)\b",
    "dmg_reduction": r"\bdamage reduction\b|\breduc(?:e|es|ing)\s+(?:all\s+)?damage\s+taken\b",
}
_DMG_PATTERNS: dict[str, str] = {
    "physical": r"\bphysical damage\b",
    "magic": r"\bmagic damage\b",
    "true_dmg": r"\btrue damage\b",
    "pct_hp_dmg": (
        r"\b\d+(?:\.\d+)?%?\s*(?:of\s+)?(?:target'?s?\s+|enemy'?s?\s+)?"
        r"(?:max(?:imum)?|lost|current|extra)?\s*hp\b.*damage|"
        r"\bdamage\b.*\b(?:max(?:imum)?|lost|current)\s*hp\b"
    ),
}

_ITEM_TRAIT_KEYS: tuple[str, ...] = (
    "atk_spd",
    "crit",
    "pen_burst",
    "phys_pen",
    "mag_pen",
    "anti_heal",
    "tank_hp",
    "cdr_mana",
    "vamp",
    "cat_attack",
    "cat_magic",
    "cat_defense",
    "cat_roam",
    "cat_jungle",
)


@dataclass(slots=True)
class RichFeatureBundle:
    """Unified static hero features for M2 (bilinear+latent) and M3 (GBDT)."""

    hero_ids: list[int]
    id_to_idx: dict[int, int]
    lean_x: np.ndarray
    rich_raw: np.ndarray
    rich_names: list[str]
    rich_x_svd: np.ndarray
    item_traits: np.ndarray
    trait_keys: tuple[str, ...]
    pick_rates: np.ndarray
    base_wrs: np.ndarray
    primary_lanes: list[str]
    all_lanes: list[set[str]]
    col_map: dict[str, np.ndarray]

    def col(self, name: str) -> np.ndarray:
        arr = self.col_map.get(name)
        if arr is not None:
            return arr
        return np.zeros(len(self.hero_ids), dtype=np.float64)


def _read_table(paths: ProjectPaths, name: str) -> pd.DataFrame:
    pq = paths.processed_dir / f"{name}.parquet"
    csv = paths.processed_dir / f"{name}.csv"
    if pq.exists():
        return pd.read_parquet(pq)
    if csv.exists():
        return pd.read_csv(csv)
    return pd.DataFrame()


def _count_hits(text: str, patterns: dict[str, str]) -> dict[str, float]:
    return {k: (1.0 if re.search(pat, text, re.IGNORECASE) else 0.0) for k, pat in patterns.items()}


def _build_item_trait_map(eq_df: pd.DataFrame) -> dict[int, list[float]]:
    traits: dict[int, list[float]] = {}
    if eq_df.empty:
        return traits
    for row in eq_df.itertuples(index=False):
        eid = int(row.equip_id)
        txt = (
            f"{getattr(row, 'stats_clean', '') or ''} "
            f"{getattr(row, 'passives_clean', '') or ''}"
        ).lower()
        cat = str(getattr(row, "category_name", "") or "").lower()
        traits[eid] = [
            1.0 if "attack speed" in txt else 0.0,
            1.0 if ("crit chance" in txt or "crit damage" in txt or "critical" in txt) else 0.0,
            1.0
            if (
                "penetration" in txt
                or ("magic power" in txt and ("burst" in txt or "extra magic damage" in txt))
                or "burst" in txt
            )
            else 0.0,
            1.0 if "physical penetration" in txt else 0.0,
            1.0 if "magic penetration" in txt else 0.0,
            1.0
            if (
                "lifebane" in txt
                or "shield and hp regen" in txt
                or "anti-heal" in txt
                or ("drain" in txt and "regen" in txt)
            )
            else 0.0,
            1.0
            if (
                cat == "defense"
                or "max hp" in txt
                or "physical defense" in txt
                or "magic defense" in txt
            )
            else 0.0,
            1.0
            if ("cooldown reduction" in txt or "max mana" in txt or "mana regen" in txt)
            else 0.0,
            1.0 if ("lifesteal" in txt or "spell vamp" in txt) else 0.0,
            1.0 if cat == "attack" else 0.0,
            1.0 if cat == "magic" else 0.0,
            1.0 if cat == "defense" else 0.0,
            1.0 if cat == "roam" else 0.0,
            1.0 if cat == "jungle" else 0.0,
        ]
    return traits


def build_lean_kit_features(
    heroes_df: pd.DataFrame, *, max_k: int = 12
) -> tuple[list[int], np.ndarray]:
    """Encode lean static hero metadata (roles, lanes, speciality, ability bars) into SVD coords."""
    ordered = heroes_df.sort_values("hero_id").drop_duplicates(subset=["hero_id"])
    hero_ids = [int(x) for x in ordered["hero_id"].tolist()]
    n = len(hero_ids)
    if n == 0:
        return [], np.zeros((0, 1), dtype=np.float64)

    blocks: list[np.ndarray] = []
    for col in ("roles", "lanes", "speciality"):
        if col not in ordered.columns:
            continue
        tokens = sorted(
            {
                tok.strip().lower()
                for raw in ordered[col].fillna("").astype(str)
                for tok in raw.split("|")
                if tok.strip()
            }
        )
        if not tokens:
            continue
        tok_idx = {t: idx for idx, t in enumerate(tokens)}
        mat = np.zeros((n, len(tokens)), dtype=np.float64)
        for row_i, raw in enumerate(ordered[col].fillna("").astype(str)):
            for tok in raw.split("|"):
                t = tok.strip().lower()
                if t in tok_idx:
                    mat[row_i, tok_idx[t]] = 1.0
        blocks.append(mat)

    num_cols = [
        c
        for c in (
            "difficulty",
            "ability_durability",
            "ability_offense",
            "ability_control",
            "ability_difficulty",
        )
        if c in ordered.columns
    ]
    if num_cols:
        num_df = ordered[num_cols].apply(pd.to_numeric, errors="coerce")
        num_df = num_df.fillna(num_df.mean()).fillna(0.0)
        vals = num_df.to_numpy(dtype=np.float64)
        std = vals.std(axis=0)
        std[std < 1e-9] = 1.0
        blocks.append((vals - vals.mean(axis=0)) / std)

    if not blocks:
        return hero_ids, np.eye(n, dtype=np.float64)[:, : min(max_k, n)]

    raw_x = np.hstack(blocks)
    u, s, _ = np.linalg.svd(raw_x - raw_x.mean(axis=0), full_matrices=False)
    k = min(max_k, raw_x.shape[1], max(1, n - 1))
    x_proj = u[:, :k] * s[:k]
    col_std = x_proj.std(axis=0)
    col_std[col_std < 1e-9] = 1.0
    return hero_ids, x_proj / col_std


def build_rich_static_features(
    paths: ProjectPaths,
    heroes_df: pd.DataFrame,
    rank_stats_df: pd.DataFrame,
    *,
    svd_k: int = 14,
) -> RichFeatureBundle:
    """Build deterministic static hero feature table (no pairwise win-rate curves)."""
    ordered = heroes_df.sort_values("hero_id").drop_duplicates(subset=["hero_id"])
    hero_ids = [int(x) for x in ordered["hero_id"].tolist()]
    id_to_idx = {h: i for i, h in enumerate(hero_ids)}
    n = len(hero_ids)

    lean_ids, lean_x = build_lean_kit_features(ordered, max_k=12)
    assert lean_ids == hero_ids

    skills_df = _read_table(paths, "hero_skills")
    combos_df = _read_table(paths, "hero_combos")
    eq_df = _read_table(paths, "equipment")
    hb_df = _read_table(paths, "hero_builds")
    fb_df = _read_table(paths, "hero_full_builds")
    em_df = _read_table(paths, "emblems")
    sp_df = _read_table(paths, "battle_spells")

    meta_blocks: list[np.ndarray] = []
    meta_names: list[str] = []
    for col in ("roles", "lanes", "primary_lane", "speciality"):
        if col not in ordered.columns:
            continue
        tokens = sorted(
            {
                tok.strip().lower()
                for raw in ordered[col].fillna("").astype(str)
                for tok in raw.split("|")
                if tok.strip()
            }
        )
        if not tokens:
            continue
        tok_idx = {t: i for i, t in enumerate(tokens)}
        mat = np.zeros((n, len(tokens)), dtype=np.float64)
        for ri, raw in enumerate(ordered[col].fillna("").astype(str)):
            for tok in raw.split("|"):
                t = tok.strip().lower()
                if t in tok_idx:
                    mat[ri, tok_idx[t]] = 1.0
        meta_blocks.append(mat)
        meta_names.extend([f"{col}:{t}" for t in tokens])

    num_cols = [
        c
        for c in (
            "difficulty",
            "ability_durability",
            "ability_offense",
            "ability_control",
            "ability_difficulty",
        )
        if c in ordered.columns
    ]
    if num_cols:
        num_vals = (
            ordered[num_cols].apply(pd.to_numeric, errors="coerce").fillna(0.0).to_numpy(np.float64)
        )
        meta_blocks.append(num_vals)
        meta_names.extend(num_cols)

    # Mechanic & damage profile parsed from skill descriptions, CDs, and combos.
    skill_text_by_h: dict[int, str] = {}
    cds_by_h: dict[int, list[float]] = defaultdict(list)
    skill_count_by_h: dict[int, int] = defaultdict(int)
    if not skills_df.empty:
        for row in skills_df.itertuples(index=False):
            hid = int(row.hero_id)
            desc = _FONT_TAG_RE.sub("", str(getattr(row, "skill_desc", "") or ""))
            skill_text_by_h[hid] = skill_text_by_h.get(hid, "") + " " + desc
            skill_count_by_h[hid] += 1
            m = _CD_RE.search(str(getattr(row, "skill_cd", "") or ""))
            if m:
                cds_by_h[hid].append(float(m.group(1)))

    combo_text_by_h: dict[int, str] = {}
    if not combos_df.empty:
        for row in combos_df.itertuples(index=False):
            hid = int(row.hero_id)
            combo_text_by_h[hid] = (
                combo_text_by_h.get(hid, "")
                + " "
                + str(getattr(row, "title", "") or "")
                + " "
                + str(getattr(row, "desc", "") or "")
            )

    mech_rows: list[dict[str, float]] = []
    for hid in hero_ids:
        txt = (skill_text_by_h.get(hid, "") + " " + combo_text_by_h.get(hid, "")).lower()
        txt = txt.replace("<1020>", "physical attack").replace("<1030>", "magic power")
        d_hits = _count_hits(txt, _DMG_PATTERNS)
        hc_hits = _count_hits(txt, _HARD_CC_PATTERNS)
        sc_hits = _count_hits(txt, _SOFT_CC_PATTERNS)
        mb_hits = _count_hits(txt, _MOBILITY_PATTERNS)
        df_hits = _count_hits(txt, _DEFENSE_PATTERNS)
        cds = cds_by_h.get(hid, [])
        row_d: dict[str, float] = {}
        for pfx, dct in (
            ("dmg_", d_hits),
            ("hcc_", hc_hits),
            ("scc_", sc_hits),
            ("mob_", mb_hits),
            ("def_", df_hits),
        ):
            for k, v in dct.items():
                row_d[pfx + k] = v
        row_d["hard_cc_count"] = float(sum(hc_hits.values()))
        row_d["soft_cc_count"] = float(sum(sc_hits.values()))
        row_d["mobility_count"] = float(sum(mb_hits.values()))
        row_d["defense_count"] = float(sum(df_hits.values()))
        row_d["cd_min"] = float(min(cds)) if cds else 6.0
        row_d["cd_mean"] = float(np.mean(cds)) if cds else 12.0
        row_d["cd_max"] = float(max(cds)) if cds else 35.0
        row_d["skill_count"] = float(skill_count_by_h.get(hid, 4))
        mech_rows.append(row_d)
    mech_df = pd.DataFrame(mech_rows)

    # Behavioral build fingerprint from hero_builds + hero_full_builds + equipment/emblems/spells.
    item_trait_map = _build_item_trait_map(eq_df)
    n_traits = len(_ITEM_TRAIT_KEYS)
    emblem_ids = (
        sorted(int(x) for x in em_df["emblem_id"].dropna().tolist())
        if not em_df.empty and "emblem_id" in em_df.columns
        else []
    )
    emblem_idx = {e: i for i, e in enumerate(emblem_ids)}
    spell_ids = (
        sorted(int(x) for x in sp_df["spell_id"].dropna().tolist())
        if not sp_df.empty and "spell_id" in sp_df.columns
        else []
    )
    spell_idx = {s: i for i, s in enumerate(spell_ids)}

    b_trait = np.zeros((n, n_traits), dtype=np.float64)
    b_emblem = np.zeros((n, len(emblem_ids)), dtype=np.float64)
    b_spell = np.zeros((n, len(spell_ids)), dtype=np.float64)
    b_wsum = np.zeros(n, dtype=np.float64)

    if not hb_df.empty:
        for row in hb_df.itertuples(index=False):
            hid = int(row.hero_id)
            if hid not in id_to_idx:
                continue
            hi = id_to_idx[hid]
            w = max(float(getattr(row, "pick_rate", 0.0) or 0.0), 1e-4)
            b_wsum[hi] += w
            eids = [
                int(x)
                for x in str(getattr(row, "core_equip_ids", "") or "").split("|")
                if x.strip().isdigit()
            ]
            if eids:
                inv = w / len(eids)
                for eid in eids:
                    tr = item_trait_map.get(eid)
                    if tr is not None:
                        b_trait[hi] += inv * np.asarray(tr, dtype=np.float64)
            emb = getattr(row, "emblem_id", None)
            if emb is not None and not pd.isna(emb) and int(emb) in emblem_idx:
                b_emblem[hi, emblem_idx[int(emb)]] += w
            sp = getattr(row, "spell_id", None)
            if sp is not None and not pd.isna(sp) and int(sp) in spell_idx:
                b_spell[hi, spell_idx[int(sp)]] += w

    if not fb_df.empty:
        for row in fb_df.itertuples(index=False):
            hid = int(row.hero_id)
            if hid not in id_to_idx:
                continue
            hi = id_to_idx[hid]
            w = 0.05 if b_wsum[hi] > 0 else 1.0
            b_wsum[hi] += w
            eids = [
                int(x)
                for x in str(getattr(row, "item_ids", "") or "").split("|")
                if x.strip().isdigit()
            ]
            if eids:
                inv = w / len(eids)
                for eid in eids:
                    tr = item_trait_map.get(eid)
                    if tr is not None:
                        b_trait[hi] += inv * np.asarray(tr, dtype=np.float64)
            emb = getattr(row, "emblem_id", None)
            if emb is not None and not pd.isna(emb) and int(emb) in emblem_idx:
                b_emblem[hi, emblem_idx[int(emb)]] += w
            sp = getattr(row, "spell_id", None)
            if sp is not None and not pd.isna(sp) and int(sp) in spell_idx:
                b_spell[hi, spell_idx[int(sp)]] += w

    denom = np.where(b_wsum > 1e-12, b_wsum, 1.0)[:, None]
    b_trait /= denom
    b_emblem /= denom
    b_spell /= denom

    blocks_all = meta_blocks + [mech_df.to_numpy(dtype=np.float64), b_trait]
    rich_names = meta_names + list(mech_df.columns) + [f"item:{k}" for k in _ITEM_TRAIT_KEYS]
    if b_emblem.shape[1] > 0:
        blocks_all.append(b_emblem)
        rich_names.extend([f"emb:{e}" for e in emblem_ids])
    if b_spell.shape[1] > 0:
        blocks_all.append(b_spell)
        rich_names.extend([f"spl:{s}" for s in spell_ids])

    rich_raw = np.hstack(blocks_all) if blocks_all else np.eye(n, dtype=np.float64)
    std = rich_raw.std(axis=0)
    std[std < 1e-9] = 1.0
    rich_z = (rich_raw - rich_raw.mean(axis=0)) / std
    u, s, _ = np.linalg.svd(rich_z, full_matrices=False)
    k = min(svd_k, rich_z.shape[1], max(1, n - 1))
    rich_x_svd = u[:, :k] * s[:k]
    cstd = rich_x_svd.std(axis=0)
    cstd[cstd < 1e-9] = 1.0
    rich_x_svd /= cstd

    # Marginal pick rates (for MNAR censoring weights) & global win rates (for GBDT context).
    pr_map: dict[int, float] = {}
    wr_map: dict[int, float] = {}
    if not rank_stats_df.empty and "hero_id" in rank_stats_df.columns:
        sub_rs = rank_stats_df
        if {"rank_tier", "days_window"}.issubset(rank_stats_df.columns):
            hi_rs = rank_stats_df[
                rank_stats_df["rank_tier"]
                .astype(str)
                .str.lower()
                .isin({"mythic", "honor", "glory"})
                & (rank_stats_df["days_window"] == 30)
            ]
            if not hi_rs.empty:
                sub_rs = hi_rs
        if "pick_rate" in sub_rs.columns:
            pr_map = sub_rs.groupby("hero_id")["pick_rate"].mean().to_dict()
        if "win_rate" in sub_rs.columns:
            wr_map = sub_rs.groupby("hero_id")["win_rate"].mean().to_dict()

    pick_rates = np.array(
        [max(float(pr_map.get(h, 0.005)), 1e-5) for h in hero_ids], dtype=np.float64
    )
    mean_pr = float(pick_rates.mean())
    if mean_pr > 1e-12:
        pick_rates /= mean_pr
    base_wrs = np.array([float(wr_map.get(h, 0.5)) for h in hero_ids], dtype=np.float64)

    primary_lanes = (
        [str(r or "").strip().lower() for r in ordered["primary_lane"].tolist()]
        if "primary_lane" in ordered.columns
        else [""] * n
    )
    all_lanes = (
        [
            {t.strip().lower() for t in str(r or "").split("|") if t.strip()}
            for r in ordered["lanes"].tolist()
        ]
        if "lanes" in ordered.columns
        else [set() for _ in range(n)]
    )
    col_map: dict[str, np.ndarray] = {nm: rich_raw[:, i] for i, nm in enumerate(rich_names)}

    return RichFeatureBundle(
        hero_ids=hero_ids,
        id_to_idx=id_to_idx,
        lean_x=lean_x,
        rich_raw=rich_raw,
        rich_names=rich_names,
        rich_x_svd=rich_x_svd,
        item_traits=b_trait,
        trait_keys=_ITEM_TRAIT_KEYS,
        pick_rates=pick_rates,
        base_wrs=base_wrs,
        primary_lanes=primary_lanes,
        all_lanes=all_lanes,
        col_map=col_map,
    )


def build_relation_priors(
    relations_df: pd.DataFrame, id_to_idx: dict[int, int]
) -> tuple[
    dict[tuple[int, int], float],
    dict[tuple[int, int], float],
    dict[tuple[int, int], tuple[int, int, int]],
]:
    """Extract calibrated official ``hero_relations`` priors and (strong, weak, assist) flags."""
    rel_counter: dict[tuple[int, int], float] = {}
    rel_synergy: dict[tuple[int, int], float] = {}
    flags: dict[tuple[int, int], list[int]] = defaultdict(lambda: [0, 0, 0])
    if relations_df.empty:
        return rel_counter, rel_synergy, {}

    for row in relations_df.itertuples(index=False):
        ia = id_to_idx.get(int(row.hero_id))
        ib = id_to_idx.get(int(row.target_hero_id))
        if ia is None or ib is None or ia == ib:
            continue
        rt = str(row.relation_type)
        if rt == "strong":
            rel_counter[(ia, ib)] = RELATION_PRIOR_STRONG
            flags[(ia, ib)][0] = 1
        elif rt == "weak":
            rel_counter[(ia, ib)] = RELATION_PRIOR_WEAK
            flags[(ia, ib)][1] = 1
        elif rt == "assist":
            rel_synergy[(ia, ib)] = RELATION_PRIOR_ASSIST
            rel_synergy.setdefault((ib, ia), RELATION_PRIOR_ASSIST)
            flags[(ia, ib)][2] = 1
            flags[(ib, ia)][2] = 1

    return rel_counter, rel_synergy, {k: (v[0], v[1], v[2]) for k, v in flags.items()}


def build_gbdt_pair_features(
    feats: RichFeatureBundle,
    ia: np.ndarray,
    ib: np.ndarray,
    rel_flags: dict[tuple[int, int], tuple[int, int, int]],
    rel_counter: dict[tuple[int, int], float],
    rel_synergy: dict[tuple[int, int], float],
    gu: np.ndarray,
    gv: np.ndarray,
    *,
    symmetric: bool,
    g_dot_override: np.ndarray | None = None,
    g_cos_override: np.ndarray | None = None,
) -> np.ndarray:
    """Build explicit static pair features + leak-free graph SVD interactions for GBDT."""
    col = feats.col
    pl = feats.primary_lanes
    al = feats.all_lanes
    base_wr = feats.base_wrs
    ti = {k: i for i, k in enumerate(feats.trait_keys)}
    bt = feats.item_traits

    ia_l = ia.tolist()
    ib_l = ib.tolist()
    same_prim = np.array(
        [1.0 if (pl[a] and pl[a] == pl[b]) else 0.0 for a, b in zip(ia_l, ib_l, strict=True)],
        dtype=np.float64,
    )
    overlap_lane = np.array(
        [1.0 if (al[a] & al[b]) else 0.0 for a, b in zip(ia_l, ib_l, strict=True)],
        dtype=np.float64,
    )

    hcc = col("hard_cc_count")
    scc = col("soft_cc_count")
    mob = col("mobility_count")
    dfn = col("defense_count")
    dmg_p = col("dmg_physical")
    dmg_m = col("dmg_magic")
    dmg_t = col("dmg_true_dmg")
    dmg_hp = col("dmg_pct_hp_dmg")
    cd_mean = col("cd_mean")
    cd_max = col("cd_max")
    dur = col("ability_durability") / 100.0
    off = col("ability_offense") / 100.0
    ctl = col("ability_control") / 100.0

    role_cols = [c for c in feats.rich_names if c.startswith("roles:")]
    if role_cols:
        r_mat = np.column_stack([col(c) for c in role_cols])
        same_role_dot = np.sum(r_mat[ia] * r_mat[ib], axis=1)
    else:
        same_role_dot = np.zeros(len(ia), dtype=np.float64)

    both_mm = col("roles:marksman")[ia] * col("roles:marksman")[ib]
    both_mage = col("roles:mage")[ia] * col("roles:mage")[ib]
    both_jng = col("lanes:jungle")[ia] * col("lanes:jungle")[ib]
    both_gold = col("lanes:gold")[ia] * col("lanes:gold")[ib]
    both_roam = col("lanes:roam")[ia] * col("lanes:roam")[ib]
    both_mid = col("lanes:mid")[ia] * col("lanes:mid")[ib]
    both_exp = col("lanes:exp")[ia] * col("lanes:exp")[ib]

    ah_a, ah_b = bt[ia, ti["anti_heal"]], bt[ib, ti["anti_heal"]]
    tk_a, tk_b = bt[ia, ti["tank_hp"]], bt[ib, ti["tank_hp"]]
    as_a, as_b = bt[ia, ti["atk_spd"]], bt[ib, ti["atk_spd"]]
    cr_a, cr_b = bt[ia, ti["crit"]], bt[ib, ti["crit"]]
    pb_a, pb_b = bt[ia, ti["pen_burst"]], bt[ib, ti["pen_burst"]]
    vp_a, vp_b = bt[ia, ti["vamp"]], bt[ib, ti["vamp"]]
    cd_a, cd_b = bt[ia, ti["cdr_mana"]], bt[ib, ti["cdr_mana"]]

    rf_s = np.array(
        [rel_flags.get((a, b), (0, 0, 0))[0] for a, b in zip(ia_l, ib_l, strict=True)],
        dtype=np.float64,
    )
    rf_w = np.array(
        [rel_flags.get((a, b), (0, 0, 0))[1] for a, b in zip(ia_l, ib_l, strict=True)],
        dtype=np.float64,
    )
    rf_a = np.array(
        [rel_flags.get((a, b), (0, 0, 0))[2] for a, b in zip(ia_l, ib_l, strict=True)],
        dtype=np.float64,
    )
    rel_map = rel_synergy if symmetric else rel_counter
    rp = np.array(
        [rel_map.get((a, b), 0.0) for a, b in zip(ia_l, ib_l, strict=True)], dtype=np.float64
    )

    if g_dot_override is not None and g_cos_override is not None:
        g_dot = g_dot_override
        g_cos = g_cos_override
    else:
        g_dot = np.sum(gu[ia] * gv[ib], axis=1)
        g_cos = g_dot / (np.linalg.norm(gu[ia], axis=1) * np.linalg.norm(gv[ib], axis=1) + 1e-9)

    xs_k = min(6, feats.rich_x_svd.shape[1])
    xs = feats.rich_x_svd[:, :xs_k]

    cols: list[Any] = [
        same_prim,
        overlap_lane,
        same_role_dot,
        both_mm,
        both_mage,
        both_jng,
        both_gold,
        both_roam,
        both_mid,
        both_exp,
        base_wr[ia] - base_wr[ib],
        base_wr[ia] + base_wr[ib],
        hcc[ia] * mob[ib],
        mob[ia] * hcc[ib],
        ah_a * dfn[ib],
        dfn[ia] * ah_b,
        ah_a * vp_b,
        vp_a * ah_b,
        dmg_t[ia] * tk_b,
        tk_a * dmg_t[ib],
        dmg_hp[ia] * tk_b,
        tk_a * dmg_hp[ib],
        pb_a * (1.0 - dur[ib]),
        (1.0 - dur[ia]) * pb_b,
        dur[ia] - dur[ib],
        off[ia] - off[ib],
        ctl[ia] - ctl[ib],
        dur[ia] + dur[ib],
        off[ia] + off[ib],
        ctl[ia] + ctl[ib],
        hcc[ia] - hcc[ib],
        scc[ia] - scc[ib],
        mob[ia] - mob[ib],
        dfn[ia] - dfn[ib],
        hcc[ia] + hcc[ib],
        mob[ia] + mob[ib],
        dfn[ia] + dfn[ib],
        dmg_p[ia] * dmg_m[ib] + dmg_m[ia] * dmg_p[ib],
        dmg_p[ia] * dmg_p[ib],
        dmg_m[ia] * dmg_m[ib],
        cd_mean[ia] - cd_mean[ib],
        cd_max[ia] - cd_max[ib],
        as_a - as_b,
        cr_a - cr_b,
        pb_a - pb_b,
        tk_a - tk_b,
        vp_a - vp_b,
        cd_a - cd_b,
        as_a * as_b,
        tk_a * tk_b,
        pb_a * pb_b,
        rf_s,
        rf_w,
        rf_a,
        rp,
        g_dot,
        g_cos,
        xs[ia] - xs[ib],
        xs[ia] + xs[ib],
    ]
    return np.column_stack(cols)


def graph_svd_feature_indices(svd_width: int) -> tuple[int, int]:
    """Return column offsets of (g_dot, g_cos) inside build_gbdt_pair_features output."""
    tail = 2 * min(6, svd_width)
    return -(tail + 2), -(tail + 1)
