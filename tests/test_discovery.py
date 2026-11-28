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
