"""Unit tests for separated Phase 1 collectors and checkpoint resume behavior."""

from __future__ import annotations

import asyncio
import json

import httpx

from mlbb_ds.config import PacingConfig, ProjectPaths
from mlbb_ds.scraper.client import PoliteGmsClient
from mlbb_ds.scraper.collectors import (
    ImageSyncCollector,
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


async def test_rank_collector_uses_per_day_endpoints_and_handles_null_records(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = EndpointRegistry(
        discovered_at="2026-11-28T00:00:00+00:00",
        source="test",
        endpoints={
            "hero_rank_1d": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/2669606/2756567",
                payload_template={
                    "pageSize": 150,
                    "pageIndex": 1,
                    "filters": [
                        {"field": "bigrank", "operator": "eq", "value": "101"},
                        {"field": "match_type", "operator": "eq", "value": 0},
                    ],
                },
            ),
            "hero_rank_7d": EndpointSpec(
                url="https://api.gms.moontontech.com/api/gms/source/2669606/2756569",
                payload_template={
                    "pageSize": 150,
                    "pageIndex": 1,
                    "filters": [
                        {"field": "bigrank", "operator": "eq", "value": "101"},
                        {"field": "match_type", "operator": "eq", "value": 0},
                    ],
                },
            ),
        },
    )
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0, batch_pause_sec=0.0)
    seen_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        body = json.loads(request.content)
        fields = {f["field"]: f["value"] for f in body["filters"]}
        # Confirm bogus 'days' filter is not sent when using per-day endpoints.
        if "days" in fields:
            return httpx.Response(200, json={"code": 0, "data": {"records": None, "total": 0}})
        return httpx.Response(
            200,
            json={
                "code": 0,
                "data": {"total": 1, "records": [{"main_heroid": 17, "main_hero_win_rate": 0.55}]},
            },
        )

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary, hero_ids = await RankTableCollector(paths, pacing).sync(
            client, registry, ranks=("glory",), days_list=(1, 7), snapshot_date="2026-11-28"
        )

    assert summary.completed == 2
    assert hero_ids == {17}
    assert any(url.endswith("/2756567") for url in seen_urls)
    assert any(url.endswith("/2756569") for url in seen_urls)


async def test_image_sync_collector_only_downloads_missing_or_changed_urls(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0)

    (paths.raw_static_dir / "heroes_catalog.json").write_text(
        json.dumps(
            {
                "records": [
                    {"hero_id": 1, "hero": {"data": {"head": "https://cdn.example.com/v1.png"}}}
                ]
            }
        ),
        encoding="utf-8",
    )

    download_calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        download_calls.append(str(request.url))
        return httpx.Response(200, content=b"pngbytes")

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        s1 = await ImageSyncCollector(paths, pacing).sync(client, registry, refresh_catalog=False)
        assert s1.images_downloaded == 1
        assert len(download_calls) == 1

        # Second run with same URL makes 0 image downloads.
        s2 = await ImageSyncCollector(paths, pacing).sync(client, registry, refresh_catalog=False)
        assert s2.images_downloaded == 0
        assert s2.skipped == 1
        assert len(download_calls) == 1

        # Simulate hero revamp changing the CDN URL -> re-downloads only changed asset.
        (paths.raw_static_dir / "heroes_catalog.json").write_text(
            json.dumps(
                {
                    "records": [
                        {"hero_id": 1, "hero": {"data": {"head": "https://cdn.example.com/v2.png"}}}
                    ]
                }
            ),
            encoding="utf-8",
        )
        s3 = await ImageSyncCollector(paths, pacing).sync(client, registry, refresh_catalog=False)
        assert s3.images_downloaded == 1
        assert download_calls[-1].endswith("/v2.png")


async def test_rank_table_force_bypasses_checkpoint(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0, batch_pause_sec=0.0)

    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        return httpx.Response(
            200,
            json={
                "code": 0,
                "data": {
                    "total": 1,
                    "records": [
                        {
                            "data": {
                                "main_heroid": 17,
                                "main_hero_win_rate": 0.54 if call_count == 1 else 0.58,
                            }
                        }
                    ],
                },
            },
        )

    collector = RankTableCollector(paths, pacing)
    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        s1, _ = await collector.sync(
            client, registry, ranks=("glory",), days_list=(7,), snapshot_date="2026-11-28"
        )
        assert s1.completed == 1
        assert call_count == 1

        s2, _ = await collector.sync(
            client,
            registry,
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
            force=False,
        )
        assert s2.skipped == 1
        assert s2.completed == 0
        assert call_count == 1

        s3, _ = await collector.sync(
            client,
            registry,
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
            force=True,
        )
        assert s3.completed == 1
        assert s3.skipped == 0
        assert call_count == 2

    saved = json.loads(
        (paths.raw_daily_dir / "2026-11-28" / "rank_glory_7d.json").read_text(encoding="utf-8")
    )
    assert saved["records"][0]["main_hero_win_rate"] == 0.58


async def test_matchup_collector_force_bypasses_checkpoint(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0)

    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        return httpx.Response(
            200,
            json={
                "code": 0,
                "data": {"records": [{"sub_heroid": 18, "call_seq": call_count}]},
            },
        )

    collector = MatchupCollector(paths, pacing)
    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        s1 = await collector.sync(
            client,
            registry,
            hero_ids=[17],
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
        )
        assert s1.completed == 1
        assert call_count == 1

        s2 = await collector.sync(
            client,
            registry,
            hero_ids=[17],
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
            force=False,
        )
        assert s2.skipped == 1
        assert s2.completed == 0
        assert call_count == 1

        s3 = await collector.sync(
            client,
            registry,
            hero_ids=[17],
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
            force=True,
        )
        assert s3.completed == 1
        assert s3.skipped == 0
        assert call_count == 2

    saved = json.loads(
        (paths.raw_matchups_dir / "2026-11-28" / "hero_counter_glory_7d_17.json").read_text(
            encoding="utf-8"
        )
    )
    assert saved["records"][0]["call_seq"] == 2


async def test_static_collector_combo_error_telemetry(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    registry.endpoints["hero_combos"] = EndpointSpec(
        url="https://api.gms.moontontech.com/api/gms/source/1/combos",
        payload_template={"pageSize": 10, "pageIndex": 1},
    )
    pacing = PacingConfig(
        min_delay_sec=0.0,
        max_delay_sec=0.0,
        backoff_base_sec=0.0,
        max_retries=0,
    )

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
        if request.url.path.endswith("/detail"):
            return httpx.Response(200, json={"code": 0, "data": {"records": [{"hero_id": hid}]}})
        if hid == 17:
            return httpx.Response(500, json={"error": "combo upstream error"})
        return httpx.Response(
            200,
            json={
                "code": 0,
                "data": {
                    "records": [
                        {
                            "id": "c1",
                            "title": "Burst Combo",
                            "desc": "2-1-3",
                            "skill_id": [181, 182],
                        }
                    ]
                },
            },
        )

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary = await StaticCollector(paths, pacing).sync(
            client, registry, force=True, download_images=False, sync_combos=True
        )

    assert summary.completed == 2
    assert summary.failed == 1
    assert summary.last_error
    assert "500" in summary.last_error
    assert summary.aborted_by_circuit_breaker is False
    assert not (paths.raw_static_dir / "combos" / "17.json").exists()
    assert (paths.raw_static_dir / "combos" / "18.json").exists()


async def test_matchup_collector_bounded_concurrency(tmp_path) -> None:
    paths = ProjectPaths(root=tmp_path)
    paths.ensure_base_dirs()
    registry = _make_registry()
    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0, max_concurrency=2)

    active = 0
    max_active = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal active, max_active
        active += 1
        max_active = max(max_active, active)
        try:
            await asyncio.sleep(0.02)
            body = json.loads(request.content)
            hid = next(f["value"] for f in body["filters"] if f["field"] == "main_heroid")
            return httpx.Response(
                200,
                json={"code": 0, "data": {"records": [{"sub_heroid": hid + 100}]}},
            )
        finally:
            active -= 1

    collector = MatchupCollector(paths, pacing)
    hero_ids = [1, 2, 3, 4, 5, 6]
    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        summary = await collector.sync(
            client,
            registry,
            hero_ids=hero_ids,
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
        )
        assert summary.completed == 6
        assert summary.failed == 0
        assert summary.aborted_by_circuit_breaker is False
        assert 1 <= max_active <= pacing.max_concurrency

        summary2 = await collector.sync(
            client,
            registry,
            hero_ids=hero_ids,
            ranks=("glory",),
            days_list=(7,),
            snapshot_date="2026-11-28",
            force=False,
        )
        assert summary2.skipped == 6
        assert summary2.completed == 0

    matchup_dir = paths.raw_matchups_dir / "2026-11-28"
    for hid in hero_ids:
        assert (matchup_dir / f"hero_counter_glory_7d_{hid}.json").exists()
    checkpoint = json.loads((matchup_dir / "checkpoint.json").read_text(encoding="utf-8"))
    assert len(checkpoint["completed_keys"]) == 6
    assert set(checkpoint["completed_keys"]) == {
        f"hero_counter:glory:7d:{hid}" for hid in hero_ids
    }
