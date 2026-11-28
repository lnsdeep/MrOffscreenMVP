"""Self-healing endpoint discovery from Moonton's official MLBB web pages."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urljoin

import httpx

from mlbb_ds.config import (
    DEFAULT_BROWSER_HEADERS,
    OFFICIAL_GMS_HOST,
    OFFICIAL_HERO_DETAIL_URL,
    OFFICIAL_HERO_URL,
    OFFICIAL_RANK_URL,
    OFFICIAL_SITE_ORIGIN,
    ProjectPaths,
)
from mlbb_ds.scraper.models import EndpointRegistry, EndpointSpec, extract_records

_SCRIPT_SRC_RE = re.compile(r'<script[^>]+src=["\']([^"\']+)["\']', re.IGNORECASE)
_PRELOAD_JS_RE = re.compile(
    r'<link[^>]+href=["\']([^"\']+\.js(?:\?[^"\']*)?)["\']',
    re.IGNORECASE,
)
_GMS_PATH_RE = re.compile(
    r'(?:https?://api\.gms\.moontontech\.com)?(/api/gms/source/(\d+)/(\d+))',
    re.IGNORECASE,
)
_APPID_RE = re.compile(r'["\']x-appid["\']\s*:\s*["\']([^"\']+)["\']', re.IGNORECASE)
_ACTID_RE = re.compile(r'["\']x-actid["\']\s*:\s*["\']([^"\']+)["\']', re.IGNORECASE)

# Keyword weights used uniformly to classify discovered GMS routes by JS context.
_ENDPOINT_KEYWORDS: dict[str, tuple[str, ...]] = {
    "hero_rank": (
        "main_hero_win_rate",
        "main_hero_ban_rate",
        "main_hero_appearance_rate",
        "bigrank",
        "hero-rank",
        "herorank",
        "win_rate",
    ),
    "hero_list": (
        "road_sort",
        "hero_list",
        "herolist",
        "sort_label",
        "heroid",
        "hero_list_page",
    ),
    "hero_detail": (
        "heroskilllist",
        "skill",
        "story",
        "relation",
        "hero_detail",
        "herodetail",
    ),
    "hero_counter": (
        "sub_hero",
        "increase_win_rate",
        "counter",
        "restraint",
    ),
    "hero_synergy": (
        "synergy",
        "compatible",
        "teammate",
        "partner",
    ),
}

_DEFAULT_PAYLOADS: dict[str, dict[str, Any]] = {
    "hero_rank": {
        "pageSize": 150,
        "pageIndex": 1,
        "filters": [],
        "sorts": [],
        "fields": ["data"],
        "object": [],
    },
    "hero_list": {
        "pageSize": 200,
        "pageIndex": 1,
        "filters": [],
        "sorts": [],
        "fields": ["data"],
        "object": [],
    },
    "hero_detail": {
        "pageSize": 20,
        "pageIndex": 1,
        "filters": [],
        "sorts": [],
        "object": [],
    },
    "hero_counter": {
        "pageSize": 50,
        "pageIndex": 1,
        "filters": [],
        "sorts": [],
        "object": [],
    },
    "hero_synergy": {
        "pageSize": 50,
        "pageIndex": 1,
        "filters": [],
        "sorts": [],
        "object": [],
    },
}


class EndpointDiscovery:
    """Discovers, caches, and self-heals official Moonton GMS API endpoints."""

    def __init__(self, paths: ProjectPaths, cache_ttl_hours: int = 24) -> None:
        self.paths = paths
        self.cache_ttl = timedelta(hours=cache_ttl_hours)

    def load_cached(self) -> EndpointRegistry | None:
        """Load cached endpoint registry if present and still within TTL."""
        cache_file = self.paths.endpoints_cache_file
        if not cache_file.exists():
            return None
        try:
            raw = json.loads(cache_file.read_text(encoding="utf-8"))
            registry = EndpointRegistry.model_validate(raw)
            discovered_at = datetime.fromisoformat(registry.discovered_at)
            if discovered_at.tzinfo is None:
                discovered_at = discovered_at.replace(tzinfo=UTC)
            if datetime.now(UTC) - discovered_at > self.cache_ttl:
                return None
            return self._apply_overrides(registry)
        except (OSError, ValueError, KeyError):
            return None

    def save_cache(self, registry: EndpointRegistry) -> None:
        """Atomically persist discovered endpoints to ``.cache/endpoints.json``."""
        self.paths.cache_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = self.paths.endpoints_cache_file.with_suffix(".json.tmp")
        tmp_path.write_text(
            json.dumps(registry.model_dump(), indent=2, sort_keys=True),
            encoding="utf-8",
        )
        tmp_path.replace(self.paths.endpoints_cache_file)

    def _apply_overrides(self, registry: EndpointRegistry) -> EndpointRegistry:
        """Merge optional user overrides from ``config/endpoints.override.json``."""
        override_file = self.paths.endpoints_override_file
        if not override_file.exists():
            return registry
        try:
            raw = json.loads(override_file.read_text(encoding="utf-8"))
            for name, spec_data in raw.get("endpoints", raw).items():
                if isinstance(spec_data, dict) and "url" in spec_data:
                    registry.endpoints[name] = EndpointSpec.model_validate(spec_data)
        except (OSError, ValueError):
            pass
        return registry

    async def resolve(
        self,
        *,
        force_refresh: bool = False,
        use_browser: bool = False,
    ) -> EndpointRegistry:
        """Return valid endpoints from cache/overrides or discover fresh ones."""
        if not force_refresh:
            cached = self.load_cached()
            if cached and cached.endpoints:
                return cached

        if use_browser:
            registry = await self.discover_via_browser()
        else:
            registry = await self.discover_from_js_bundles()
            if not registry.endpoints:
                # Fall back to browser XHR capture only if static JS scan yields nothing
                # and Playwright is installed.
                try:
                    registry = await self.discover_via_browser()
                except RuntimeError:
                    pass

        registry = self._apply_overrides(registry)
        if registry.endpoints:
            self.save_cache(registry)
        return registry

    async def discover_from_js_bundles(self) -> EndpointRegistry:
        """Scan official mobilelegends.com HTML and JS chunks for GMS endpoints."""
        headers = {
            "User-Agent": DEFAULT_BROWSER_HEADERS["User-Agent"],
            "Accept": "text/html,application/javascript,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        }
        matches: list[tuple[str, str]] = []
        extra_headers: dict[str, str] = {}

        async with httpx.AsyncClient(
            headers=headers, timeout=20.0, follow_redirects=True
        ) as client:
            script_urls: list[str] = []
            for page_url in (OFFICIAL_RANK_URL, OFFICIAL_HERO_URL, OFFICIAL_HERO_DETAIL_URL):
                try:
                    resp = await client.get(page_url)
                    if resp.status_code != 200:
                        continue
                    matches.extend(self._extract_gms_contexts(resp.text))
                    self._extract_header_hints(resp.text, extra_headers)
                    for pattern in (_SCRIPT_SRC_RE, _PRELOAD_JS_RE):
                        for src in pattern.findall(resp.text):
                            full_src = urljoin(page_url, src)
                            if (
                                self._is_first_party_script(full_src)
                                and full_src not in script_urls
                            ):
                                script_urls.append(full_src)
                except httpx.HTTPError:
                    continue

            for script_url in script_urls[:40]:
                try:
                    js_resp = await client.get(script_url)
                    if js_resp.status_code != 200:
                        continue
                    matches.extend(self._extract_gms_contexts(js_resp.text))
                    self._extract_header_hints(js_resp.text, extra_headers)
                except httpx.HTTPError:
                    continue

        endpoints = self._classify_discovered_paths(matches, extra_headers)
        return EndpointRegistry(
            discovered_at=datetime.now(UTC).isoformat(),
            source="official_js_bundle",
            endpoints=endpoints,
        )

    async def verify_endpoint(
        self,
        endpoint_name: str,
        spec: EndpointSpec,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> tuple[bool, str]:
        """Verify an endpoint returns HTTP 200, GMS code 0, and at least 1 record."""
        payload = dict(spec.payload_template) if spec.payload_template else {}
        payload["pageIndex"] = 1
        payload["pageSize"] = min(int(payload.get("pageSize", 20)), 20)
        payload.setdefault("filters", [])
        payload.setdefault("sorts", [])
        payload.setdefault("object", [])
        headers = {**DEFAULT_BROWSER_HEADERS, **spec.headers}

        try:
            async with httpx.AsyncClient(
                headers=headers,
                timeout=20.0,
                follow_redirects=True,
                transport=transport,
            ) as client:
                resp = await client.request(spec.method, spec.url, json=payload)
        except httpx.HTTPError as exc:
            return False, f"HTTP error on '{endpoint_name}': {exc}"

        if resp.status_code != 200:
            return False, f"'{endpoint_name}' returned HTTP {resp.status_code}"

        try:
            data = resp.json()
        except ValueError:
            return False, f"'{endpoint_name}' returned non-JSON response"

        code = data.get("code")
        if code not in (None, 0):
            return False, f"'{endpoint_name}' returned GMS code {code}: {data.get('message')}"

        records, total = extract_records(data)
        if not records:
            return False, f"'{endpoint_name}' returned 0 records (total={total})"
        sample_keys = sorted(records[0].keys()) if isinstance(records[0], dict) else []
        if endpoint_name == "hero_rank":
            rank_markers = {
                "main_hero_win_rate",
                "main_hero_ban_rate",
                "main_hero_appearance_rate",
                "main_hero",
                "main_heroid",
                "win_rate",
            }
            if not any(k in rank_markers for k in sample_keys):
                return (
                    False,
                    f"'{endpoint_name}' returned records without rank fields "
                    f"(sample_keys={sample_keys[:12]})",
                )
        return (
            True,
            f"Verified '{endpoint_name}' ({len(records)} sample records, "
            f"total={total}, keys={sample_keys[:10]})",
        )

    async def discover_via_browser(self) -> EndpointRegistry:
        """Intercept live XHR calls from mobilelegends.com using Playwright (optional extra)."""
        try:
            from playwright.async_api import async_playwright
        except ImportError as exc:
            raise RuntimeError(
                "Playwright is not installed. Install optional extra `pip install -e '.[browser]'` "
                "and run `playwright install chromium` to use browser discovery."
            ) from exc

        captured: list[tuple[str, str, dict[str, str], dict[str, Any], str, bool]] = []

        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            context = await browser.new_context(user_agent=DEFAULT_BROWSER_HEADERS["User-Agent"])
            page = await context.new_page()

            async def _on_response(response: Any) -> None:
                req = response.request
                if "api.gms.moontontech.com/api/gms/source/" not in req.url:
                    return
                body: dict[str, Any] = {}
                if req.post_data:
                    try:
                        parsed = json.loads(req.post_data)
                        if isinstance(parsed, dict):
                            body = parsed
                    except ValueError:
                        pass
                req_headers = {
                    k: v
                    for k, v in req.headers.items()
                    if k.lower().startswith("x-") or k.lower() == "content-type"
                }
                resp_snippet = ""
                has_records = False
                try:
                    raw_text = await response.text()
                    resp_snippet = raw_text[:4000]
                    parsed_resp = json.loads(raw_text)
                    recs, _ = extract_records(parsed_resp)
                    has_records = parsed_resp.get("code") in (None, 0) and bool(recs)
                except Exception:
                    pass
                captured.append(
                    (req.url, req.method, req_headers, body, resp_snippet, has_records)
                )

            page.on("response", _on_response)
            targets = [OFFICIAL_RANK_URL, OFFICIAL_HERO_URL, OFFICIAL_HERO_DETAIL_URL]
            for target_url in targets:
                try:
                    await page.goto(target_url, wait_until="networkidle", timeout=35000)
                    await page.wait_for_timeout(2000)
                except Exception:
                    continue
            if not any(item[5] for item in captured):
                try:
                    await page.goto(
                        "https://m.mobilelegends.com/rank",
                        wait_until="networkidle",
                        timeout=35000,
                    )
                    await page.wait_for_timeout(2000)
                except Exception:
                    pass
            await browser.close()

        scored: list[tuple[int, int, str | None, str, str, dict[str, str], dict[str, Any]]] = []
        for url, method, req_headers, body, resp_snippet, has_records in captured:
            context_text = f"{url} {json.dumps(body)} {resp_snippet}".lower()
            name, score = self._score_endpoint_match(context_text)
            scored.append(
                (1 if has_records else 0, score, name, url, method, req_headers, body)
            )
        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)

        endpoints: dict[str, EndpointSpec] = {}
        for _, _, name, url, method, req_headers, body in scored:
            key = name if (name and name not in endpoints) else f"gms_{url.rsplit('/', 1)[-1]}"
            if key not in endpoints:
                template = body or _DEFAULT_PAYLOADS.get(name or "", _DEFAULT_PAYLOADS["hero_rank"])
                endpoints[key] = EndpointSpec(
                    url=url,
                    method=method,
                    headers=req_headers,
                    payload_template=template,
                    description="Captured from official mobilelegends.com XHR",
                )

        return EndpointRegistry(
            discovered_at=datetime.now(UTC).isoformat(),
            source="playwright_xhr",
            endpoints=endpoints,
        )

    @staticmethod
    def _is_first_party_script(url: str) -> bool:
        lower = url.lower()
        return (
            OFFICIAL_SITE_ORIGIN in lower
            or "youngjoygame.com" in lower
            or "moontontech.com" in lower
        ) and not any(noise in lower for noise in ("gtag", "analytics", "facebook", "tiktok"))

    @staticmethod
    def _extract_gms_contexts(text: str) -> list[tuple[str, str]]:
        matches = list(_GMS_PATH_RE.finditer(text))
        results: list[tuple[str, str]] = []
        for idx, m in enumerate(matches):
            path = m.group(1)
            prev_end = matches[idx - 1].end() if idx > 0 else 0
            next_start = matches[idx + 1].start() if idx + 1 < len(matches) else len(text)

            start = max(prev_end, m.start() - 160)
            prefix = text[start : m.start()]
            # Trim at statement boundaries so preceding call payloads do not bleed in.
            for sep in (";", "\n"):
                sep_idx = prefix.rfind(sep)
                if sep_idx != -1:
                    start = start + sep_idx + 1
                    prefix = text[start : m.start()]

            end = min(next_start, m.end() + 350)
            results.append((path, text[start:end].lower()))
        return results

    @staticmethod
    def _extract_header_hints(text: str, out: dict[str, str]) -> None:
        if m := _APPID_RE.search(text):
            out.setdefault("X-AppId", m.group(1))
        if m := _ACTID_RE.search(text):
            out.setdefault("X-ActId", m.group(1))

    @staticmethod
    def _score_endpoint_match(context: str) -> tuple[str | None, int]:
        best_name: str | None = None
        best_score = 0
        for name, keywords in _ENDPOINT_KEYWORDS.items():
            score = sum(1 for kw in keywords if kw in context)
            if score > best_score:
                best_score = score
                best_name = name
        return best_name, best_score

    @classmethod
    def _score_endpoint_name(cls, context: str) -> str | None:
        return cls._score_endpoint_match(context)[0]

    def _classify_discovered_paths(
        self,
        matches: list[tuple[str, str]],
        extra_headers: dict[str, str],
    ) -> dict[str, EndpointSpec]:
        grouped: dict[str, list[str]] = {}
        for path, context in matches:
            grouped.setdefault(path, []).append(context)

        scored: list[tuple[int, str | None, str]] = []
        for path, contexts in grouped.items():
            name, score = self._score_endpoint_match(" ".join(contexts))
            scored.append((score, name, path))

        # Assign canonical keys by highest keyword confidence first.
        scored.sort(key=lambda item: item[0], reverse=True)

        endpoints: dict[str, EndpointSpec] = {}
        for _, name, path in scored:
            full_url = f"{OFFICIAL_GMS_HOST}{path}"
            key = name if (name and name not in endpoints) else f"gms_{path.rsplit('/', 1)[-1]}"
            template = _DEFAULT_PAYLOADS.get(name or "", _DEFAULT_PAYLOADS["hero_rank"])
            endpoints[key] = EndpointSpec(
                url=full_url,
                method="POST",
                headers=dict(extra_headers),
                payload_template=dict(template),
                description=f"Auto-discovered from official JS bundle ({path})",
            )
        return endpoints
