"""Pure parsers and normalizers for official + Fandom reference datasets."""

from __future__ import annotations

import ast
import json
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pandas as pd

from mlbb_ds.config import ProjectPaths

_FONT_TAG_RE = re.compile(r"</?font\b[^>]*>", re.IGNORECASE)
_BR_TAG_RE = re.compile(r"<br\s*/?>", re.IGNORECASE)
_TOKEN_RE = re.compile(r"<#[^>]+>")
_WIKI_LINK_RE = re.compile(r"\[\[(?:[^|\]]*\|)?([^\]]+)\]\]")
_EMPTY_PASSIVE_RE = re.compile(r"^\s*:\s*$")
_LIVE_CURRENT_COUNTER_RE = re.compile(r"\s*\(Current:\s*\)", re.IGNORECASE)

# Known Roam & Jungle boot blessing names (never standalone shop items).
_BOOT_BLESSING_NAMES: frozenset[str] = frozenset(
    {
        "conceal",
        "encourage",
        "favor",
        "dire hit",
        "ice retribution",
        "flame retribution",
        "bloody retribution",
    }
)

# Known Moonton <-> Fandom equipment naming differences (normalized keys).
_EQUIPMENT_NAME_ALIASES: dict[str, str] = {
    "magic boots": "magic shoes",
    "demon boots": "demon shoes",
    "roaming boots": "boots",
    "speed boots": "boots",
    "athena s shield": "valkyrie s shield",
}

# Known mlbbcore <-> Fandom talent naming differences (normalized keys).
_TALENT_NAME_ALIASES: dict[str, str] = {
    "weapons master": "weapon master",
}

# Known hero-exclusive passive items omitted from Moonton's shop catalog (`en_equip.json`).
_HERO_EXCLUSIVE_ITEMS: dict[int, str] = {
    10001: "Lantern of Hope",  # Floryn passive slot item
}

_RANK_ID_TO_TIER: dict[str, str] = {
    "101": "all",
    "5": "epic",
    "6": "legend",
    "7": "mythic",
    "8": "honor",
    "9": "glory",
}


def extract_blessing_name(raw: Any) -> str:
    """Return a clean human-readable boot blessing name, never a JSON/dict repr."""
    if raw is None:
        return ""
    if isinstance(raw, dict):
        return str(raw.get("name") or "").strip()
    text = str(raw).strip()
    if not text or text.lower() in ("none", "null", "nan"):
        return ""
    if text.startswith("{") and text.endswith("}"):
        parsed: Any = None
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError:
            try:
                parsed = ast.literal_eval(text)
            except (ValueError, SyntaxError):
                parsed = None
        if isinstance(parsed, dict):
            return str(parsed.get("name") or "").strip()
        return ""
    return text


_TYPO_BV_RE = re.compile(r"\bbv (\d+) seconds?\b", re.IGNORECASE)
_HYPHEN_SPACE_RE = re.compile(r"([A-Za-z])- ([A-Za-z])")


def normalize_reference_text(raw: str) -> str:
    """Fix minor upstream wording/punctuation defects in reference text."""
    if not raw:
        return ""
    text = str(raw)
    text = _TYPO_BV_RE.sub(
        lambda m: f"by {m.group(1)} {'second' if m.group(1) == '1' else 'seconds'}",
        text,
    )
    text = _HYPHEN_SPACE_RE.sub(r"\1 - \2", text)
    lines = [re.sub(r"[ \t]{2,}", " ", line).strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line).strip()


def clean_moonton_markup(raw: str) -> str:
    """Strip Moonton HTML/font/placeholder tags and normalize whitespace."""
    if not raw:
        return ""
    text = _BR_TAG_RE.sub("\n", str(raw))
    text = _FONT_TAG_RE.sub("", text)
    text = _TOKEN_RE.sub("", text)
    text = _LIVE_CURRENT_COUNTER_RE.sub("", text)
    cleaned_lines: list[str] = []
    for raw_line in text.splitlines():
        line = re.sub(r"[ \t]{2,}", " ", raw_line).strip()
        line = re.sub(r" +([.,;:!?])", r"\1", line)
        if line and not _EMPTY_PASSIVE_RE.match(line):
            cleaned_lines.append(line)
    return normalize_reference_text("\n".join(cleaned_lines).strip())


def _normalize_name(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(name).lower()).strip()


def _hyphen_slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(name).lower()).strip("-")


def _alnum_slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(name).lower())


def resolve_hero_slug_map(
    heroes_df: pd.DataFrame | None,
) -> tuple[dict[str, tuple[int, str]], dict[str, tuple[int, str]]]:
    """Build hyphenated and punctuation-stripped slug maps to ``(hero_id, name)``."""
    by_hyphen: dict[str, tuple[int, str]] = {}
    by_alnum: dict[str, tuple[int, str]] = {}
    if heroes_df is None or heroes_df.empty:
        return by_hyphen, by_alnum
    for row in heroes_df.itertuples(index=False):
        hid_raw = getattr(row, "hero_id", None)
        if hid_raw is None or pd.isna(hid_raw):
            continue
        hid = int(hid_raw)
        name = str(getattr(row, "name", "") or "").strip()
        if not name:
            continue
        by_hyphen[_hyphen_slug(name)] = (hid, name)
        by_alnum[_alnum_slug(name)] = (hid, name)
    return by_hyphen, by_alnum


def map_build_item(
    raw_item_id: int,
    catalog_name: str,
    catalog_icon: str,
    equip_by_id: dict[int, dict[str, Any]],
    equip_by_name: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Map an ``mlbbcore`` item ID onto our official ``equipment`` table."""
    exact = equip_by_id.get(raw_item_id)
    if exact is not None:
        return {
            "source_item_id": raw_item_id,
            "source_name": catalog_name or str(exact["name"]),
            "mapped_equip_id": int(exact["equip_id"]),
            "mapped_equip_name": str(exact["name"]),
            "mapping_status": "exact_id",
            "gold_cost": exact.get("gold_cost"),
            "tier": str(exact.get("tier") or ""),
            "icon_local_path": str(exact.get("icon_local_path") or ""),
            "icon_url": str(exact.get("icon_url") or catalog_icon or ""),
        }

    norm = _normalize_name(catalog_name)
    alias_row = equip_by_name.get(norm)
    if alias_row is None:
        alias_key = _EQUIPMENT_NAME_ALIASES.get(norm)
        if alias_key:
            alias_row = equip_by_name.get(alias_key)
    if alias_row is not None:
        return {
            "source_item_id": raw_item_id,
            "source_name": catalog_name or str(alias_row["name"]),
            "mapped_equip_id": int(alias_row["equip_id"]),
            "mapped_equip_name": str(alias_row["name"]),
            "mapping_status": "name_alias",
            "gold_cost": alias_row.get("gold_cost"),
            "tier": str(alias_row.get("tier") or ""),
            "icon_local_path": str(alias_row.get("icon_local_path") or ""),
            "icon_url": str(alias_row.get("icon_url") or catalog_icon or ""),
        }

    if raw_item_id in _HERO_EXCLUSIVE_ITEMS:
        display_name = catalog_name or _HERO_EXCLUSIVE_ITEMS[raw_item_id]
        return {
            "source_item_id": raw_item_id,
            "source_name": display_name,
            "mapped_equip_id": raw_item_id,
            "mapped_equip_name": display_name,
            "mapping_status": "hero_exclusive",
            "gold_cost": None,
            "tier": "exclusive",
            "icon_local_path": "",
            "icon_url": catalog_icon or "",
        }

    return {
        "source_item_id": raw_item_id,
        "source_name": catalog_name or f"item_{raw_item_id}",
        "mapped_equip_id": None,
        "mapped_equip_name": catalog_name or f"item_{raw_item_id}",
        "mapping_status": "unmapped",
        "gold_cost": None,
        "tier": "",
        "icon_local_path": "",
        "icon_url": catalog_icon or "",
    }


def map_build_talent(
    raw_talent_id: int,
    catalog_name: str,
    talents_by_name: dict[str, dict[str, Any]],
) -> tuple[str, str]:
    """Map an ``mlbbcore`` numeric talent ID onto Fandom ``talent_id`` & display name."""
    norm = _normalize_name(catalog_name)
    entry = talents_by_name.get(norm)
    if entry is None:
        alias = _TALENT_NAME_ALIASES.get(norm)
        if alias:
            entry = talents_by_name.get(alias)
    if entry is not None:
        return str(entry["talent_id"]), str(entry["name"])
    return f"unmapped_{raw_talent_id}", catalog_name or f"talent_{raw_talent_id}"


def _parse_iso_dt(val: str | None) -> datetime | None:
    if not val:
        return None
    raw = str(val).strip()
    if not raw:
        return None
    try:
        if raw.endswith("Z"):
            raw = f"{raw[:-1]}+00:00"
        dt = datetime.fromisoformat(raw)
        return dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)
    except ValueError:
        return None


def _is_stale(source_ts: str | None, latest_patch_dt: datetime | None) -> bool | None:
    src_dt = _parse_iso_dt(source_ts)
    if src_dt is None or latest_patch_dt is None:
        return None
    return src_dt < latest_patch_dt


def _safe_int(val: Any) -> int | None:
    if val is None or val == "":
        return None
    text = str(val).replace(",", "").strip()
    if not text:
        return None
    m = re.match(r"^-?\d+", text)
    return int(m.group(0)) if m else None


def parse_fandom_lua_equipment(lua_text: str) -> dict[str, dict[str, str]]:
    """Parse Fandom ``Module:Equipment/data`` Lua table into normalized-name entries."""
    result: dict[str, dict[str, str]] = {}
    if not lua_text:
        return result

    entry_pattern = re.compile(r'\["([^"]+)"\]\s*=\s*\{([^{}]*)\}', re.DOTALL)
    field_pattern = re.compile(r'\["([^"]+)"\]\s*=\s*"((?:\\.|[^"\\])*)"', re.DOTALL)

    for entry_match in entry_pattern.finditer(lua_text):
        item_name = entry_match.group(1).strip()
        body = entry_match.group(2)
        fields: dict[str, str] = {}
        for fmatch in field_pattern.finditer(body):
            fkey = fmatch.group(1).strip()
            fval = fmatch.group(2).replace('\\"', '"').replace("\\n", "\n").strip()
            fields[fkey] = fval
        if "price" in fields or "type" in fields or "recipe" in fields:
            fields.setdefault("name", item_name)
            result[_normalize_name(item_name)] = fields

    return result


def lookup_fandom_equipment(
    official_name: str,
    fandom_map: dict[str, dict[str, str]],
) -> tuple[dict[str, str] | None, str]:
    """Match an official item name against Fandom Lua entries with alias & boot fallback."""
    norm = _normalize_name(official_name)
    if norm in fandom_map:
        return fandom_map[norm], "exact"
    alias = _EQUIPMENT_NAME_ALIASES.get(norm)
    if alias and alias in fandom_map:
        return fandom_map[alias], "alias"
    if "-" in official_name:
        parent_norm = _normalize_name(official_name.split("-", 1)[0])
        if parent_norm in fandom_map:
            return fandom_map[parent_norm], "parent_boot"
        parent_alias = _EQUIPMENT_NAME_ALIASES.get(parent_norm)
        if parent_alias and parent_alias in fandom_map:
            return fandom_map[parent_alias], "parent_boot_alias"
    if "hunter s " in norm:
        parent_norm = norm.split("hunter s ", 1)[1].strip()
        if parent_norm in fandom_map:
            return fandom_map[parent_norm], "parent_boot"
        parent_alias = _EQUIPMENT_NAME_ALIASES.get(parent_norm)
        if parent_alias and parent_alias in fandom_map:
            return fandom_map[parent_alias], "parent_boot_alias"
    return None, "missing"


def parse_fandom_spell_cooldowns(wikitext: str) -> dict[str, dict[str, Any]]:
    """Extract ``cooldown_sec`` and ``unlock_level`` from ``{{Spell-box-skill}}`` blocks."""
    spells: dict[str, dict[str, Any]] = {}
    if not wikitext:
        return spells
    for block in re.findall(r"\{\{Spell-box-skill\s*(.*?)\}\}", wikitext, re.DOTALL):
        kv: dict[str, str] = {}
        for line in block.splitlines():
            stripped = line.strip()
            if stripped.startswith("|") and "=" in stripped:
                k, v = stripped[1:].split("=", 1)
                kv[k.strip().lower()] = v.strip()
        name = kv.get("name", "")
        if not name:
            continue
        spells[_normalize_name(name)] = {
            "name": name,
            "cooldown_sec": _safe_int(kv.get("cooldown")),
            "unlock_level": _safe_int(kv.get("level-unlock")),
        }
    return spells


def _extract_wiki_template_blocks(wikitext: str, prefix: str) -> list[dict[str, str]]:
    """Parse MediaWiki templates starting with ``{{<prefix>`` into key/value dicts."""
    blocks: list[dict[str, str]] = []
    start = 0
    marker = f"{{{{{prefix}"
    while (idx := wikitext.find(marker, start)) != -1:
        depth = 0
        end = idx
        while end < len(wikitext) - 1:
            two = wikitext[end : end + 2]
            if two == "{{":
                depth += 1
                end += 2
                continue
            if two == "}}":
                depth -= 1
                end += 2
                if depth == 0:
                    break
                continue
            end += 1
        raw_block = wikitext[idx + 2 : max(idx + 2, end - 2)]
        # Split on top-level `|` outside nested `{{...}}` and `[[...]]`
        parts: list[str] = []
        buf: list[str] = []
        brace_depth = 0
        bracket_depth = 0
        pos = 0
        n = len(raw_block)
        while pos < n:
            two = raw_block[pos : pos + 2]
            if two == "{{":
                brace_depth += 1
                buf.append(two)
                pos += 2
                continue
            if two == "}}" and brace_depth > 0:
                brace_depth -= 1
                buf.append(two)
                pos += 2
                continue
            if two == "[[":
                bracket_depth += 1
                buf.append(two)
                pos += 2
                continue
            if two == "]]" and bracket_depth > 0:
                bracket_depth -= 1
                buf.append(two)
                pos += 2
                continue
            ch = raw_block[pos]
            if ch == "|" and brace_depth == 0 and bracket_depth == 0:
                parts.append("".join(buf))
                buf = []
            else:
                buf.append(ch)
            pos += 1
        if buf:
            parts.append("".join(buf))

        kv: dict[str, str] = {}
        for part in parts[1:]:
            if "=" in part:
                k, v = part.split("=", 1)
                key = k.strip().lower()
                if key:
                    kv[key] = v.strip()
        blocks.append(kv)
        start = end
    return blocks


def parse_fandom_emblem_talents(wikitext: str) -> list[dict[str, Any]]:
    """Parse all universal Tier 1-3 talents from Fandom ``Emblems`` wikitext."""
    if not wikitext:
        return []
    tier_labels = {
        1: "Standard Talent (Tier 1)",
        2: "Standard Talent (Tier 2)",
        3: "Core Talent (Tier 3)",
    }
    seen_ids: set[str] = set()
    talents: list[dict[str, Any]] = []

    for prefix in ("New-basic-emblem-set", "New-custom-emblem-set"):
        for kv in _extract_wiki_template_blocks(wikitext, prefix):
            origin_emblem = kv.get("name", "").strip()
            for key, val in kv.items():
                m = re.match(r"^(?:standard|core)talent(\d+)\.(\d+)$", key)
                if not m:
                    continue
                tier = int(m.group(1))
                slot = m.group(2)
                kind = "core" if key.startswith("core") else "standard"
                name = _WIKI_LINK_RE.sub(r"\1", val).strip()
                if not name:
                    continue
                desc_key = f"{kind}talent-descr{tier}.{slot}"
                desc = clean_moonton_markup(_WIKI_LINK_RE.sub(r"\1", kv.get(desc_key, "")))
                slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
                talent_id = f"t{tier}_{slug}"
                if talent_id in seen_ids:
                    continue
                seen_ids.add(talent_id)
                talents.append(
                    {
                        "talent_id": talent_id,
                        "name": name,
                        "tier": tier,
                        "tier_label": tier_labels.get(tier, f"Tier {tier}"),
                        "origin_emblem": origin_emblem,
                        "description": desc,
                    }
                )

    talents.sort(key=lambda r: (int(r["tier"]), str(r["name"]).lower()))
    return talents


def _read_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _local_icon_path(paths: ProjectPaths, subdir: str, item_id: Any, url: str) -> str:
    if not url:
        return ""
    ext = Path(urlparse(url).path).suffix or ".png"
    dest = paths.assets_reference_dir / subdir / f"{item_id}{ext}"
    if dest.exists() and dest.stat().st_size > 0:
        return dest.relative_to(paths.root).as_posix()
    return ""


def build_reference_tables(
    paths: ProjectPaths,
    *,
    heroes_df: pd.DataFrame | None = None,
) -> tuple[dict[str, pd.DataFrame], dict[str, Any] | None]:
    """Build normalized reference tables + freshness/gap audit from raw reference JSONs."""
    raw_dir = paths.raw_reference_dir
    if not raw_dir.exists() or not any(raw_dir.glob("*.json")):
        return {}, None

    manifest = _read_json(paths.reference_manifest_file)
    sources_meta = manifest.get("sources") or {}

    # 1. Official patch notes baseline
    patch_raw = _read_json(raw_dir / "official_patches.json")
    patch_rows: list[dict[str, Any]] = []
    latest_patch_dt: datetime | None = None
    latest_patch_info: dict[str, Any] = {}
    for rec in patch_raw.get("records") or []:
        ms = rec.get("start_time")
        ts_ms = int(ms) if isinstance(ms, (int, float)) else None
        ts_iso = (
            datetime.fromtimestamp(ts_ms / 1000, tz=UTC).isoformat() if ts_ms is not None else ""
        )
        tags = "|".join(
            str(t.get("title") or "").strip()
            for t in (rec.get("tag") or [])
            if isinstance(t, dict) and t.get("title")
        )
        row = {
            "article_id": str(rec.get("id") or rec.get("_object") or ""),
            "title": str(rec.get("title") or "").strip(),
            "published_at_ms": ts_ms,
            "published_at_iso": ts_iso,
            "tags": tags,
            "cover_url": str(rec.get("cover") or ""),
        }
        patch_rows.append(row)
        dt = _parse_iso_dt(ts_iso)
        if dt is not None and (latest_patch_dt is None or dt > latest_patch_dt):
            latest_patch_dt = dt
            latest_patch_info = {
                "title": row["title"],
                "published_at_iso": ts_iso,
            }
    patch_rows.sort(key=lambda r: r["published_at_ms"] or 0, reverse=True)
    patches_df = pd.DataFrame(
        patch_rows,
        columns=[
            "article_id",
            "title",
            "published_at_ms",
            "published_at_iso",
            "tags",
            "cover_url",
        ],
    )

    # Load Fandom raw revisions
    f_eq_raw = _read_json(raw_dir / "fandom_equipment_lua.json")
    f_eq_map = parse_fandom_lua_equipment(str(f_eq_raw.get("wikitext") or ""))
    f_eq_ts = str(f_eq_raw.get("timestamp") or "")
    f_eq_stale = _is_stale(f_eq_ts, latest_patch_dt)

    f_bs_raw = _read_json(raw_dir / "fandom_battle_spells.json")
    f_bs_map = parse_fandom_spell_cooldowns(str(f_bs_raw.get("wikitext") or ""))
    f_bs_ts = str(f_bs_raw.get("timestamp") or "")
    f_bs_stale = _is_stale(f_bs_ts, latest_patch_dt)

    f_em_raw = _read_json(raw_dir / "fandom_emblems.json")
    f_talents = parse_fandom_emblem_talents(str(f_em_raw.get("wikitext") or ""))
    f_em_ts = str(f_em_raw.get("timestamp") or "")
    f_em_stale = _is_stale(f_em_ts, latest_patch_dt)

    # 2. Equipment table (official primary + Fandom gold/recipe fill)
    off_eq_raw = _read_json(raw_dir / "official_equip.json")
    off_eq_list = off_eq_raw.get("equip_list") or []
    built_from_map: dict[int, list[int]] = {}
    for item in off_eq_list:
        eid = item.get("equipid")
        if eid is None:
            continue
        for target_raw in str(item.get("targetequipid") or "").split(";"):
            tid = _safe_int(target_raw)
            if tid is not None:
                built_from_map.setdefault(tid, []).append(int(eid))

    eq_rows: list[dict[str, Any]] = []
    eq_missing_gold: list[dict[str, Any]] = []
    for item in off_eq_list:
        eid = _safe_int(item.get("equipid"))
        if eid is None:
            continue
        name = normalize_reference_text(str(item.get("equipname") or ""))
        builds_into = [
            str(_safe_int(t))
            for t in str(item.get("targetequipid") or "").split(";")
            if _safe_int(t) is not None
        ]
        built_from = [str(x) for x in sorted(set(built_from_map.get(eid, [])))]
        if not builds_into:
            tier = "completed"
        elif built_from:
            tier = "mid"
        else:
            tier = "basic"

        passives_parts: list[str] = []
        for idx in range(1, 8):
            cleaned_p = clean_moonton_markup(str(item.get(f"equipskill{idx}") or ""))
            if cleaned_p:
                passives_parts.append(cleaned_p)
        if not passives_parts:
            fallback_p = clean_moonton_markup(str(item.get("equipskilldesc") or ""))
            if fallback_p:
                passives_parts.append(fallback_p)

        fandom_entry, match_kind = lookup_fandom_equipment(name, f_eq_map)
        gold_cost = _safe_int(fandom_entry.get("price")) if fandom_entry else None
        upgrade_cost = _safe_int(fandom_entry.get("upgrade_price")) if fandom_entry else None
        recipe_names = (
            "|".join(p.strip() for p in fandom_entry.get("recipe", "").split(",") if p.strip())
            if fandom_entry
            else ""
        )
        if gold_cost is None:
            eq_missing_gold.append({"equip_id": eid, "name": name})

        icon_url = str(item.get("equipicon") or "")
        eq_rows.append(
            {
                "equip_id": eid,
                "name": name,
                "category_id": str(item.get("equiptype") or ""),
                "category_name": str(item.get("equiptypename") or ""),
                "tier": tier,
                "gold_cost": gold_cost,
                "upgrade_cost": upgrade_cost,
                "recipe_names": recipe_names,
                "builds_into_ids": "|".join(builds_into),
                "built_from_ids": "|".join(built_from),
                "stats_clean": clean_moonton_markup(str(item.get("equiptips") or "")),
                "passives_clean": "\n".join(passives_parts),
                "icon_url": icon_url,
                "icon_local_path": _local_icon_path(paths, "equip", eid, icon_url),
                "salability": fandom_entry.get("salability", "") if fandom_entry else "",
                "availability": fandom_entry.get("availability", "") if fandom_entry else "",
                "fandom_match": match_kind,
                "data_source": "official_cdn+fandom" if fandom_entry else "official_cdn",
                "source_updated_at": f_eq_ts if fandom_entry else "",
                "is_stale_vs_patch": f_eq_stale if fandom_entry else None,
            }
        )
    eq_rows.sort(key=lambda r: int(r["equip_id"]))
    equipment_df = pd.DataFrame(
        eq_rows,
        columns=[
            "equip_id",
            "name",
            "category_id",
            "category_name",
            "tier",
            "gold_cost",
            "upgrade_cost",
            "recipe_names",
            "builds_into_ids",
            "built_from_ids",
            "stats_clean",
            "passives_clean",
            "icon_url",
            "icon_local_path",
            "salability",
            "availability",
            "fandom_match",
            "data_source",
            "source_updated_at",
            "is_stale_vs_patch",
        ],
    )

    # 3. Emblems table (official CDN only)
    off_em_raw = _read_json(raw_dir / "official_emblem.json")
    em_rows: list[dict[str, Any]] = []
    for item in off_em_raw.get("emblem") or []:
        eid = _safe_int(item.get("emblemid"))
        if eid is None:
            continue
        attr_obj = item.get("emblemattr") or {}
        icon_url = str(item.get("attriicon") or "")
        em_rows.append(
            {
                "emblem_id": eid,
                "name": str(item.get("emblemname") or "").strip(),
                "attr_id": str(attr_obj.get("emblemattrid") or ""),
                "level": 60,
                "attributes_clean": clean_moonton_markup(str(attr_obj.get("emblemattr") or "")),
                "icon_url": icon_url,
                "icon_local_path": _local_icon_path(paths, "emblems", eid, icon_url),
                "data_source": "official_cdn",
                "source_updated_at": str(
                    (sources_meta.get("official_emblem") or {}).get("source_updated_at") or ""
                ),
            }
        )
    em_rows.sort(key=lambda r: int(r["emblem_id"]))
    emblems_df = pd.DataFrame(
        em_rows,
        columns=[
            "emblem_id",
            "name",
            "attr_id",
            "level",
            "attributes_clean",
            "icon_url",
            "icon_local_path",
            "data_source",
            "source_updated_at",
        ],
    )

    # 4. Emblem talents table (Fandom Emblems page)
    talent_rows = [
        {
            **t,
            "description": normalize_reference_text(str(t.get("description") or "")),
            "data_source": "fandom_mlbb",
            "source_updated_at": f_em_ts,
            "is_stale_vs_patch": f_em_stale,
        }
        for t in f_talents
    ]
    emblem_talents_df = pd.DataFrame(
        talent_rows,
        columns=[
            "talent_id",
            "name",
            "tier",
            "tier_label",
            "origin_emblem",
            "description",
            "data_source",
            "source_updated_at",
            "is_stale_vs_patch",
        ],
    )

    # 5. Battle spells table (official __data.* primary + Fandom cooldown/level fill)
    off_bs_raw = _read_json(raw_dir / "official_battle_skill.json")
    bs_rows: list[dict[str, Any]] = []
    spells_missing_cd: list[dict[str, Any]] = []
    for item in off_bs_raw.get("battle_skill_list") or []:
        inner = item.get("__data") or {}
        sid = _safe_int(item.get("battleskillid") or inner.get("skillid"))
        if sid is None:
            continue
        name = str(inner.get("skillname") or "").strip()
        f_spell = f_bs_map.get(_normalize_name(name))
        cd_sec = f_spell.get("cooldown_sec") if f_spell else None
        unlock_lvl = f_spell.get("unlock_level") if f_spell else None
        if cd_sec is None:
            spells_missing_cd.append({"spell_id": sid, "name": name})
        icon_url = str(inner.get("skillicon") or "")
        bs_rows.append(
            {
                "spell_id": sid,
                "name": name,
                "cooldown_sec": cd_sec,
                "unlock_level": unlock_lvl,
                "description_clean": clean_moonton_markup(str(inner.get("skilldesc") or "")),
                "num_describe": str(inner.get("numdescribe") or ""),
                "icon_url": icon_url,
                "icon_local_path": _local_icon_path(paths, "spells", sid, icon_url),
                "data_source": "official_cdn+fandom" if f_spell else "official_cdn",
                "source_updated_at": f_bs_ts if f_spell else "",
                "is_stale_vs_patch": f_bs_stale if f_spell else None,
            }
        )
    bs_rows.sort(key=lambda r: int(r["spell_id"]))
    battle_spells_df = pd.DataFrame(
        bs_rows,
        columns=[
            "spell_id",
            "name",
            "cooldown_sec",
            "unlock_level",
            "description_clean",
            "num_describe",
            "icon_url",
            "icon_local_path",
            "data_source",
            "source_updated_at",
            "is_stale_vs_patch",
        ],
    )

    # 6. Hero builds table (mlbbcore.com builds.json mapped onto official + Fandom IDs)
    builds_raw = _read_json(raw_dir / "mlbbcore_builds.json")
    hero_builds_df, build_item_map_df, builds_gaps, builds_stale = _build_hero_builds_tables(
        builds_raw,
        heroes_df=heroes_df,
        equipment_df=equipment_df,
        emblems_df=emblems_df,
        emblem_talents_df=emblem_talents_df,
        battle_spells_df=battle_spells_df,
        latest_patch_dt=latest_patch_dt,
    )

    # 7. Full 6-item + flexItems hero builds table (mlbbhub.com mapped onto official IDs)
    full_builds_raw = _read_json(raw_dir / "mlbbhub_full_builds.json")
    hero_full_builds_df, full_builds_gaps = _build_hero_full_builds_table(
        full_builds_raw,
        equipment_df=equipment_df,
        emblems_df=emblems_df,
        emblem_talents_df=emblem_talents_df,
        battle_spells_df=battle_spells_df,
    )

    # 8. Equipment popularity dataset derived from recommended builds (no model retrain)
    popular_df = build_popular_equipment_table(
        equipment_df=equipment_df,
        hero_full_builds_df=hero_full_builds_df,
        hero_builds_df=hero_builds_df,
    )

    # Freshness & gap report
    rmp_watch = manifest.get("recommendmasterplan_watch") or {}
    freshness_sources: dict[str, Any] = {}
    for skey, meta in sorted(sources_meta.items()):
        entry = dict(meta)
        if skey.startswith("fandom_") or skey == "mlbbcore_builds":
            entry["is_stale_vs_patch"] = _is_stale(meta.get("source_updated_at"), latest_patch_dt)
        freshness_sources[skey] = entry

    freshness = {
        "generated_at_utc": datetime.now(UTC).isoformat(),
        "latest_official_patch": latest_patch_info,
        "sources": freshness_sources,
        "row_counts": {
            "equipment": len(equipment_df),
            "popular": len(popular_df),
            "emblems": len(emblems_df),
            "emblem_talents": len(emblem_talents_df),
            "battle_spells": len(battle_spells_df),
            "official_patches": len(patches_df),
            "hero_builds": len(hero_builds_df),
            "hero_full_builds": len(hero_full_builds_df),
            "build_item_mapping": len(build_item_map_df),
        },
        "gaps": {
            "equipment_missing_gold_cost_count": len(eq_missing_gold),
            "equipment_missing_gold_cost": eq_missing_gold,
            "spells_missing_cooldown_count": len(spells_missing_cd),
            "spells_missing_cooldown": spells_missing_cd,
            "emblem_talent_count": len(emblem_talents_df),
            "emblem_talents_expected": 26,
            "recommendmasterplan_nonempty_heroes": list(rmp_watch.get("hero_ids") or []),
            "builds_stale_vs_patch": builds_stale,
            **builds_gaps,
            **full_builds_gaps,
        },
    }

    tables = {
        "equipment": equipment_df,
        "popular": popular_df,
        "emblems": emblems_df,
        "emblem_talents": emblem_talents_df,
        "battle_spells": battle_spells_df,
        "official_patches": patches_df,
        "hero_builds": hero_builds_df,
        "hero_full_builds": hero_full_builds_df,
        "build_item_mapping": build_item_map_df,
    }
    return tables, freshness


def _is_special_equipment(name: str, gold_cost: Any, salability: str) -> bool:
    """Return True for non-standard items (potions, 0g/unpriced, non-salable toggles)."""
    if gold_cost is None or (isinstance(gold_cost, float) and pd.isna(gold_cost)):
        return True
    try:
        if int(round(float(gold_cost))) <= 0:
            return True
    except (TypeError, ValueError):
        return True
    if str(salability or "").strip().lower() == "no":
        return True
    if "potion" in str(name or "").strip().lower():
        return True
    return False


def build_popular_equipment_table(
    equipment_df: pd.DataFrame,
    hero_full_builds_df: pd.DataFrame | None = None,
    hero_builds_df: pd.DataFrame | None = None,
) -> pd.DataFrame:
    """Aggregate equipment popularity from recommended builds (mlbbhub + mlbbcore)."""
    cols = [
        "equip_id",
        "name",
        "category_name",
        "tier",
        "gold_cost",
        "is_special",
        "full_build_count",
        "flex_count",
        "core_hero_count",
        "core_pick_sum",
        "hero_count",
        "popular_score",
        "popular_rank",
        "data_source",
    ]
    if equipment_df.empty:
        return pd.DataFrame(columns=cols)

    fb_build_counts: dict[int, int] = {}
    fb_heroes: dict[int, set[int]] = {}
    fb_flex_counts: dict[int, int] = {}

    if hero_full_builds_df is not None and not hero_full_builds_df.empty:
        for row in hero_full_builds_df.itertuples(index=False):
            hid_raw = getattr(row, "hero_id", None)
            if hid_raw is None or pd.isna(hid_raw):
                continue
            hid = int(float(hid_raw))
            raw_items = str(getattr(row, "item_ids", "") or "")
            seen_in_build: set[int] = set()
            for part in raw_items.split("|"):
                part = part.strip()
                if part.isdigit():
                    seen_in_build.add(int(part))
            for eid in seen_in_build:
                fb_build_counts[eid] = fb_build_counts.get(eid, 0) + 1
                fb_heroes.setdefault(eid, set()).add(hid)

            flex_raw = str(getattr(row, "flex_items_json", "") or "").strip()
            if flex_raw and flex_raw.lower() != "nan":
                try:
                    flex_list = json.loads(flex_raw)
                except json.JSONDecodeError:
                    flex_list = []
                if isinstance(flex_list, list):
                    for fx in flex_list:
                        if not isinstance(fx, dict):
                            continue
                        if fx.get("kind") == "blessing":
                            continue
                        fx_id = fx.get("item_id")
                        if isinstance(fx_id, int):
                            fb_flex_counts[fx_id] = fb_flex_counts.get(fx_id, 0) + 1

    core_heroes: dict[int, set[int]] = {}
    core_pick_sum: dict[int, float] = {}

    if hero_builds_df is not None and not hero_builds_df.empty:
        # Select highest-signal rank slice per (hero_id, lane): glory -> all -> first available
        grouped_ranks: dict[tuple[int, str], dict[str, list[Any]]] = {}
        for row in hero_builds_df.itertuples(index=False):
            hid_raw = getattr(row, "hero_id", None)
            if hid_raw is None or pd.isna(hid_raw):
                continue
            hid = int(float(hid_raw))
            lane = str(getattr(row, "lane", "") or "").strip()
            rtier = str(getattr(row, "rank_tier", "") or "").strip()
            grouped_ranks.setdefault((hid, lane), {}).setdefault(rtier, []).append(row)

        for (hid, _lane), rank_map in grouped_ranks.items():
            if "glory" in rank_map:
                chosen_rows = rank_map["glory"]
            elif "all" in rank_map:
                chosen_rows = rank_map["all"]
            else:
                first_key = sorted(rank_map.keys())[0]
                chosen_rows = rank_map[first_key]
            for row in chosen_rows:
                pr_raw = getattr(row, "pick_rate", 0.0)
                pr = float(pr_raw) if pr_raw is not None and not pd.isna(pr_raw) else 0.0
                eq_raw = str(getattr(row, "core_equip_ids", "") or "")
                seen_in_core: set[int] = set()
                for part in eq_raw.split("|"):
                    part = part.strip()
                    if part.isdigit():
                        seen_in_core.add(int(part))
                for eid in seen_in_core:
                    core_heroes.setdefault(eid, set()).add(hid)
                    core_pick_sum[eid] = core_pick_sum.get(eid, 0.0) + pr

    records: list[dict[str, Any]] = []
    eq_unique = equipment_df.sort_values("equip_id").drop_duplicates(subset=["equip_id"])
    for row in eq_unique.itertuples(index=False):
        eid_raw = getattr(row, "equip_id", None)
        if eid_raw is None or pd.isna(eid_raw):
            continue
        eid = int(float(eid_raw))
        name = str(getattr(row, "name", "") or f"item_{eid}").strip()
        cat_name = str(getattr(row, "category_name", "") or "").strip()
        tier = str(getattr(row, "tier", "") or "").strip()
        gold_raw = getattr(row, "gold_cost", None)
        gold_val = (
            int(round(float(gold_raw))) if gold_raw is not None and not pd.isna(gold_raw) else None
        )
        salability = str(getattr(row, "salability", "") or "").strip()
        special = _is_special_equipment(name, gold_val, salability)

        n_fb = fb_build_counts.get(eid, 0)
        n_fx = fb_flex_counts.get(eid, 0)
        c_heroes = core_heroes.get(eid, set())
        f_heroes = fb_heroes.get(eid, set())
        union_heroes = f_heroes | c_heroes
        pr_sum = round(core_pick_sum.get(eid, 0.0), 4)
        score = round(n_fb * 1.0 + n_fx * 0.25 + pr_sum * 1.0, 2)

        records.append(
            {
                "equip_id": eid,
                "name": name,
                "category_name": cat_name,
                "tier": tier,
                "gold_cost": gold_val,
                "is_special": special,
                "full_build_count": n_fb,
                "flex_count": n_fx,
                "core_hero_count": len(c_heroes),
                "core_pick_sum": pr_sum,
                "hero_count": len(union_heroes),
                "popular_score": score,
                "popular_rank": None,
                "data_source": "mlbbhub+mlbbcore",
            }
        )

    records.sort(
        key=lambda r: (
            -float(r["popular_score"]),
            bool(r["is_special"]),
            -int(r["hero_count"]),
            -(int(r["gold_cost"]) if r["gold_cost"] is not None else 0),
            int(r["equip_id"]),
        )
    )
    rank = 1
    for rec in records:
        if float(rec["popular_score"]) > 0.0:
            rec["popular_rank"] = rank
            rank += 1

    return pd.DataFrame(records, columns=cols)


_FULL_BUILD_ITEM_ALIASES: dict[str, str] = {
    "haas s claws": "haas claws",
    "haass claws": "haas claws",
    "sky piercer": "sky piercer",
    "winter truncheon": "winter crown",
    "courage mask": "roam",
    "magic shoes": "magic boots",
    "demon shoes": "demon boots",
    "warrior boots": "warrior boots",
    "swift boots": "swift boots",
    "tough boots": "tough boots",
    "rapid boots": "rapid boots",
    "arcane boots": "arcane boots",
}


def _resolve_equip_id_by_name(
    name: str,
    equip_by_norm: dict[str, int],
    equip_by_compact: dict[str, int],
) -> int | None:
    norm = _normalize_name(name)
    if not norm:
        return None
    if norm in equip_by_norm:
        return equip_by_norm[norm]
    alias = _FULL_BUILD_ITEM_ALIASES.get(norm)
    if alias and alias in equip_by_norm:
        return equip_by_norm[alias]
    # Handle possessive variants like "Haas's Claws" vs "Haas' Claws" or "Queens" vs "Queen's"
    no_poss = re.sub(r"\bs\b", "", norm).strip()
    no_poss = re.sub(r"\s+", " ", no_poss)
    if no_poss in equip_by_norm:
        return equip_by_norm[no_poss]
    comp = re.sub(r"[^a-z0-9]", "", norm)
    if comp in equip_by_compact:
        return equip_by_compact[comp]
    return None


def _build_hero_full_builds_table(
    full_raw: dict[str, Any],
    *,
    equipment_df: pd.DataFrame,
    emblems_df: pd.DataFrame,
    emblem_talents_df: pd.DataFrame,
    battle_spells_df: pd.DataFrame,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Normalize ``mlbbhub_full_builds.json`` into ``hero_full_builds`` mapped to official IDs."""
    cols = [
        "hero_id",
        "hero_name",
        "slot",
        "build_id",
        "build_name",
        "role_context",
        "item_ids",
        "core_item_ids",
        "spell_id",
        "blessing",
        "emblem_id",
        "talent_ids",
        "flex_items_json",
        "patch",
        "source_day",
        "data_source",
    ]
    empty_gaps: dict[str, Any] = {
        "full_builds_heroes_mapped": 0,
        "full_builds_unmapped_items": [],
        "full_builds_unmapped_talents": [],
        "full_builds_unmapped_spells": [],
        "full_builds_unmapped_emblems": [],
    }
    heroes_map = full_raw.get("heroes")
    if not isinstance(heroes_map, dict) or not heroes_map:
        return pd.DataFrame(columns=cols), empty_gaps

    equip_by_norm: dict[str, int] = {}
    equip_by_compact: dict[str, int] = {}
    if not equipment_df.empty:
        for rec in equipment_df.to_dict(orient="records"):
            eid = _safe_int(rec.get("equip_id"))
            nm = str(rec.get("name") or "")
            if eid is None or not nm:
                continue
            norm = _normalize_name(nm)
            equip_by_norm.setdefault(norm, eid)
            equip_by_compact.setdefault(re.sub(r"[^a-z0-9]", "", norm), eid)

    emblem_by_norm: dict[str, int] = {}
    if not emblems_df.empty:
        for rec in emblems_df.to_dict(orient="records"):
            eid = _safe_int(rec.get("emblem_id"))
            nm = _normalize_name(str(rec.get("name") or ""))
            if eid is not None and nm:
                emblem_by_norm[nm] = eid

    spell_by_norm: dict[str, int] = {}
    if not battle_spells_df.empty:
        for rec in battle_spells_df.to_dict(orient="records"):
            sid = _safe_int(rec.get("spell_id"))
            nm = _normalize_name(str(rec.get("name") or ""))
            if sid is not None and nm:
                spell_by_norm[nm] = sid

    talent_by_norm: dict[str, str] = {}
    if not emblem_talents_df.empty:
        for rec in emblem_talents_df.to_dict(orient="records"):
            tid = str(rec.get("talent_id") or "").strip()
            nm = _normalize_name(str(rec.get("name") or ""))
            if tid and nm:
                talent_by_norm[nm] = tid

    unmapped_items: set[str] = set()
    unmapped_talents: set[str] = set()
    unmapped_spells: set[str] = set()
    unmapped_emblems: set[str] = set()
    mapped_heroes: set[int] = set()
    rows: list[dict[str, Any]] = []

    default_patch = str(full_raw.get("patch") or "")
    default_day = str(full_raw.get("day") or "")

    for hid_str, entry in sorted(heroes_map.items(), key=lambda kv: int(kv[0])):
        if not isinstance(entry, dict):
            continue
        hid = _safe_int(entry.get("hero_id") or hid_str)
        if hid is None:
            continue
        hero_name = str(entry.get("name") or f"hero_{hid}")
        patch = str(entry.get("patch") or default_patch)
        day = str(entry.get("day") or default_day)
        builds = entry.get("builds") or []
        if not isinstance(builds, list) or not builds:
            continue
        mapped_heroes.add(hid)

        for idx, b in enumerate(builds[:3], start=1):
            if not isinstance(b, dict):
                continue
            raw_items = b.get("items") or []
            item_ids: list[str] = []
            for it in raw_items:
                nm = str(it.get("name") if isinstance(it, dict) else it or "").strip()
                if not nm:
                    continue
                eid = _resolve_equip_id_by_name(nm, equip_by_norm, equip_by_compact)
                if eid is not None:
                    item_ids.append(str(eid))
                elif _normalize_name(nm) == "lantern of hope":
                    item_ids.append("10001")
                else:
                    unmapped_items.add(nm)

            raw_core = b.get("coreItems") or []
            core_ids: list[str] = []
            for it in raw_core:
                nm = str(it.get("name") if isinstance(it, dict) else it or "").strip()
                eid = _resolve_equip_id_by_name(nm, equip_by_norm, equip_by_compact)
                if eid is not None:
                    core_ids.append(str(eid))

            spell_obj = b.get("spell") or {}
            spell_name = str(
                spell_obj.get("name") if isinstance(spell_obj, dict) else spell_obj or ""
            ).strip()
            spell_id = spell_by_norm.get(_normalize_name(spell_name)) if spell_name else None
            if spell_name and spell_id is None:
                unmapped_spells.add(spell_name)

            em_obj = b.get("emblem") or {}
            em_name_raw = str(
                em_obj.get("name") if isinstance(em_obj, dict) else em_obj or ""
            ).strip()
            em_norm = _normalize_name(re.sub(r"\bemblem\b", "", em_name_raw, flags=re.I))
            if em_norm in ("common", "basic", "custom common", "basic common"):
                em_norm = "all"
            emblem_id = emblem_by_norm.get(em_norm) if em_norm else None
            if em_name_raw and emblem_id is None:
                unmapped_emblems.add(em_name_raw)

            raw_talents = (em_obj.get("talents") if isinstance(em_obj, dict) else None) or []
            talent_ids: list[str] = []
            for t in raw_talents:
                tnm = str(t.get("name") if isinstance(t, dict) else t or "").strip()
                if not tnm:
                    continue
                tnorm = _normalize_name(tnm)
                tnorm = _TALENT_NAME_ALIASES.get(tnorm, tnorm)
                tid = talent_by_norm.get(tnorm)
                if tid:
                    talent_ids.append(tid)
                else:
                    unmapped_talents.add(tnm)

            flex_out: list[dict[str, Any]] = []
            for fx in b.get("flexItems") or []:
                if not isinstance(fx, dict):
                    continue
                swap_item = fx.get("item") or {}
                rep_item = fx.get("replace") or {}
                swap_name = str(
                    swap_item.get("name") if isinstance(swap_item, dict) else ""
                ).strip()
                rep_name = str(rep_item.get("name") if isinstance(rep_item, dict) else "").strip()
                swap_id = _resolve_equip_id_by_name(swap_name, equip_by_norm, equip_by_compact)
                if swap_id is None and _normalize_name(swap_name) == "lantern of hope":
                    swap_id = 10001
                rep_id = _resolve_equip_id_by_name(rep_name, equip_by_norm, equip_by_compact)
                trigger = str(fx.get("trigger") or "").strip()
                if swap_id is not None:
                    flex_out.append(
                        {
                            "item_id": swap_id,
                            "replace_id": rep_id,
                            "trigger": trigger,
                        }
                    )
                elif _normalize_name(swap_name) in _BOOT_BLESSING_NAMES:
                    flex_out.append(
                        {
                            "kind": "blessing",
                            "name": swap_name,
                            "replace_name": rep_name,
                            "trigger": trigger,
                        }
                    )
                elif swap_name:
                    unmapped_items.add(swap_name)

            rows.append(
                {
                    "hero_id": hid,
                    "hero_name": hero_name,
                    "slot": _safe_int(b.get("slot")) or idx,
                    "build_id": str(b.get("id") or f"build-{idx}"),
                    "build_name": str(b.get("name") or f"Build #{idx}"),
                    "role_context": str(b.get("roleContext") or "").strip(),
                    "item_ids": "|".join(item_ids),
                    "core_item_ids": "|".join(core_ids),
                    "spell_id": spell_id,
                    "blessing": extract_blessing_name(b.get("blessing")),
                    "emblem_id": emblem_id,
                    "talent_ids": "|".join(talent_ids),
                    "flex_items_json": json.dumps(
                        flex_out, separators=(",", ":"), ensure_ascii=False
                    ),
                    "patch": patch,
                    "source_day": day,
                    "data_source": "mlbbhub",
                }
            )

    df = pd.DataFrame(rows, columns=cols)
    gaps = {
        "full_builds_heroes_mapped": len(mapped_heroes),
        "full_builds_unmapped_items": sorted(unmapped_items),
        "full_builds_unmapped_talents": sorted(unmapped_talents),
        "full_builds_unmapped_spells": sorted(unmapped_spells),
        "full_builds_unmapped_emblems": sorted(unmapped_emblems),
    }
    return df, gaps


def _build_hero_builds_tables(
    builds_raw: dict[str, Any],
    *,
    heroes_df: pd.DataFrame | None,
    equipment_df: pd.DataFrame,
    emblems_df: pd.DataFrame,
    emblem_talents_df: pd.DataFrame,
    battle_spells_df: pd.DataFrame,
    latest_patch_dt: datetime | None,
) -> tuple[pd.DataFrame, pd.DataFrame, dict[str, Any], bool | None]:
    """Normalize ``mlbbcore_builds.json`` into ``hero_builds`` and ``build_item_mapping``."""
    build_cols = [
        "hero_id",
        "hero_name",
        "lane",
        "rank_tier",
        "rank_order",
        "pick_rate",
        "win_rate",
        "spell_id",
        "spell_name",
        "emblem_id",
        "emblem_name",
        "talent_ids",
        "core_equip_ids",
        "core_equip_names",
        "mapping_status",
        "data_source",
        "source_day",
        "source_updated_at",
        "is_stale_vs_patch",
    ]
    map_cols = [
        "source_item_id",
        "source_name",
        "mapped_equip_id",
        "mapped_equip_name",
        "mapping_status",
        "gold_cost",
        "tier",
        "icon_local_path",
        "icon_url",
        "usage_count",
    ]
    empty_gaps: dict[str, Any] = {
        "builds_heroes_mapped": 0,
        "builds_missing_heroes": [],
        "builds_unmapped_items": [],
        "builds_unmapped_talents": [],
        "builds_unmapped_spells": [],
        "builds_unmapped_emblems": [],
    }
    heroes_payload = builds_raw.get("heroes")
    catalog = builds_raw.get("catalog") or {}
    if not isinstance(heroes_payload, dict) or not heroes_payload:
        return pd.DataFrame(columns=build_cols), pd.DataFrame(columns=map_cols), empty_gaps, None

    source_day = str(builds_raw.get("day") or "")
    source_ts = str(builds_raw.get("updatedAt") or "")
    is_stale = _is_stale(source_ts, latest_patch_dt)

    # Index existing reference tables
    equip_by_id: dict[int, dict[str, Any]] = {}
    equip_by_name: dict[str, dict[str, Any]] = {}
    if not equipment_df.empty:
        for rec in equipment_df.to_dict(orient="records"):
            eid = _safe_int(rec.get("equip_id"))
            if eid is not None:
                equip_by_id[eid] = rec
            nm = _normalize_name(str(rec.get("name") or ""))
            if nm and nm not in equip_by_name:
                equip_by_name[nm] = rec

    emblems_by_id: dict[int, str] = {}
    if not emblems_df.empty:
        for rec in emblems_df.to_dict(orient="records"):
            eid = _safe_int(rec.get("emblem_id"))
            if eid is not None:
                emblems_by_id[eid] = str(rec.get("name") or "")

    spells_by_id: dict[int, str] = {}
    if not battle_spells_df.empty:
        for rec in battle_spells_df.to_dict(orient="records"):
            sid = _safe_int(rec.get("spell_id"))
            if sid is not None:
                spells_by_id[sid] = str(rec.get("name") or "")

    talents_by_name: dict[str, dict[str, Any]] = {}
    if not emblem_talents_df.empty:
        for rec in emblem_talents_df.to_dict(orient="records"):
            nm = _normalize_name(str(rec.get("name") or ""))
            if nm:
                talents_by_name[nm] = rec

    cat_items = catalog.get("items") or {}
    cat_spells = catalog.get("spells") or {}
    cat_emblems = catalog.get("emblems") or {}
    cat_talents = catalog.get("talents") or {}

    by_hyphen, by_alnum = resolve_hero_slug_map(heroes_df)
    item_mappings: dict[int, dict[str, Any]] = {}
    item_usage: dict[int, int] = {}
    unmapped_talents: dict[int, str] = {}
    unmapped_spells: dict[int, str] = {}
    unmapped_emblems: dict[int, str] = {}
    mapped_hero_ids: set[int] = set()
    build_rows: list[dict[str, Any]] = []

    for slug, lanes_map in sorted(heroes_payload.items()):
        if not isinstance(lanes_map, dict):
            continue
        hero_match = by_hyphen.get(_hyphen_slug(slug)) or by_alnum.get(_alnum_slug(slug))
        if hero_match is None:
            continue
        hero_id, hero_name = hero_match
        mapped_hero_ids.add(hero_id)

        for lane_raw, ranks_map in sorted(lanes_map.items()):
            if not isinstance(ranks_map, dict):
                continue
            lane = str(lane_raw).strip().lower()
            for rank_raw, tuples in sorted(ranks_map.items()):
                rank_tier = _RANK_ID_TO_TIER.get(str(rank_raw), str(rank_raw).strip().lower())
                if not isinstance(tuples, list):
                    continue
                for order_idx, tup in enumerate(tuples, start=1):
                    if not isinstance(tup, list) or len(tup) < 6:
                        continue
                    pick_rate = float(tup[0]) if tup[0] is not None else 0.0
                    win_rate = float(tup[1]) if tup[1] is not None else 0.0
                    spell_id = _safe_int(tup[2])
                    emblem_id = _safe_int(tup[3])
                    raw_talents = tup[4] if isinstance(tup[4], list) else []
                    raw_items = tup[5] if isinstance(tup[5], list) else []

                    spell_name = ""
                    if spell_id is not None:
                        spell_name = spells_by_id.get(spell_id, "")
                        if not spell_name:
                            cat_sp = cat_spells.get(str(spell_id)) or {}
                            spell_name = str(cat_sp.get("name") or f"spell_{spell_id}")
                            unmapped_spells[spell_id] = spell_name

                    emblem_name = ""
                    if emblem_id is not None:
                        emblem_name = emblems_by_id.get(emblem_id, "")
                        if not emblem_name:
                            cat_em = cat_emblems.get(str(emblem_id)) or {}
                            emblem_name = str(cat_em.get("name") or f"emblem_{emblem_id}")
                            unmapped_emblems[emblem_id] = emblem_name

                    mapped_tids: list[str] = []
                    for rt in raw_talents:
                        rt_int = _safe_int(rt)
                        if rt_int is None:
                            continue
                        cat_t = cat_talents.get(str(rt_int)) or {}
                        t_id, t_name = map_build_talent(
                            rt_int, str(cat_t.get("name") or ""), talents_by_name
                        )
                        mapped_tids.append(t_id)
                        if t_id.startswith("unmapped_"):
                            unmapped_talents[rt_int] = t_name

                    mapped_eids: list[str] = []
                    mapped_enames: list[str] = []
                    statuses: set[str] = set()
                    for ri in raw_items:
                        ri_int = _safe_int(ri)
                        if ri_int is None:
                            continue
                        if ri_int not in item_mappings:
                            cat_i = cat_items.get(str(ri_int)) or {}
                            item_mappings[ri_int] = map_build_item(
                                ri_int,
                                str(cat_i.get("name") or ""),
                                str(cat_i.get("icon") or ""),
                                equip_by_id,
                                equip_by_name,
                            )
                        info = item_mappings[ri_int]
                        item_usage[ri_int] = item_usage.get(ri_int, 0) + 1
                        statuses.add(str(info["mapping_status"]))
                        eq_id_out = (
                            info["mapped_equip_id"]
                            if info["mapped_equip_id"] is not None
                            else ri_int
                        )
                        mapped_eids.append(str(eq_id_out))
                        mapped_enames.append(str(info["mapped_equip_name"]))

                    if "unmapped" in statuses:
                        row_status = "partial"
                    elif "hero_exclusive" in statuses:
                        row_status = "has_exclusive"
                    else:
                        row_status = "exact"

                    build_rows.append(
                        {
                            "hero_id": hero_id,
                            "hero_name": hero_name,
                            "lane": lane,
                            "rank_tier": rank_tier,
                            "rank_order": order_idx,
                            "pick_rate": round(pick_rate, 6),
                            "win_rate": round(win_rate, 6),
                            "spell_id": spell_id,
                            "spell_name": spell_name,
                            "emblem_id": emblem_id,
                            "emblem_name": emblem_name,
                            "talent_ids": "|".join(mapped_tids),
                            "core_equip_ids": "|".join(mapped_eids),
                            "core_equip_names": "|".join(mapped_enames),
                            "mapping_status": row_status,
                            "data_source": "mlbbcore",
                            "source_day": source_day,
                            "source_updated_at": source_ts,
                            "is_stale_vs_patch": is_stale,
                        }
                    )

    build_rows.sort(
        key=lambda r: (int(r["hero_id"]), str(r["lane"]), str(r["rank_tier"]), int(r["rank_order"]))
    )
    hero_builds_df = pd.DataFrame(build_rows, columns=build_cols)

    map_rows = [
        {**info, "usage_count": item_usage.get(iid, 0)}
        for iid, info in sorted(item_mappings.items())
    ]
    build_item_map_df = pd.DataFrame(map_rows, columns=map_cols)

    missing_heroes: list[dict[str, Any]] = []
    if heroes_df is not None and not heroes_df.empty:
        for row in heroes_df.sort_values("hero_id").itertuples(index=False):
            hid_raw = getattr(row, "hero_id", None)
            if hid_raw is None or pd.isna(hid_raw):
                continue
            hid = int(hid_raw)
            if hid not in mapped_hero_ids:
                missing_heroes.append(
                    {"hero_id": hid, "name": str(getattr(row, "name", "") or f"hero_{hid}")}
                )

    unmapped_items = [
        {
            "source_item_id": int(r["source_item_id"]),
            "source_name": str(r["source_name"]),
            "mapping_status": str(r["mapping_status"]),
        }
        for r in map_rows
        if r["mapping_status"] in ("unmapped", "hero_exclusive")
    ]

    gaps = {
        "builds_heroes_mapped": len(mapped_hero_ids),
        "builds_missing_heroes": missing_heroes,
        "builds_unmapped_items": unmapped_items,
        "builds_unmapped_talents": [
            {"talent_id": tid, "name": nm} for tid, nm in sorted(unmapped_talents.items())
        ],
        "builds_unmapped_spells": [
            {"spell_id": sid, "name": nm} for sid, nm in sorted(unmapped_spells.items())
        ],
        "builds_unmapped_emblems": [
            {"emblem_id": eid, "name": nm} for eid, nm in sorted(unmapped_emblems.items())
        ],
    }
    return hero_builds_df, build_item_map_df, gaps, is_stale
