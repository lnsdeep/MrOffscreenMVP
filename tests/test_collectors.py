"""Unit tests for separated Phase 1 collectors and checkpoint resume behavior."""

from __future__ import annotations

import json

import httpx

from mlbb_ds.config import PacingConfig, ProjectPaths
from mlbb_ds.scraper.client import PoliteGmsClient
from mlbb_ds.scraper.collectors import (
    MatchupCollector,
    RankTableCollector,
    StaticCollector,
    _build_gms_payload,
)
from mlbb_ds.scraper.models import EndpointRegistry, EndpointSpec


def _make_registry() -> EndpointRegistry:
    return EndpointRegistry(
        discovered_at="2026-11-28T00:00:00+00:00",
        source="test",
        endpoints={
            "hero_list": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/1/list",
                payload_template={"pageSize": 2, "pageIndex": 1},
            ),
            "hero_detail": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/1/detail",
                payload_template={"pageSize": 10, "pageIndex": 1},
            ),
            "hero_rank": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/1/rank",
                payload_template={"pageSize": 1, "pageIndex": 1},
            ),
            "hero_counter": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/1/counter",
                payload_template={"pageSize": 10, "pageIndex": 1},
            ),
        },
    )


async def test_rank_table_pagination_and_checkpoint_resume(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0, batch_pause_sec=0.0)

    calls: list[tuple[int, int]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        page = body["pageIndex"]
        days = next(f["value"] for f in body["filters"] if f["field"] == "days")
        calls.append((days, page))
        if page == 1:
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "data": {
                        "total": 2,
                        "records": [
                            {"data": {"main_heroid": 17, "main_hero_win_rate": 0.54}}
                        ],
                    },
                },
            )
        return httpx.Response(
            200,
            json={
                "code": 0,
                "data": {
                    "total": 2,
                    "records": [
                        {"data": {"main_heroid": 18, "main_hero_win_rate": 0.49}}
                    ],
                },
            },
        )

    collector = RankTableCollector(paths, pacing)
    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary1, hero_ids = await collector.sync(
            client, registry, ranks=("glory",), days_list=(1, 3), snapshot_date="2026-11-28"
        )
        assert summary1.completed == 2
        assert hero_ids == {17, 18}

        # Re-running the same date skips already checkpointed slices (0 new HTTP calls).
        summary2, hero_ids2 = await collector.sync(
            client, registry, ranks=("glory",), days_list=(1, 3), snapshot_date="2026-11-28"
        )
        assert summary2.skipped == 2
        assert summary2.completed == 0
        assert hero_ids2 == {17, 18}

    assert len(calls) == 4


async def test_static_collector_only_fetches_new_heroes(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0)

    # Pre-seed hero 17 detail so only hero 18 should be queried.
    details_dir = paths.raw_static_dir / "details"
    details_dir.mkdir(parents=True, exist_ok=True)
    (details_dir / "17.json").write_text(
        json.dumps({"hero_id": 17, "records": []}),
        encoding="utf-8",
    )

    detail_requests: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/list"):
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "data": {
                        "total": 2,
                        "records": [
                            {"data": {"hero_id": 17, "hero": {"data": {"name": "Fanny"}}}},
                            {"data": {"hero_id": 18, "hero": {"data": {"name": "Cyclops"}}}},
                        ],
                    },
                },
            )
        body = json.loads(request.content)
        hid = next(f["value"] for f in body["filters"] if f["field"] == "hero_id")
        detail_requests.append(hid)
        return httpx.Response(200, json={"code": 0, "data": {"records": [{"hero_id": hid}]}})

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary = await StaticCollector(paths, pacing).sync(
            client, registry, force=False, download_images=False
        )

    assert detail_requests == [18]
    assert summary.completed == 1
    assert summary.new_hero_ids == (18,)


async def test_matchup_collector_preserves_checkpoint_on_circuit_breaker(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(
        min_delay_sec=0.0,
        max_delay_sec=0.0,
        rate_limit_cooldown_sec=0.0,
        circuit_breaker_threshold=1,
        max_retries=1,
    )

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        hid = next(f["value"] for f in body["filters"] if f["field"] == "main_heroid")
        if hid == 17:
            return httpx.Response(200, json={"code": 0, "data": {"records": []}})
        return httpx.Response(429, json={"error": "blocked"})

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary = await MatchupCollector(paths, pacing).sync(
            client,
            registry,
            hero_ids=[17, 18],
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
        )

    assert summary.completed == 1
    assert summary.aborted_by_circuit_breaker is True
    checkpoint = json.loads(
        (paths.raw_matchups_dir / "2026-11-28" / "checkpoint.json").read_text(encoding="utf-8")
    )
    assert checkpoint["completed_keys"] == ["hero_counter:glory:7d:17"]


async def test_known_hero_ids_uses_daily_ranks_when_details_empty(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    day_dir = paths.raw_daily_dir / "2026-11-28"
    day_dir.mkdir(parents=True, exist_ok=True)
    (day_dir / "rank_glory_7d.json").write_text(
        json.dumps({"records": [{"main_heroid": 17}, {"main_heroid": 18}]}),
        encoding="utf-8",
    )

    static = StaticCollector(paths)
    assert static.existing_detail_ids() == set()
    assert static.known_hero_ids() == {17, 18}


async def test_matchup_collector_falls_back_to_hero_detail(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = EndpointRegistry(
        discovered_at="2026-11-28T00:00:00+00:00",
        source="test",
        endpoints={
            "hero_detail": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/1/detail",
                payload_template={"pageSize": 10, "pageIndex": 1},
            ),
        },
    )
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0)
    seen_fields: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen_fields.extend(f["field"] for f in body["filters"])
        return httpx.Response(200, json={"code": 0, "data": {"records": []}})

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary = await MatchupCollector(paths, pacing).sync(
            client,
            registry,
            hero_ids=[17],
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
        )

    assert summary.completed == 1
    assert "hero_id" in seen_fields


def test_build_gms_payload_upserts_filters_without_duplication() -> None:
    template = {
        "pageSize": 20,
        "pageIndex": 1,
        "filters": [
            {"field": "bigrank", "operator": "eq", "value": 7},
            {"field": "days", "operator": "eq", "value": 1},
        ],
    }
    payload = _build_gms_payload(
        template,
        page_index=2,
        extra_filters=[
            {"field": "bigrank", "operator": "eq", "value": 9},
            {"field": "days", "operator": "eq", "value": 30},
            {"field": "match_type", "operator": "eq", "value": 0},
        ],
    )
    assert payload["pageSize"] == 20
    assert payload["pageIndex"] == 2
    by_field = {f["field"]: f["value"] for f in payload["filters"]}
    assert len(payload["filters"]) == 3
    assert by_field == {"bigrank": 9, "days": 30, "match_type": 0}


async def test_rank_collector_auto_probes_filter_mode_on_empty_template(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0, batch_pause_sec=0.0)

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        by_field = {f["field"]: f["value"] for f in body.get("filters", [])}
        # Simulate upstream requiring match_type=1 (rejecting default template with 0 records).
        if by_field.get("match_type") == 1:
            return httpx.Response(
                200,
                json={"code": 0, "data": {"total": 1, "records": [{"main_heroid": 17}]}},
            )
        return httpx.Response(200, json={"code": 0, "data": {"total": 0, "records": []}})

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary, hero_ids = await RankTableCollector(paths, pacing).sync(
            client, registry, ranks=("glory",), days_list=(7,), snapshot_date="2026-11-28"
        )

    assert summary.completed == 1
    assert hero_ids == {17}
