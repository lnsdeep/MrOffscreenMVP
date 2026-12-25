"""Self-healing endpoint discovery from Moonton's official MLBB web pages."""

from __future__ import annotations

import json
import re
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import urljoin

import httpx

from mlbb_ds.config import (
    DEFAULT_ACT_ID,
    DEFAULT_APP_ID,
    DEFAULT_BROWSER_HEADERS,
    OFFICIAL_BASEV4_URL,
    OFFICIAL_GMS_HOST,
    OFFICIAL_HERO_DETAIL_URL,
    OFFICIAL_HERO_URL,
    OFFICIAL_RANK_URL,
    OFFICIAL_SITE_ORIGIN,
    RANK_TIERS,
    TIMEFRAME_DAYS,
    ProjectPaths,
)
from mlbb_ds.scraper.models import CmsMetadata, EndpointRegistry, EndpointSpec, extract_records

_CANONICAL_RANK_NAMES: dict[str, str] = {
    "all": "all",
    "epic": "epic",
    "legend": "legend",
    "mythic": "mythic",
    "mythical honor": "honor",
    "honor": "honor",
    "mythical glory+": "glory",
    "mythical glory": "glory",
    "glory": "glory",
}

_GMS_HEADERS = {
    "x-appid": DEFAULT_APP_ID,
    "x-actid": DEFAULT_ACT_ID,
    "x-lang": "en",
    "content-type": "application/json;charset=UTF-8",
}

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
            registry = await self.discover_from_cms()
            if not registry.endpoints:
                registry = await self.discover_from_js_bundles()
            if not registry.endpoints:
                # Fall back to browser XHR capture only if CMS + JS scan yield nothing
                # and Playwright is installed.
                try:
                    registry = await self.discover_via_browser()
                except RuntimeError:
                    pass

        registry = self._apply_overrides(registry)
        if registry.endpoints:
            self.save_cache(registry)
        return registry

    async def discover_from_cms(
        self,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> EndpointRegistry:
        """Discover live endpoints, ranks, timeframes, and season clock from Moonton CMS."""
        now_iso = datetime.now(UTC).isoformat()
        headers = {**DEFAULT_BROWSER_HEADERS, **_GMS_HEADERS}
        try:
            async with httpx.AsyncClient(
                headers=headers,
                timeout=20.0,
                follow_redirects=True,
                transport=transport,
            ) as client:
                base_resp = await client.get(OFFICIAL_BASEV4_URL)
                if base_resp.status_code != 200:
                    return EndpointRegistry(discovered_at=now_iso, source="moonton_cms")
                base_json = base_resp.json()
                client_cfg = (base_json.get("data") or {}).get("client") or {}
                cdn_prefix = client_cfg.get("cdnPrefix")
                cdn_lang = client_cfg.get("cdnPrefixLang")
                if not cdn_prefix or not cdn_lang:
                    return EndpointRegistry(discovered_at=now_iso, source="moonton_cms")

                cfg_resp, lang_resp = (
                    await client.get(f"{cdn_prefix}.json"),
                    await client.get(f"{cdn_lang}_en.json"),
                )
                if cfg_resp.status_code != 200 or lang_resp.status_code != 200:
                    return EndpointRegistry(discovered_at=now_iso, source="moonton_cms")
                cfg_data = cfg_resp.json()
                lang_data = lang_resp.json()
        except (httpx.HTTPError, ValueError):
            return EndpointRegistry(discovered_at=now_iso, source="moonton_cms")

        metadata = self._parse_cms_metadata(lang_data, now_iso)
        endpoints = self._parse_cms_endpoints(cfg_data, metadata)
        return EndpointRegistry(
            discovered_at=now_iso,
            source="moonton_cms",
            endpoints=endpoints,
            metadata=metadata,
        )

    @staticmethod
    def _canonical_rank_slug(label: str) -> str:
        norm = label.strip().lower()
        if norm in _CANONICAL_RANK_NAMES:
            return _CANONICAL_RANK_NAMES[norm]
        return re.sub(r"[^a-z0-9]+", "_", norm).strip("_") or "unknown"

    def _parse_cms_metadata(self, lang_data: Any, now_iso: str) -> CmsMetadata:
        season_ms: int | None = None
        season_iso: str | None = None
        ranks: dict[str, int] = {}
        rank_labels: dict[str, str] = {}
        best_timeframes: dict[int, str] = {}
        roles: dict[int, str] = {}
        lanes: dict[int, dict[str, str]] = {}

        entries = lang_data if isinstance(lang_data, list) else []
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            content = entry.get("content")
            if not isinstance(content, dict):
                continue

            if "season_start_time" in content:
                raw_ms = (content["season_start_time"] or {}).get("text")
                if raw_ms and str(raw_ms).isdigit():
                    season_ms = int(raw_ms)
                    season_iso = datetime.fromtimestamp(season_ms / 1000, tz=UTC).isoformat()

            if "段位下拉菜单" in content and isinstance(content["段位下拉菜单"], list):
                parsed_ranks: dict[str, int] = {}
                parsed_labels: dict[str, str] = {}
                for item in content["段位下拉菜单"]:
                    if not isinstance(item, dict):
                        continue
                    raw_id = (item.get("id") or {}).get("text")
                    label = (item.get("名称") or {}).get("text")
                    if raw_id and str(raw_id).isdigit() and label:
                        slug = self._canonical_rank_slug(str(label))
                        parsed_ranks[slug] = int(raw_id)
                        parsed_labels[slug] = str(label)
                if len(parsed_ranks) >= len(ranks):
                    ranks = parsed_ranks
                    rank_labels = parsed_labels

            if "日期下拉菜单" in content and isinstance(content["日期下拉菜单"], list):
                parsed_tf: dict[int, str] = {}
                for item in content["日期下拉菜单"]:
                    if not isinstance(item, dict):
                        continue
                    raw_id = (item.get("id") or {}).get("text")
                    label = (item.get("名称") or {}).get("text")
                    if raw_id and str(raw_id).isdigit():
                        parsed_tf[int(raw_id)] = str(label or f"Past {raw_id} days")
                if len(parsed_tf) > len(best_timeframes):
                    best_timeframes = parsed_tf

            if "英雄列表页频道页签" in content and isinstance(content["英雄列表页频道页签"], list):
                for item in content["英雄列表页频道页签"]:
                    if not isinstance(item, dict):
                        continue
                    raw_id = (item.get("id") or {}).get("text")
                    label = (item.get("职业名称") or {}).get("text")
                    if raw_id and str(raw_id).isdigit() and label:
                        roles[int(raw_id)] = str(label)

            if "分路下拉菜单" in content and isinstance(content["分路下拉菜单"], list):
                for item in content["分路下拉菜单"]:
                    if not isinstance(item, dict):
                        continue
                    raw_id = (item.get("roadid") or {}).get("text")
                    label = (item.get("分路名称") or {}).get("text")
                    icon = (item.get("分路icon") or {}).get("src") or ""
                    if raw_id and str(raw_id).isdigit() and label:
                        lanes[int(raw_id)] = {"name": str(label), "icon": str(icon)}

        if not ranks:
            ranks = dict(RANK_TIERS)
        if not best_timeframes:
            best_timeframes = {d: f"Past {d} days" for d in TIMEFRAME_DAYS}

        return CmsMetadata(
            discovered_at=now_iso,
            source="moonton_cms",
            season_start_time_ms=season_ms,
            season_start_iso=season_iso,
            ranks=ranks,
            rank_labels=rank_labels,
            timeframes=dict(sorted(best_timeframes.items())),
            roles=dict(sorted(roles.items())),
            lanes=dict(sorted(lanes.items())),
        )

    @staticmethod
    def _parse_cms_endpoints(cfg_data: Any, metadata: CmsMetadata) -> dict[str, EndpointSpec]:
        endpoints: dict[str, EndpointSpec] = {}
        rank_days_sources: dict[int, str] = {}
        seen_ids: dict[str, str] = {}

        def _walk(node: Any) -> None:
            if isinstance(node, dict):
                ds = node.get("dataSource")
                if isinstance(ds, dict) and isinstance(ds.get("source"), dict):
                    src = ds["source"]
                    sid = src.get("id")
                    if sid is not None:
                        sid_str = str(sid)
                        caption = str(node.get("caption") or "")
                        url_obj = ((src.get("data") or {}).get("data") or {}).get("url")
                        url_str = json.dumps(url_obj) if url_obj else ""
                        seen_ids.setdefault(sid_str, caption)

                        m_pred = re.search(r"hero_predict_(\d+)\.json", url_str)
                        m_cap = re.search(r"排行榜\((\d+)天\)", caption)
                        days_match = m_pred or m_cap
                        if days_match:
                            rank_days_sources[int(days_match.group(1))] = sid_str

                        m_hero_cdn = re.search(
                            r'(https?://[^"\'\s\\]+)/en_hero_list\.json', url_str
                        )
                        if m_hero_cdn and not metadata.cdn_base_url:
                            cdn_base = m_hero_cdn.group(1).rstrip("/")
                            metadata.cdn_base_url = cdn_base
                            metadata.reference_urls = {
                                "equip": f"{cdn_base}/en_equip.json",
                                "emblem": f"{cdn_base}/en_emblem.json",
                                "battle_skill": f"{cdn_base}/en_battle_skill.json",
                            }
                for val in node.values():
                    _walk(val)
            elif isinstance(node, list):
                for item in node:
                    _walk(item)

        _walk(cfg_data)
        base_headers = dict(_GMS_HEADERS)
        rank_fields = [
            "main_hero",
            "main_hero_appearance_rate",
            "main_hero_ban_rate",
            "main_hero_channel",
            "main_hero_win_rate",
            "main_heroid",
            "data.sub_hero.hero",
            "data.sub_hero.hero_channel",
            "data.sub_hero.increase_win_rate",
            "data.sub_hero.heroid",
        ]
        rank_sorts = [
            {"data": {"field": "main_hero_win_rate", "order": "desc"}, "type": "sequence"},
            {"data": {"field": "main_heroid", "order": "desc"}, "type": "sequence"},
        ]
        default_rank_code = str(metadata.ranks.get("all", 101))

        for days_val, sid in sorted(rank_days_sources.items()):
            url = f"{OFFICIAL_GMS_HOST}/api/gms/source/{DEFAULT_APP_ID}/{sid}"
            spec = EndpointSpec(
                url=url,
                method="POST",
                headers=dict(base_headers),
                payload_template={
                    "pageSize": 150,
                    "pageIndex": 1,
                    "filters": [
                        {"field": "bigrank", "operator": "eq", "value": default_rank_code},
                        {"field": "match_type", "operator": "eq", "value": 0},
                    ],
                    "sorts": rank_sorts,
                    "fields": rank_fields,
                },
                description=f"Discovered from Moonton CMS ({days_val}d rank table)",
            )
            endpoints[f"hero_rank_{days_val}d"] = spec
            if days_val == 1 or "hero_rank" not in endpoints:
                endpoints["hero_rank"] = EndpointSpec.model_validate(spec.model_dump())

        if rank_days_sources:
            default_sid = rank_days_sources.get(1) or next(iter(rank_days_sources.values()))
            matchup_url = f"{OFFICIAL_GMS_HOST}/api/gms/source/{DEFAULT_APP_ID}/{default_sid}"
            for ep_name, match_type in (("hero_counter", 0), ("hero_synergy", 1)):
                endpoints[ep_name] = EndpointSpec(
                    url=matchup_url,
                    method="POST",
                    headers=dict(base_headers),
                    payload_template={
                        "pageSize": 20,
                        "pageIndex": 1,
                        "filters": [
                            {"field": "main_heroid", "operator": "eq", "value": 1},
                            {"field": "bigrank", "operator": "eq", "value": default_rank_code},
                            {"field": "match_type", "operator": "eq", "value": match_type},
                        ],
                        "sorts": [],
                    },
                    description=f"Discovered from Moonton CMS (match_type={match_type})",
                )

        if "2756564" in seen_ids:
            hero_url = f"{OFFICIAL_GMS_HOST}/api/gms/source/{DEFAULT_APP_ID}/2756564"
            role_ids = sorted(metadata.roles.keys()) or [1, 2, 3, 4, 5, 6]
            lane_ids = sorted(metadata.lanes.keys()) or [1, 2, 3, 4, 5]
            endpoints["hero_list"] = EndpointSpec(
                url=hero_url,
                method="POST",
                headers=dict(base_headers),
                payload_template={
                    "pageSize": 200,
                    "pageIndex": 1,
                    "fields": [
                        "id",
                        "hero_id",
                        "hero.data.name",
                        "hero.data.smallmap",
                        "hero.data.sortid",
                        "hero.data.roadsort",
                    ],
                    "filters": [
                        {
                            "field": "<hero.data.sortid>",
                            "operator": "hasAnyOf",
                            "value": role_ids,
                        },
                        {
                            "field": "<hero.data.roadsort>",
                            "operator": "hasAnyOf",
                            "value": lane_ids,
                        },
                    ],
                    "sorts": [
                        {"data": {"field": "hero_id", "order": "desc"}, "type": "sequence"}
                    ],
                    "object": [],
                },
                description="Discovered from Moonton CMS (hero catalog)",
            )
            endpoints["hero_detail"] = EndpointSpec(
                url=hero_url,
                method="POST",
                headers=dict(base_headers),
                payload_template={
                    "pageSize": 20,
                    "pageIndex": 1,
                    "filters": [{"field": "hero_id", "operator": "eq", "value": 1}],
                    "sorts": [],
                    "object": [],
                },
                description="Discovered from Moonton CMS (hero detail)",
            )

        if "2674711" in seen_ids:
            endpoints["hero_combos"] = EndpointSpec(
                url=f"{OFFICIAL_GMS_HOST}/api/gms/source/{DEFAULT_APP_ID}/2674711",
                method="POST",
                headers=dict(base_headers),
                payload_template={
                    "pageSize": 20,
                    "pageIndex": 1,
                    "filters": [{"field": "hero_id", "operator": "eq", "value": 1}],
                    "sorts": [],
                    "object": [2684183],
                },
                description="Discovered from Moonton CMS (hero skill combos)",
            )

        if "2674709" in seen_ids:
            endpoints["hero_rate_chart"] = EndpointSpec(
                url=f"{OFFICIAL_GMS_HOST}/api/gms/source/{DEFAULT_APP_ID}/2674709",
                method="POST",
                headers=dict(base_headers),
                payload_template={
                    "pageSize": 20,
                    "pageIndex": 1,
                    "filters": [
                        {"field": "main_heroid", "operator": "eq", "value": 1},
                        {"field": "bigrank", "operator": "eq", "value": default_rank_code},
                        {"field": "match_type", "operator": "eq", "value": 1},
                    ],
                    "sorts": [],
                },
                description="Discovered from Moonton CMS (7-day daily rate chart)",
            )

        if "2672947" in seen_ids:
            endpoints["official_articles"] = EndpointSpec(
                url=f"{OFFICIAL_GMS_HOST}/api/gms/source/{DEFAULT_APP_ID}/2672947",
                method="POST",
                headers=dict(base_headers),
                payload_template={
                    "pageSize": 30,
                    "pageIndex": 1,
                    "filters": [],
                    "sorts": [
                        {"data": {"field": "start_time", "order": "desc"}, "type": "sequence"}
                    ],
                    "object": [],
                },
                description="Discovered from Moonton CMS (official articles & patch notes)",
            )

        return endpoints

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

        captured: list[tuple[str, str, dict[str, str], dict[str, Any], str, bool, int | None]] = []
        active_days: list[int | None] = [None]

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
                    (
                        req.url,
                        req.method,
                        req_headers,
                        body,
                        resp_snippet,
                        has_records,
                        active_days[0],
                    )
                )

            page.on("response", _on_response)
            try:
                active_days[0] = 1
                await page.goto(OFFICIAL_RANK_URL, wait_until="networkidle", timeout=35000)
                await page.wait_for_timeout(1500)
                for days_val, label in (
                    (3, "Past 3 days"),
                    (7, "Past 7 days"),
                    (15, "Past 15 days"),
                    (30, "Past 30 days"),
                ):
                    active_days[0] = days_val
                    try:
                        await page.evaluate(
                            """(lbl) => {
                                const els = Array.from(
                                    document.querySelectorAll('span,li,div,button')
                                );
                                const el = els.find(
                                    e => e.textContent && e.textContent.trim() === lbl
                                );
                                if (el) el.click();
                            }""",
                            label,
                        )
                        await page.wait_for_timeout(1200)
                    except Exception:
                        continue
            except Exception:
                pass

            active_days[0] = None
            for target_url in (OFFICIAL_HERO_URL, OFFICIAL_HERO_DETAIL_URL):
                try:
                    await page.goto(target_url, wait_until="networkidle", timeout=35000)
                    await page.wait_for_timeout(1500)
                except Exception:
                    continue
            if not any(item[5] for item in captured):
                try:
                    active_days[0] = 1
                    await page.goto(
                        "https://m.mobilelegends.com/rank",
                        wait_until="networkidle",
                        timeout=35000,
                    )
                    await page.wait_for_timeout(1500)
                except Exception:
                    pass
            await browser.close()

        scored: list[
            tuple[int, int, str | None, str, str, dict[str, str], dict[str, Any], int | None]
        ] = []
        for url, method, req_headers, body, resp_snippet, has_records, days_hint in captured:
            filter_fields = {
                f.get("field"): f.get("value")
                for f in (body.get("filters") or [])
                if isinstance(f, dict)
            }
            if "main_heroid" in filter_fields:
                mt = filter_fields.get("match_type")
                name, score = ("hero_synergy" if mt == 1 else "hero_counter"), 100
            elif "hero_id" in filter_fields and not body.get("object"):
                name, score = "hero_detail", 100
            elif any("roadsort" in str(k) or "sortid" in str(k) for k in filter_fields):
                name, score = "hero_list", 100
            else:
                context_text = f"{url} {json.dumps(body)} {resp_snippet}".lower()
                name, score = self._score_endpoint_match(context_text)
            scored.append(
                (1 if has_records else 0, score, name, url, method, req_headers, body, days_hint)
            )
        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)

        endpoints: dict[str, EndpointSpec] = {}
        for _, _, name, url, method, req_headers, body, days_hint in scored:
            default_tpl = _DEFAULT_PAYLOADS.get(name or "", _DEFAULT_PAYLOADS["hero_rank"])
            template = dict(body) if body else dict(default_tpl)
            if name == "hero_rank":
                template["pageSize"] = max(int(template.get("pageSize", 150)), 150)
            if name == "hero_rank" and days_hint is not None:
                day_key = f"hero_rank_{days_hint}d"
                if day_key not in endpoints:
                    endpoints[day_key] = EndpointSpec(
                        url=url,
                        method=method,
                        headers=req_headers,
                        payload_template=dict(template),
                        description=f"Captured from official mobilelegends.com XHR ({days_hint}d)",
                    )
                if "hero_rank" not in endpoints and days_hint == 1:
                    endpoints["hero_rank"] = EndpointSpec(
                        url=url,
                        method=method,
                        headers=req_headers,
                        payload_template=dict(template),
                        description="Captured from official mobilelegends.com XHR",
                    )
                continue

            key = name if (name and name not in endpoints) else f"gms_{url.rsplit('/', 1)[-1]}"
            if key not in endpoints:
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
