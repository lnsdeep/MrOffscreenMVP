"""Unit tests for official GMS endpoint discovery, caching, and overrides."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

import httpx

from mlbb_ds.config import ProjectPaths
from mlbb_ds.scraper.discovery import EndpointDiscovery
from mlbb_ds.scraper.models import EndpointRegistry, EndpointSpec


def test_js_context_classification_and_header_extraction(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    discovery = EndpointDiscovery(paths)

    js_snippet = """
    const cfg = {"x-appid": "2669606", "x-actid": "1001"};
    fetch("https://api.gms.moontontech.com/api/gms/source/2669606/2756564", {
      body: JSON.stringify({fields: ["main_hero_win_rate", "main_hero_ban_rate", "bigrank"]})
    });
    fetch("/api/gms/source/2669606/2756567", {
      body: JSON.stringify({fields: ["road_sort", "sort_label", "heroid"]})
    });
    """
    matches = discovery._extract_gms_contexts(js_snippet)
    headers: dict[str, str] = {}
    discovery._extract_header_hints(js_snippet, headers)
    endpoints = discovery._classify_discovered_paths(matches, headers)

    assert headers["X-AppId"] == "2669606"
    assert headers["X-ActId"] == "1001"
    assert "hero_rank" in endpoints
    assert endpoints["hero_rank"].url.endswith("/2669606/2756564")
    assert "hero_list" in endpoints
    assert endpoints["hero_list"].url.endswith("/2669606/2756567")


def test_cache_ttl_and_override_merge(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    discovery = EndpointDiscovery(paths, cache_ttl_hours=24)

    fresh_registry = EndpointRegistry(
        discovered_at=datetime.now(UTC).isoformat(),
        source="official_js_bundle",
        endpoints={
            "hero_rank": EndpointSpec(url="https://api.gms.moontontech.com/api/gms/source/1/10")
        },
    )
    discovery.save_cache(fresh_registry)

    paths.endpoints_override_file.parent.mkdir(parents=True, exist_ok=True)
    paths.endpoints_override_file.write_text(
        json.dumps(
            {
                "endpoints": {
                    "hero_rank": {
                        "url": "https://api.gms.moontontech.com/api/gms/source/1/99",
                        "method": "POST",
                    }
                }
            }
        ),
        encoding="utf-8",
    )

    loaded = discovery.load_cached()
    assert loaded is not None
    assert loaded.endpoints["hero_rank"].url.endswith("/1/99")

    # Expired cache returns None so discovery refreshes automatically.
    expired_registry = EndpointRegistry(
        discovered_at=(datetime.now(UTC) - timedelta(hours=48)).isoformat(),
        source="official_js_bundle",
        endpoints=fresh_registry.endpoints,
    )
    discovery.save_cache(expired_registry)
    assert discovery.load_cached() is None


def test_highest_keyword_score_wins_canonical_endpoint_name(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    discovery = EndpointDiscovery(paths)

    matches = [
        ("/api/gms/source/1/weak", "win_rate"),
        (
            "/api/gms/source/1/strong",
            "main_hero_win_rate main_hero_ban_rate main_hero_appearance_rate bigrank",
        ),
    ]
    endpoints = discovery._classify_discovered_paths(matches, {})
    assert endpoints["hero_rank"].url.endswith("/1/strong")
    assert "gms_weak" in endpoints


async def test_verify_endpoint_checks_non_empty_records(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    discovery = EndpointDiscovery(paths)
    spec = EndpointSpec(url="https://api.gms.moontontech.com/api/gms/source/1/rank")

    ok_transport = httpx.MockTransport(
        lambda req: httpx.Response(
            200,
            json={
                "code": 0,
                "data": {"records": [{"main_heroid": 1, "main_hero_win_rate": 0.52}]},
            },
        )
    )
    ok, _ = await discovery.verify_endpoint("hero_rank", spec, transport=ok_transport)
    assert ok is True

    wrong_schema_transport = httpx.MockTransport(
        lambda req: httpx.Response(200, json={"code": 0, "data": {"records": [{"foo": "bar"}]}})
    )
    ok_schema, msg_schema = await discovery.verify_endpoint(
        "hero_rank", spec, transport=wrong_schema_transport
    )
    assert ok_schema is False
    assert "without rank fields" in msg_schema

    empty_transport = httpx.MockTransport(
        lambda req: httpx.Response(200, json={"code": 0, "data": {"records": []}})
    )
    ok_empty, msg = await discovery.verify_endpoint("hero_rank", spec, transport=empty_transport)
    assert ok_empty is False
    assert "0 records" in msg


async def test_discover_from_cms_extracts_dynamic_ranks_windows_and_season(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    discovery = EndpointDiscovery(paths)

    cfg_payload = {
        "pages": [
            {
                "caption": "排行榜(1天)",
                "dataSource": {
                    "source": {
                        "id": 2756567,
                        "data": {
                            "data": {
                                "url": {
                                    "en": "https://share.bi.moonton.net/web/hero_predict/latest/hero_predict_1.json"
                                }
                            }
                        },
                    }
                },
            },
            {
                "caption": "排行榜(7天)",
                "dataSource": {
                    "source": {
                        "id": 2756569,
                        "data": {
                            "data": {
                                "url": {
                                    "en": "https://share.bi.moonton.net/web/hero_predict/latest/hero_predict_7.json"
                                }
                            }
                        },
                    }
                },
            },
            {"caption": "ALL1", "dataSource": {"source": {"id": 2756564}}},
            {"caption": "连招内容", "dataSource": {"source": {"id": 2674711}}},
            {
                "caption": "数据列表",
                "dataSource": {
                    "source": {
                        "id": 2756563,
                        "data": {
                            "data": {
                                "url": {
                                    "en": (
                                        "https://akmweb.youngjoygame.com/web/svnres/mlbb/"
                                        "homepage_2_9_99/latest/en_hero_list.json"
                                    )
                                }
                            }
                        },
                    }
                },
            },
            {"caption": "其他教学内容列表", "dataSource": {"source": {"id": 2672947}}},
        ]
    }
    lang_payload = [
        {"id": 2729807, "content": {"season_start_time": {"text": "1789542000000"}}},
        {
            "id": 2684890,
            "content": {
                "段位下拉菜单": [
                    {"id": {"text": "101"}, "名称": {"text": "ALL"}},
                    {"id": {"text": "9"}, "名称": {"text": "Mythical Glory+"}},
                ]
            },
        },
        {
            "id": 2684828,
            "content": {
                "日期下拉菜单": [
                    {"id": {"text": "1"}, "名称": {"text": "Past 1 day"}},
                    {"id": {"text": "7"}, "名称": {"text": "Past 7 days"}},
                ]
            },
        },
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        if "basev4" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "data": {
                        "client": {
                            "cdnPrefix": "https://cdn.example.com/cfg",
                            "cdnPrefixLang": "https://cdn.example.com/lang",
                        }
                    },
                },
            )
        if str(request.url).endswith("/cfg.json"):
            return httpx.Response(200, json=cfg_payload)
        if str(request.url).endswith("/lang_en.json"):
            return httpx.Response(200, json=lang_payload)
        return httpx.Response(404)

    reg = await discovery.discover_from_cms(transport=httpx.MockTransport(handler))
    assert reg.source == "moonton_cms"
    assert reg.metadata is not None
    assert reg.metadata.season_start_time_ms == 1789542000000
    assert reg.metadata.ranks == {"all": 101, "glory": 9}
    assert reg.metadata.timeframes == {1: "Past 1 day", 7: "Past 7 days"}
    assert "hero_rank_1d" in reg.endpoints
    assert "hero_rank_7d" in reg.endpoints
    assert "hero_counter" in reg.endpoints
    assert "hero_synergy" in reg.endpoints
    assert "hero_combos" in reg.endpoints
    assert "official_articles" in reg.endpoints
    assert reg.metadata.cdn_base_url is not None
    assert "homepage_2_9_99/latest" in reg.metadata.cdn_base_url
    assert reg.metadata.reference_urls["equip"].endswith("/en_equip.json")
    assert reg.metadata.reference_urls["emblem"].endswith("/en_emblem.json")
    assert reg.metadata.reference_urls["battle_skill"].endswith("/en_battle_skill.json")
