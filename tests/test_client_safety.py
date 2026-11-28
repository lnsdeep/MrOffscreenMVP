"""Unit tests for PoliteGmsClient circuit breaker, stale refresh, and atomic downloads."""

from __future__ import annotations

import httpx
import pytest

from mlbb_ds.config import PacingConfig
from mlbb_ds.scraper.client import (
    CircuitBreakerOpenError,
    EndpointStaleError,
    PoliteGmsClient,
)
from mlbb_ds.scraper.models import EndpointSpec


async def test_circuit_breaker_trips_on_repeated_429() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(429, json={"error": "rate_limited"})

    pacing = PacingConfig(
        min_delay_sec=0.0,
        max_delay_sec=0.0,
        rate_limit_cooldown_sec=0.0,
        circuit_breaker_threshold=2,
        max_retries=5,
    )
    spec = EndpointSpec(url="https://api.gms.moontontech.com/api/gms/source/1/1")

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(CircuitBreakerOpenError):
            await client.post_gms("hero_rank", spec, {"pageIndex": 1})

    assert calls == 2


async def test_stale_endpoint_triggers_single_refresh_and_succeeds() -> None:
    urls_hit: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        urls_hit.append(str(request.url))
        if str(request.url).endswith("/old"):
            return httpx.Response(404, text="not found")
        return httpx.Response(200, json={"code": 0, "data": {"records": [], "total": 0}})

    async def refresh(name: str) -> EndpointSpec:
        return EndpointSpec(url="https://api.gms.moontontech.com/api/gms/source/1/new")

    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0, max_retries=1)
    old_spec = EndpointSpec(url="https://api.gms.moontontech.com/api/gms/source/1/old")

    async with PoliteGmsClient(
        pacing,
        on_stale_endpoint=refresh,
        transport=httpx.MockTransport(handler),
    ) as client:
        res = await client.post_gms("hero_rank", old_spec, {"pageIndex": 1})

    assert res["code"] == 0
    assert urls_hit == [
        "https://api.gms.moontontech.com/api/gms/source/1/old",
        "https://api.gms.moontontech.com/api/gms/source/1/new",
    ]


async def test_incremental_download_skips_existing_file(tmp_path) -> None:
    requests_made = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal requests_made
        requests_made += 1
        return httpx.Response(200, content=b"PNGDATA")

    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0)
    dest = tmp_path / "assets" / "heroes" / "1" / "head.png"

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        first = await client.download_file("https://akmweb.youngjoygame.com/1.png", dest)
        second = await client.download_file("https://akmweb.youngjoygame.com/1.png", dest)

    assert first is True
    assert second is False
    assert requests_made == 1
    assert dest.read_bytes() == b"PNGDATA"


async def test_nonzero_gms_code_raises_endpoint_stale_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"code": 40001, "message": "invalid params"})

    pacing = PacingConfig(min_delay_sec=0.0, max_delay_sec=0.0)
    spec = EndpointSpec(url="https://api.gms.moontontech.com/api/gms/source/1/bad")

    async with PoliteGmsClient(pacing, transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(EndpointStaleError, match="40001"):
            await client.post_gms("hero_rank", spec, {"pageIndex": 1})
