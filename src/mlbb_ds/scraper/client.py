"""Polite async HTTP client with jitter, exponential backoff, and circuit breaker."""

from __future__ import annotations

import asyncio
import random
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any

import httpx

from mlbb_ds.config import DEFAULT_BROWSER_HEADERS, PacingConfig
from mlbb_ds.scraper.models import EndpointSpec, GmsResponse


class CircuitBreakerOpenError(RuntimeError):
    """Raised when consecutive 403/429 responses indicate rate limiting or blocking."""


class EndpointStaleError(RuntimeError):
    """Raised when an upstream GMS endpoint rejects the route or schema."""


class PoliteGmsClient:
    """Async HTTP client engineered to avoid triggering upstream alarms."""

    def __init__(
        self,
        pacing: PacingConfig | None = None,
        *,
        on_stale_endpoint: Callable[[str], Awaitable[EndpointSpec | None]] | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.pacing = pacing or PacingConfig()
        self.on_stale_endpoint = on_stale_endpoint
        self._transport = transport
        self._semaphore = asyncio.Semaphore(self.pacing.max_concurrency)
        self._client: httpx.AsyncClient | None = None
        self._consecutive_blocks = 0
        self._request_count = 0

    @property
    def request_count(self) -> int:
        return self._request_count

    async def __aenter__(self) -> PoliteGmsClient:
        self._client = httpx.AsyncClient(
            headers=DEFAULT_BROWSER_HEADERS,
            timeout=self.pacing.timeout_sec,
            http2=self._transport is None,
            follow_redirects=True,
            transport=self._transport,
        )
        return self

    async def __aexit__(self, *_: Any) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def _polite_pause(self) -> None:
        if self.pacing.max_delay_sec <= 0:
            return
        delay = random.uniform(self.pacing.min_delay_sec, self.pacing.max_delay_sec)
        await asyncio.sleep(delay)

    def _check_circuit_breaker(self) -> None:
        if self._consecutive_blocks >= self.pacing.circuit_breaker_threshold:
            raise CircuitBreakerOpenError(
                f"Circuit breaker tripped after {self._consecutive_blocks} consecutive "
                "403/429 responses. Partial progress has been checkpointed."
            )

    async def post_gms(
        self,
        endpoint_name: str,
        spec: EndpointSpec,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Execute a throttled GMS POST request with self-healing rediscovery and backoff."""
        if self._client is None:
            raise RuntimeError("PoliteGmsClient must be used inside an `async with` block.")

        active_spec = spec
        refreshed_once = False

        for attempt in range(self.pacing.max_retries + 1):
            self._check_circuit_breaker()

            async with self._semaphore:
                if self._request_count > 0:
                    await self._polite_pause()
                self._request_count += 1
                try:
                    response = await self._client.request(
                        active_spec.method,
                        active_spec.url,
                        headers=active_spec.headers,
                        json=payload,
                    )
                except httpx.HTTPError as exc:
                    if attempt >= self.pacing.max_retries:
                        raise RuntimeError(
                            f"Network error calling {active_spec.url}: {exc}"
                        ) from exc
                    await self._sleep_backoff(attempt)
                    continue

            if response.status_code in (403, 429):
                self._consecutive_blocks += 1
                self._check_circuit_breaker()
                retry_after = self._parse_retry_after(response.headers.get("Retry-After"))
                wait_sec = (
                    retry_after
                    if retry_after is not None
                    else self.pacing.rate_limit_cooldown_sec
                )
                if attempt < self.pacing.max_retries:
                    await asyncio.sleep(wait_sec)
                    continue
                raise CircuitBreakerOpenError(
                    f"Blocked with HTTP {response.status_code} on {active_spec.url}"
                )

            if (
                response.status_code in (400, 404, 410)
                and not refreshed_once
                and self.on_stale_endpoint
            ):
                refreshed = await self.on_stale_endpoint(endpoint_name)
                if refreshed is not None:
                    active_spec = refreshed
                    refreshed_once = True
                    continue
                raise EndpointStaleError(
                    f"Endpoint '{endpoint_name}' returned HTTP {response.status_code} "
                    "and could not refresh."
                )

            if response.status_code >= 500:
                if attempt < self.pacing.max_retries:
                    await self._sleep_backoff(attempt)
                    continue
                response.raise_for_status()

            response.raise_for_status()
            self._consecutive_blocks = 0
            raw_json = response.json()
            parsed = GmsResponse.model_validate(raw_json)
            if parsed.code not in (None, 0):
                if not refreshed_once and self.on_stale_endpoint:
                    refreshed = await self.on_stale_endpoint(endpoint_name)
                    if refreshed is not None:
                        active_spec = refreshed
                        refreshed_once = True
                        continue
                raise EndpointStaleError(
                    f"GMS error {parsed.code} on '{endpoint_name}': {parsed.message}"
                )
            return raw_json

        raise RuntimeError(f"Exhausted retries calling {active_spec.url}")

    async def download_file(self, url: str, dest: Path, *, overwrite: bool = False) -> bool:
        """Download a binary asset atomically if missing or ``overwrite=True``."""
        if not overwrite and dest.exists() and dest.stat().st_size > 0:
            return False
        if self._client is None:
            raise RuntimeError("PoliteGmsClient must be used inside an `async with` block.")

        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = dest.with_suffix(f"{dest.suffix}.tmp")

        for attempt in range(self.pacing.max_retries + 1):
            self._check_circuit_breaker()
            async with self._semaphore:
                if self._request_count > 0:
                    await self._polite_pause()
                self._request_count += 1
                try:
                    resp = await self._client.get(url, headers={"Accept": "image/*,*/*;q=0.8"})
                except httpx.HTTPError:
                    if attempt >= self.pacing.max_retries:
                        raise
                    await self._sleep_backoff(attempt)
                    continue

            if resp.status_code in (403, 429):
                self._consecutive_blocks += 1
                self._check_circuit_breaker()
                await asyncio.sleep(self.pacing.rate_limit_cooldown_sec)
                continue

            if resp.status_code >= 500 and attempt < self.pacing.max_retries:
                await self._sleep_backoff(attempt)
                continue

            resp.raise_for_status()
            self._consecutive_blocks = 0
            tmp_path.write_bytes(resp.content)
            tmp_path.replace(dest)
            return True

        return False

    async def _sleep_backoff(self, attempt: int) -> None:
        jitter = random.uniform(0.1, 0.75)
        await asyncio.sleep(self.pacing.backoff_base_sec * (2**attempt) + jitter)

    @staticmethod
    def _parse_retry_after(header_value: str | None) -> float | None:
        if not header_value:
            return None
        try:
            return max(1.0, float(header_value))
        except ValueError:
            return None
