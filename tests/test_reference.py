"""Offline unit tests for 2-source reference collection, parsing, and freshness."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import httpx

from mlbb_ds.config import PacingConfig, ProjectPaths
from mlbb_ds.dataset.builder import DatasetBuilder
from mlbb_ds.dataset.reference_builder import (
    build_popular_equipment_table,
    build_reference_tables,
    clean_moonton_markup,
    extract_blessing_name,
    lookup_fandom_equipment,
    map_build_item,
    map_build_talent,
    normalize_reference_text,
    parse_fandom_emblem_talents,
    parse_fandom_lua_equipment,
    parse_fandom_spell_cooldowns,
    resolve_hero_slug_map,
)
from mlbb_ds.scraper.client import PoliteGmsClient
from mlbb_ds.scraper.models import CmsMetadata, EndpointRegistry, EndpointSpec
from mlbb_ds.scraper.reference import (
    ReferenceCollector,
    extract_mlbbhub_builds_from_html,
    mlbbhub_hero_slug,
)

_SAMPLE_LUA = """return {
\t["Blade of Despair"] = {
\t\t["name"] = "Blade of Despair",
\t\t["price"] = "3010",
\t\t["upgrade_price"] = "1190",
\t\t["type"] = "Attack",
\t\t["recipe"] = "Legion Sword, Legion Sword",
\t\t["salability"] = "Yes",
\t\t["availability"] = "All heroes",
\t},
\t["Tough Boots"] = {
\t\t["name"] = "Tough Boots",
\t\t["price"] = "700",
\t\t["upgrade_price"] = "450",
\t\t["type"] = "Movement",
\t\t["recipe"] = "Boots",
\t},
\t["Magic Shoes"] = {
\t\t["name"] = "Magic Shoes",
\t\t["price"] = "710",
\t\t["upgrade_price"] = "460",
\t\t["type"] = "Movement",
\t\t["recipe"] = "Boots",
\t},
}"""

_SAMPLE_SPELLS_WT = """
{{Spell-box-skill
|name=Flicker
|cooldown=120
|level-unlock=19
|description=Blink a short distance.
}}
{{Spell-box-skill
|name=Retribution
|cooldown=35
|level-unlock=3
|description=Deal True Damage.
}}
"""

_SAMPLE_EMBLEMS_WT = """
{{New-basic-emblem-set|name= Basic Common
|standardtalent1.1= Thrill|standardtalent-descr1.1=Gain 16 Adaptive Attack.
|standardtalent1.2= Swift|standardtalent-descr1.2=Gain 10% Attack Speed.
|standardtalent2.1= Wilderness Blessing|standardtalent-descr2.1=Move faster in jungle.
|coretalent3.1= Impure Rage|coretalent-descr3.1=Extra adaptive damage.
}}
{{New-custom-emblem-set|name= Custom Mage
|standardtalent1.1= Inspire|image1=Inspire (Talent)|standardtalent-descr1.1=Cooldown Reduction +5%.
|standardtalent2.1= Weapon Master|image2=Weapon Master (Talent)|standardtalent-descr2.1=Bonus atk.
|coretalent3.1= Lethal Ignition|coretalent-descr3.1=Burn target after 3 hits.
}}
"""


def test_clean_moonton_markup_strips_tags_tokens_and_empty_passives() -> None:
    raw = (
        '+60 Attack<br><font color="ffe63c">Lethality</font>: <#bv 25>\n'
        'deals  (+0.6 Total Attack) (Current:  ) .\n: \n\n  Next line  '
    )
    assert (
        clean_moonton_markup(raw)
        == "+60 Attack\nLethality:\ndeals (+0.6 Total Attack).\nNext line"
    )


def test_normalize_reference_text_fixes_upstream_typos_and_hyphens() -> None:
    assert (
        normalize_reference_text("each Basic Attack reduces it bv 1 seconds, down to 3 seconds")
        == "each Basic Attack reduces it by 1 second, down to 3 seconds"
    )
    assert normalize_reference_text("Rapid Boots- Conceal") == "Rapid Boots - Conceal"
    assert (
        normalize_reference_text("reduces it bv 2 seconds.")
        == "reduces it by 2 seconds."
    )


def test_extract_blessing_name_never_leaks_dict_repr() -> None:
    assert extract_blessing_name({"slug": "conceal", "name": "Conceal"}) == "Conceal"
    assert (
        extract_blessing_name("{'slug': 'ice-retribution', 'name': 'Ice Retribution'}")
        == "Ice Retribution"
    )
    assert extract_blessing_name('{"slug": "favor", "name": "Favor"}') == "Favor"
    assert extract_blessing_name("Dire Hit") == "Dire Hit"
    assert extract_blessing_name(None) == ""
    assert extract_blessing_name("") == ""


def test_parse_fandom_lua_equipment_aliases_and_parent_boots() -> None:
    lua_map = parse_fandom_lua_equipment(_SAMPLE_LUA)
    assert "blade of despair" in lua_map

    bod, kind_bod = lookup_fandom_equipment("Blade of Despair", lua_map)
    assert bod is not None and kind_bod == "exact" and bod["price"] == "3010"

    magic_boots, kind_mb = lookup_fandom_equipment("Magic Boots", lua_map)
    assert magic_boots is not None and kind_mb == "alias" and magic_boots["price"] == "710"

    roam_tb, kind_rtb = lookup_fandom_equipment("Tough Boots - Conceal", lua_map)
    assert roam_tb is not None and kind_rtb == "parent_boot" and roam_tb["price"] == "700"

    jg_mb, kind_jmb = lookup_fandom_equipment("Ice Hunter's Magic Boots", lua_map)
    assert jg_mb is not None and kind_jmb == "parent_boot_alias" and jg_mb["price"] == "710"

    missing, kind_miss = lookup_fandom_equipment("Unknown Relic", lua_map)
    assert missing is None and kind_miss == "missing"


def test_parse_fandom_spells_and_interleaved_emblem_talents() -> None:
    spells = parse_fandom_spell_cooldowns(_SAMPLE_SPELLS_WT)
    assert spells["flicker"]["cooldown_sec"] == 120
    assert spells["flicker"]["unlock_level"] == 19
    assert spells["retribution"]["cooldown_sec"] == 35

    talents = parse_fandom_emblem_talents(_SAMPLE_EMBLEMS_WT)
    names = {t["name"] for t in talents}
    # Interleaved |image1=/|image2= params must not drop Inspire or Weapon Master.
    assert {
        "Thrill",
        "Swift",
        "Inspire",
        "Weapon Master",
        "Impure Rage",
        "Lethal Ignition",
    } <= names
    inspire = next(t for t in talents if t["name"] == "Inspire")
    assert inspire["tier"] == 1
    assert "Cooldown Reduction" in inspire["description"]


async def test_reference_collector_revid_skip_force_and_soft_fail(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()

    # Seed one non-empty recommendmasterplan to verify the zero-request watcher.
    detail_dir = paths.raw_static_dir / "details"
    detail_dir.mkdir(parents=True, exist_ok=True)
    (detail_dir / "1.json").write_text(
        json.dumps({"records": [{"hero": {"data": {"recommendmasterplan": [{"id": 99}]}}}]}),
        encoding="utf-8",
    )

    state = {"fandom_rev": 100, "fandom_calls": 0, "fail_fandom": False}

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "en_equip.json" in url:
            return httpx.Response(
                200,
                json={
                    "equip_list": [
                        {
                            "equipid": 1001,
                            "equipname": "Dagger",
                            "equiptype": "0",
                            "equiptypename": "Attack",
                            "targetequipid": "2001",
                            "equipicon": "https://cdn.example.com/1001.png",
                            "equipskill1": "\n: ",
                            "equipskilldesc": "",
                            "equiptips": "+15 Attack<br>",
                        },
                        {
                            "equipid": 2001,
                            "equipname": "Blade of Despair",
                            "equiptype": "0",
                            "equiptypename": "Attack",
                            "targetequipid": "",
                            "equipicon": "https://cdn.example.com/2001.png",
                            "equipskill1": "\nDespair: +25% atk",
                            "equipskilldesc": "\nDespair: +25% atk",
                            "equiptips": "+160 Attack<br>",
                        },
                    ]
                },
            )
        if "en_emblem.json" in url:
            return httpx.Response(
                200,
                json={
                    "emblem": [
                        {
                            "emblemid": 20005,
                            "emblemname": "Assassin",
                            "attriicon": "https://cdn.example.com/em.png",
                            "emblemattr": {
                                "emblemattrid": "2000560",
                                "emblemattr": "+14 Adaptive Pen\n",
                            },
                        }
                    ]
                },
            )
        if "en_battle_skill.json" in url:
            return httpx.Response(
                200,
                json={
                    "battle_skill_list": [
                        {
                            "battleskillid": 20100,
                            "skillname": "@__data.skillname1",
                            "skillicon": "@__data.skillicon",
                            "__data": {
                                "skillid": 20100,
                                "skillname": "Flicker",
                                "skillicon": "https://cdn.example.com/fl.png",
                                "skilldesc": "Blink.",
                                "numdescribe": "5;1",
                            },
                        }
                    ]
                },
            )
        if "/2672947" in url:
            patch_ms = int(datetime(2026, 12, 20, 0, 0, tzinfo=UTC).timestamp() * 1000)
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "data": {
                        "total": 1,
                        "records": [
                            {
                                "id": 500,
                                "data": {
                                    "id": 500,
                                    "title": "2.2.38 PATCH NOTES",
                                    "start_time": patch_ms,
                                    "tag": [{"title": "Patch"}],
                                },
                            }
                        ],
                    },
                },
            )
        if "fandom.com/api.php" in url:
            state["fandom_calls"] += 1
            if state["fail_fandom"]:
                return httpx.Response(503)
            title = request.url.params.get("titles", "")
            content = (
                _SAMPLE_LUA
                if "Equipment" in title
                else _SAMPLE_SPELLS_WT
                if "Battle" in title
                else _SAMPLE_EMBLEMS_WT
            )
            ts = "2026-09-24T11:19:54Z" if "Equipment" in title else "2026-12-24T12:15:54Z"
            return httpx.Response(
                200,
                json={
                    "query": {
                        "pages": {
                            "1": {
                                "title": title,
                                "revisions": [
                                    {
                                        "revid": state["fandom_rev"],
                                        "timestamp": ts,
                                        "user": "Editor",
                                        "comment": "update",
                                        "slots": {"main": {"*": content}},
                                    }
                                ],
                            }
                        }
                    }
                },
            )
        return httpx.Response(404)

    registry = EndpointRegistry(
        discovered_at=datetime.now(UTC).isoformat(),
        source="moonton_cms",
        endpoints={
            "official_articles": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/2669606/2672947"
            )
        },
        metadata=CmsMetadata(
            cdn_base_url="https://akmweb.youngjoygame.com/web/svnres/mlbb/homepage_2_9_99/latest",
            reference_urls={
                "equip": "https://cdn.example.com/en_equip.json",
                "emblem": "https://cdn.example.com/en_emblem.json",
                "battle_skill": "https://cdn.example.com/en_battle_skill.json",
            },
        ),
    )
    transport = httpx.MockTransport(handler)
    fast_pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0, batch_pause_sec=0.0)
    collector = ReferenceCollector(paths, pacing=fast_pacing)

    async with PoliteGmsClient(fast_pacing, transport=transport) as client:
        s1 = await collector.sync(
            client,
            registry,
            include_builds=False,
            include_full_builds=False,
            download_icons=False,
            transport=transport,
        )
        assert s1.official_fetched == 4
        assert s1.third_party_fetched == 3
        assert s1.patches_found == 1
        assert s1.recommendmasterplan_found == 1
        assert s1.recommendmasterplan_heroes == (1,)

        # Second run with same revid/sha skips rewriting.
        s2 = await collector.sync(
            client,
            registry,
            include_builds=False,
            include_full_builds=False,
            download_icons=False,
            transport=transport,
        )
        assert s2.skipped >= 6
        assert s2.third_party_fetched == 0

        # Third run with Fandom 503 fails softly without losing existing data.
        state["fail_fandom"] = True
        s3 = await collector.sync(
            client,
            registry,
            include_builds=False,
            include_full_builds=False,
            download_icons=False,
            transport=transport,
        )
        assert s3.failed == 3
        assert (paths.raw_reference_dir / "fandom_equipment_lua.json").exists()

    tables, freshness = build_reference_tables(paths)
    assert freshness is not None
    assert set(tables) == {
        "equipment",
        "popular",
        "emblems",
        "emblem_talents",
        "battle_spells",
        "official_patches",
        "hero_builds",
        "hero_full_builds",
        "build_item_mapping",
    }
    eq_df = tables["equipment"]
    bod = eq_df.loc[eq_df["equip_id"] == 2001].iloc[0]
    assert bod["tier"] == "completed"
    assert int(bod["gold_cost"]) == 3010
    assert bod["built_from_ids"] == "1001"
    assert bool(bod["is_stale_vs_patch"]) is True

    bs_df = tables["battle_spells"]
    assert bs_df.iloc[0]["name"] == "Flicker"
    assert int(bs_df.iloc[0]["cooldown_sec"]) == 120
    assert bool(bs_df.iloc[0]["is_stale_vs_patch"]) is False

    assert freshness["gaps"]["equipment_missing_gold_cost_count"] == 1  # Dagger absent from sample
    assert freshness["gaps"]["spells_missing_cooldown_count"] == 0
    assert freshness["gaps"]["recommendmasterplan_nonempty_heroes"] == [1]


def test_dataset_builder_reconciles_local_hero_squarehead_and_portrait(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    details_dir = paths.raw_static_dir / "details"
    details_dir.mkdir(parents=True, exist_ok=True)
    (details_dir / "1.json").write_text(
        json.dumps(
            {
                "hero_id": 1,
                "records": [
                    {
                        "hero_id": 1,
                        "head": "https://cdn.example.com/1/head.png",
                        "hero": {"data": {"heroid": 1, "name": "Miya", "squarehead": ""}},
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    hero_assets = paths.assets_heroes_dir / "1"
    hero_assets.mkdir(parents=True, exist_ok=True)
    (hero_assets / "head.png").write_bytes(b"png")
    (hero_assets / "squarehead.jpg").write_bytes(b"jpg")
    (hero_assets / "portrait.png").write_bytes(b"png")

    DatasetBuilder(paths).build()
    import pandas as pd

    imgs = pd.read_csv(paths.processed_dir / "hero_images.csv")
    kinds = set(imgs["asset_kind"].tolist())
    assert {"head", "squarehead", "portrait"} == kinds
    assert bool(imgs["exists_locally"].all()) is True


def test_mlbbcore_builds_collector_and_soft_fail(tmp_path) -> None:
    import asyncio

    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    reg = EndpointRegistry(
        discovered_at=datetime.now(UTC).isoformat(),
        source="test",
        endpoints={},
        metadata=CmsMetadata(ranks={}, timeframes={}, reference_urls={}),
    )
    sample_builds = {
        "contract": "gms-site-builds/1",
        "day": "2026-12-22",
        "updatedAt": "2026-12-22T02:11:06.783Z",
        "catalog": {
            "items": {
                "3005": {"name": "Windtalker", "icon": "https://cdn.example/3005.png"},
                "10001": {"name": "Lantern of Hope", "icon": "https://cdn.example/10001.png"},
            },
            "spells": {"20030": {"name": "Inspire"}},
            "emblems": {"20012": {"name": "Marksman"}},
            "talents": {"1221": {"name": "Weapons Master", "icon": "https://cdn.example/wm.png"}},
        },
        "heroes": {
            "miya": {
                "gold": {
                    "9": [[0.2, 0.56, 20030, 20012, [1221], [3005, 10001]]],
                }
            }
        },
    }
    fail_mode = {"on": False}

    def handler(req: httpx.Request) -> httpx.Response:
        if "mlbbcore.com" in str(req.url):
            if fail_mode["on"]:
                return httpx.Response(500, text="boom")
            return httpx.Response(200, json=sample_builds)
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)

    async def _run() -> None:
        fast = PacingConfig(min_delay_sec=0, max_delay_sec=0)
        collector = ReferenceCollector(paths, fast)
        async with PoliteGmsClient(fast) as client:
            # First fetch succeeds
            s1 = await collector.sync(
                client,
                reg,
                include_third_party=False,
                include_builds=True,
                include_full_builds=False,
                download_icons=False,
                transport=transport,
            )
            assert s1.builds_fetched == 1
            assert s1.builds_heroes == 1
            assert (paths.raw_reference_dir / "mlbbcore_builds.json").exists()

            # Second fetch skips unchanged SHA/day
            s2 = await collector.sync(
                client,
                reg,
                include_third_party=False,
                include_builds=True,
                include_full_builds=False,
                download_icons=False,
                transport=transport,
            )
            assert s2.builds_fetched == 0
            assert s2.skipped >= 1

            # Soft-fail preserves existing raw file
            fail_mode["on"] = True
            s3 = await collector.sync(
                client,
                reg,
                include_third_party=False,
                include_builds=True,
                include_full_builds=False,
                download_icons=False,
                force=True,
                transport=transport,
            )
            assert s3.builds_fetched == 0
            assert s3.failed >= 1
            assert "mlbbcore_builds" in (s3.last_error or "")
            assert (paths.raw_reference_dir / "mlbbcore_builds.json").exists()

    asyncio.run(_run())


def test_build_item_talent_and_hero_slug_mapping(tmp_path) -> None:
    import pandas as pd

    heroes_df = pd.DataFrame(
        [
            {"hero_id": 61, "name": "Chang'e"},
            {"hero_id": 83, "name": "X.Borg"},
            {"hero_id": 134, "name": "Dori"},
        ]
    )
    by_hyphen, by_alnum = resolve_hero_slug_map(heroes_df)
    assert by_alnum["change"] == (61, "Chang'e")
    assert by_alnum["xborg"] == (83, "X.Borg")
    assert by_hyphen["dori"] == (134, "Dori")

    eq_by_id = {
        3005: {
            "equip_id": 3005,
            "name": "Windtalker",
            "gold_cost": 1880,
            "tier": "completed",
            "icon_local_path": "assets/reference/equip/3005.png",
            "icon_url": "https://cdn.example/3005.png",
        }
    }
    eq_by_name = {"magic shoes": eq_by_id[3005] | {"equip_id": 2301, "name": "Magic Shoes"}}

    exact = map_build_item(3005, "Windtalker", "", eq_by_id, eq_by_name)
    assert exact["mapping_status"] == "exact_id" and exact["mapped_equip_id"] == 3005

    alias = map_build_item(9999, "Magic Boots", "", eq_by_id, eq_by_name)
    assert alias["mapping_status"] == "name_alias" and alias["mapped_equip_id"] == 2301

    excl = map_build_item(10001, "Lantern of Hope", "https://cdn/10001.png", eq_by_id, eq_by_name)
    assert excl["mapping_status"] == "hero_exclusive" and excl["mapped_equip_id"] == 10001

    unmapped = map_build_item(44444, "Mystery Orb", "https://cdn/m.png", eq_by_id, eq_by_name)
    assert unmapped["mapping_status"] == "unmapped" and unmapped["mapped_equip_id"] is None

    tal_id, tal_name = map_build_talent(
        1221,
        "Weapons Master",
        {"weapon master": {"talent_id": "t2_weapon-master", "name": "Weapon Master"}},
    )
    assert tal_id == "t2_weapon-master" and tal_name == "Weapon Master"

    # End-to-end build_reference_tables mapping + missing hero gap
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    (paths.raw_reference_dir / "official_equip.json").write_text(
        json.dumps(
            {
                "equip_list": [
                    {
                        "equipid": 3005,
                        "equipname": "Windtalker",
                        "equiptype": 1,
                        "equiptypename": "Attack",
                        "equiptips": "+40% Attack Speed",
                        "equipicon": "https://cdn.example/3005.png",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    (paths.raw_reference_dir / "official_emblem.json").write_text(
        json.dumps({"emblem": [{"emblemid": 20012, "emblemname": "Marksman", "emblemattr": {}}]}),
        encoding="utf-8",
    )
    (paths.raw_reference_dir / "official_battle_skill.json").write_text(
        json.dumps(
            {
                "battle_skill_list": [
                    {"battleskillid": 20030, "__data": {"skillid": 20030, "skillname": "Inspire"}}
                ]
            }
        ),
        encoding="utf-8",
    )
    (paths.raw_reference_dir / "mlbbcore_builds.json").write_text(
        json.dumps(
            {
                "contract": "gms-site-builds/1",
                "day": "2026-12-22",
                "updatedAt": "2026-12-22T02:11:06.783Z",
                "catalog": {
                    "items": {
                        "3005": {"name": "Windtalker"},
                        "10001": {"name": "Lantern of Hope"},
                    },
                    "spells": {"20030": {"name": "Inspire"}},
                    "emblems": {"20012": {"name": "Marksman"}},
                    "talents": {"1221": {"name": "Weapons Master"}},
                },
                "heroes": {
                    "change": {"mid": {"9": [[0.15, 0.54, 20030, 20012, [1221], [3005]]]}},
                    "xborg": {"exp": {"101": [[0.18, 0.52, 20030, 20012, [1221], [10001]]]}},
                },
            }
        ),
        encoding="utf-8",
    )
    tables, freshness = build_reference_tables(paths, heroes_df=heroes_df)
    assert len(tables["hero_builds"]) == 2
    assert set(tables["hero_builds"]["hero_id"].tolist()) == {61, 83}
    assert set(tables["hero_builds"]["rank_tier"].tolist()) == {"glory", "all"}
    assert set(tables["hero_builds"]["mapping_status"].tolist()) == {"exact", "has_exclusive"}
    assert freshness is not None
    assert freshness["gaps"]["builds_heroes_mapped"] == 2
    assert freshness["gaps"]["builds_missing_heroes"] == [{"hero_id": 134, "name": "Dori"}]
    assert freshness["gaps"]["builds_unmapped_items"] == [
        {
            "source_item_id": 10001,
            "source_name": "Lantern of Hope",
            "mapping_status": "hero_exclusive",
        }
    ]


def test_mlbbhub_slug_and_rsc_html_extraction() -> None:
    assert mlbbhub_hero_slug("Miya") == "miya"
    assert mlbbhub_hero_slug("Chang'e") == "change"
    assert mlbbhub_hero_slug("X.Borg") == "x-borg"

    payload = {
        "currentPatch": "2.2.38a",
        "builds": [
            {
                "id": "miya-crit",
                "slot": 1,
                "name": "Crit DPS",
                "roleContext": "Gold Lane",
                "items": [
                    {"name": "Swift Boots"},
                    {"name": "Windtalker"},
                    {"name": "Berserker's Fury"},
                    {"name": "Haas's Claws"},
                    {"name": "Malefic Gun"},
                    {"name": "Blade of Despair"},
                ],
                "coreItems": [{"name": "Windtalker"}, {"name": "Berserker's Fury"}],
                "spell": {"name": "Inspire"},
                "blessing": "",
                "emblem": {"name": "Marksman"},
                "talents": [
                    {"name": "Swift"},
                    {"name": "Weapon Master"},
                    {"name": "Weakness Finder"},
                ],
                "flexItems": [
                    {
                        "item": {"name": "Sea Halberd"},
                        "replace": {"name": "Windtalker"},
                        "trigger": "Against heavy regen or healers.",
                    }
                ],
            }
        ],
    }
    escaped = json.dumps(payload).replace('"', '\\"')
    html = f'<script>self.__next_f.push([1,"{escaped}"])</script>'
    extracted = extract_mlbbhub_builds_from_html(html)
    assert extracted is not None
    assert extracted["patch"] == "2.2.38a"
    assert len(extracted["builds"]) == 1
    build = extracted["builds"][0]
    assert len(build["items"]) == 6
    assert len(build["coreItems"]) == 2
    assert build["flexItems"][0]["replace"]["name"] == "Windtalker"
    assert "regen" in build["flexItems"][0]["trigger"]
    assert extract_mlbbhub_builds_from_html("<html><body>no builds</body></html>") is None


def test_build_popular_equipment_table_scores_and_sinks_special_items() -> None:
    import pandas as pd

    equipment_df = pd.DataFrame(
        [
            {
                "equip_id": 1010,
                "name": "Power Potion",
                "category_name": "Attack",
                "tier": "completed",
                "gold_cost": 1500,
                "salability": "No",
            },
            {
                "equip_id": 1111,
                "name": "Throw Forbidden",
                "category_name": "Magic",
                "tier": "completed",
                "gold_cost": 0,
                "salability": "No",
            },
            {
                "equip_id": 3005,
                "name": "Windtalker",
                "category_name": "Attack",
                "tier": "completed",
                "gold_cost": 1880,
                "salability": "Yes",
            },
            {
                "equip_id": 3207,
                "name": "Immortality",
                "category_name": "Defense",
                "tier": "completed",
                "gold_cost": 2120,
                "salability": "Yes",
            },
        ]
    )
    hero_full_builds_df = pd.DataFrame(
        [
            {
                "hero_id": 1,
                "item_ids": "3005|3207|3005",
                "flex_items_json": json.dumps(
                    [
                        {"item_id": 3207, "trigger": "Late game"},
                        {"kind": "blessing", "name": "Conceal", "trigger": "Roam"},
                    ]
                ),
            },
            {
                "hero_id": 2,
                "item_ids": "3207",
                "flex_items_json": json.dumps([{"item_id": 3207, "trigger": "Revive"}]),
            },
        ]
    )
    hero_builds_df = pd.DataFrame(
        [
            {
                "hero_id": 1,
                "lane": "gold",
                "rank_tier": "glory",
                "pick_rate": 0.4,
                "core_equip_ids": "3005",
            },
            {
                "hero_id": 3,
                "lane": "roam",
                "rank_tier": "all",
                "pick_rate": 0.2,
                "core_equip_ids": "3207",
            },
        ]
    )

    pop = build_popular_equipment_table(
        equipment_df=equipment_df,
        hero_full_builds_df=hero_full_builds_df,
        hero_builds_df=hero_builds_df,
    )
    # Order: Immortality (2 + 2*0.25 + 0.2 = 2.7), Windtalker (1 + 0.4 = 1.4),
    # then Power Potion (special, 1500g), Throw Forbidden (special, 0g)
    assert pop["name"].tolist() == [
        "Immortality",
        "Windtalker",
        "Power Potion",
        "Throw Forbidden",
    ]
    assert pop.iloc[0]["popular_score"] == 2.7
    assert pop.iloc[0]["popular_rank"] == 1
    assert pop.iloc[0]["hero_count"] == 3  # heroes 1, 2, 3 union
    assert pop.iloc[1]["popular_score"] == 1.4
    assert pop.iloc[1]["popular_rank"] == 2
    assert bool(pop.iloc[2]["is_special"]) is True
    assert bool(pop.iloc[3]["is_special"]) is True
    assert pd.isna(pop.iloc[2]["popular_rank"])
    assert pd.isna(pop.iloc[3]["popular_rank"])

