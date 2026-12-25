"""2-source reference collector: Official Moonton CDN/GMS + Fandom Wiki API."""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
import unicodedata
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

from mlbb_ds.config import (
    DEFAULT_BROWSER_HEADERS,
    FANDOM_API_URL,
    FANDOM_REFERENCE_PAGES,
    FANDOM_USER_AGENT,
    MLBBCORE_BUILDS_URL,
    MLBBCORE_USER_AGENT,
    MLBBHUB_HERO_URL_TEMPLATE,
    MLBBHUB_USER_AGENT,
    PacingConfig,
    ProjectPaths,
)
from mlbb_ds.scraper.client import CircuitBreakerOpenError, PoliteGmsClient
from mlbb_ds.scraper.collectors import write_json_atomic
from mlbb_ds.scraper.models import EndpointRegistry, extract_records

_OFFICIAL_CDN_KEYS: tuple[tuple[str, str], ...] = (
    ("equip", "official_equip.json"),
    ("emblem", "official_emblem.json"),
    ("battle_skill", "official_battle_skill.json"),
)


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _is_patch_article(record: dict[str, Any]) -> bool:
    title = str(record.get("title") or "").lower()
    if "patch notes" in title or "patch note" in title:
        return True
    tags = record.get("tag")
    if isinstance(tags, list):
        for tag in tags:
            if isinstance(tag, dict) and str(tag.get("title") or "").strip().lower() == "patch":
                return True
    return False


@dataclass(slots=True)
class ReferenceSyncSummary:
    """Summary metrics emitted by ``ReferenceCollector.sync``."""

    official_fetched: int = 0
    third_party_fetched: int = 0
    builds_fetched: int = 0
    builds_heroes: int = 0
    full_builds_fetched: int = 0
    full_builds_heroes: int = 0
    skipped: int = 0
    failed: int = 0
    icons_downloaded: int = 0
    patches_found: int = 0
    recommendmasterplan_found: int = 0
    recommendmasterplan_heroes: tuple[int, ...] = ()
    aborted_by_circuit_breaker: bool = False
    last_error: str | None = None


_MLBBHUB_SLUG_OVERRIDES: dict[str, str] = {
    "popol and kupa": "popol-and-kupa",
    "yi sun-shin": "yi-sun-shin",
    "x.borg": "x-borg",
    "chang'e": "change",
    "luo yi": "luo-yi",
    "yu zhong": "yu-zhong",
    "lapu-lapu": "lapu-lapu",
}


def mlbbhub_hero_slug(name: str) -> str:
    """Convert a hero display name into the canonical ``mlbbhub.com/heroes/<slug>`` slug."""
    low = name.strip().lower()
    if low in _MLBBHUB_SLUG_OVERRIDES:
        return _MLBBHUB_SLUG_OVERRIDES[low]
    norm = unicodedata.normalize("NFKD", low).encode("ascii", "ignore").decode("ascii")
    norm = norm.replace("'", "").replace("’", "")
    slug = re.sub(r"[^a-z0-9]+", "-", norm).strip("-")
    return slug


def extract_mlbbhub_builds_from_html(html: str) -> dict[str, Any] | None:
    """Extract ``currentPatch`` and ``builds[]`` from a ``mlbbhub.com/heroes/<slug>`` page.

    Parses the Next.js RSC payload via balanced JSON decoding without brittle CSS selectors.
    """
    if not html:
        return None

    # Next.js RSC embeds escaped JSON quotes inside script strings (`\"builds\":[`).
    candidates = [html]
    if re.search(r'\\"builds\\"\s*:\s*\[', html):
        candidates.append(html.replace('\\"', '"'))

    decoder = json.JSONDecoder()
    for text in candidates:
        patch_match = re.search(r'"currentPatch"\s*:\s*"([^"]+)"', text)
        current_patch = patch_match.group(1).strip() if patch_match else ""

        for m in re.finditer(r'"builds"\s*:\s*\[', text):
            arr_start = m.end() - 1
            try:
                parsed, _ = decoder.raw_decode(text, arr_start)
            except json.JSONDecodeError:
                continue
            if (
                isinstance(parsed, list)
                and parsed
                and isinstance(parsed[0], dict)
                and "items" in parsed[0]
            ):
                return {
                    "patch": current_patch,
                    "builds": parsed,
                }

    return None


def _load_hero_catalog_pairs(paths: ProjectPaths) -> list[tuple[int, str]]:
    """Return sorted ``(hero_id, name)`` pairs from processed heroes or raw details."""
    heroes_csv = paths.processed_dir / "heroes.csv"
    if heroes_csv.exists():
        import csv

        pairs: list[tuple[int, str]] = []
        with heroes_csv.open("r", encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                hid_raw = (row.get("hero_id") or "").strip()
                name = (row.get("name") or "").strip()
                if hid_raw.isdigit() and name:
                    pairs.append((int(hid_raw), name))
        if pairs:
            return sorted(pairs, key=lambda x: x[0])

    catalog_file = paths.raw_static_dir / "heroes_catalog.json"
    if catalog_file.exists():
        raw = json.loads(catalog_file.read_text(encoding="utf-8"))
        records = extract_records(raw)
        out: list[tuple[int, str]] = []
        for rec in records:
            hid = rec.get("hero_id") or rec.get("heroid")
            hero = rec.get("hero") or {}
            hdata = hero.get("data") if isinstance(hero, dict) else {}
            name = str((hdata or {}).get("name") or "").strip()
            if hid is not None and name:
                out.append((int(hid), name))
        if out:
            return sorted(set(out), key=lambda x: x[0])
    return []


async def sync_mlbbhub_full_builds(
    paths: ProjectPaths,
    *,
    force: bool = False,
    delay_sec: float = 0.4,
    max_concurrency: int = 2,
    transport: httpx.AsyncBaseTransport | None = None,
) -> tuple[int, int, str | None]:
    """Politely fetch full 6-item + ``flexItems`` builds from ``mlbbhub.com/heroes/<slug>``.

    Strictly obeys ``robots.txt`` (``Allow: /``, zero calls to ``Disallow: /api/``).
    Soft-fails per hero and preserves cached data on transient errors.
    """
    out_file = paths.raw_reference_dir / "mlbbhub_full_builds.json"
    existing: dict[str, Any] = {}
    if out_file.exists():
        try:
            loaded = json.loads(out_file.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and isinstance(loaded.get("heroes"), dict):
                existing = loaded
        except Exception:
            existing = {}

    heroes_cache: dict[str, Any] = dict(existing.get("heroes") or {})
    pairs = _load_hero_catalog_pairs(paths)
    if not pairs:
        return 0, len(heroes_cache), "No hero catalog available for mlbbhub sync"

    sem = asyncio.Semaphore(max(1, max_concurrency))
    fetched = 0
    last_err: str | None = None
    patch_seen = str(existing.get("patch") or "")
    today = datetime.now(UTC).strftime("%Y-%m-%d")

    async with httpx.AsyncClient(
        timeout=20.0,
        follow_redirects=True,
        headers={
            "User-Agent": MLBBHUB_USER_AGENT,
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "en-US,en;q=0.9",
        },
        transport=transport,
    ) as client:

        async def _fetch_one(hid: int, name: str) -> None:
            nonlocal fetched, last_err, patch_seen
            hkey = str(hid)
            cached_entry = heroes_cache.get(hkey)
            if (
                not force
                and isinstance(cached_entry, dict)
                and cached_entry.get("day") == today
                and cached_entry.get("builds")
            ):
                return

            slug = mlbbhub_hero_slug(name)
            url = MLBBHUB_HERO_URL_TEMPLATE.format(slug=slug)
            async with sem:
                try:
                    resp = await client.get(url)
                    resp.raise_for_status()
                    extracted = extract_mlbbhub_builds_from_html(resp.text)
                    if extracted and extracted.get("builds"):
                        if extracted.get("patch"):
                            patch_seen = str(extracted["patch"])
                        heroes_cache[hkey] = {
                            "hero_id": hid,
                            "name": name,
                            "slug": slug,
                            "url": url,
                            "day": today,
                            "patch": extracted.get("patch") or patch_seen,
                            "builds": extracted["builds"],
                        }
                        fetched += 1
                    else:
                        last_err = f"mlbbhub:{slug}: no builds payload found"
                except Exception as exc:
                    last_err = f"mlbbhub:{slug}: {exc}"
                if delay_sec > 0:
                    await asyncio.sleep(delay_sec)

        await asyncio.gather(*(_fetch_one(hid, name) for hid, name in pairs))

    payload = {
        "source": "mlbbhub",
        "source_url": "https://mlbbhub.com",
        "patch": patch_seen,
        "updated_at": _utc_now_iso(),
        "day": today,
        "hero_count": len(heroes_cache),
        "heroes": dict(sorted(heroes_cache.items(), key=lambda kv: int(kv[0]))),
    }
    write_json_atomic(out_file, payload)
    return fetched, len(heroes_cache), last_err


class ReferenceCollector:
    """Collects official Moonton equip/emblem/spell JSONs + Fandom gap-fill metadata."""

    def __init__(self, paths: ProjectPaths, pacing: PacingConfig | None = None) -> None:
        self.paths = paths
        self.pacing = pacing or PacingConfig()

    def _load_manifest(self) -> dict[str, Any]:
        mf = self.paths.reference_manifest_file
        if not mf.exists():
            return {"sources": {}, "icons": {}, "recommendmasterplan_watch": {}}
        try:
            raw = json.loads(mf.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                raw.setdefault("sources", {})
                raw.setdefault("icons", {})
                raw.setdefault("recommendmasterplan_watch", {})
                return raw
        except (OSError, ValueError):
            pass
        return {"sources": {}, "icons": {}, "recommendmasterplan_watch": {}}

    def _save_manifest(self, manifest: dict[str, Any]) -> None:
        manifest["updated_at"] = _utc_now_iso()
        write_json_atomic(self.paths.reference_manifest_file, manifest)

    def scan_local_recommendmasterplan(self) -> list[int]:
        """Zero-request watcher: report any hero detail file with populated builds."""
        details_dir = self.paths.raw_static_dir / "details"
        if not details_dir.exists():
            return []
        non_empty: list[int] = []
        for path in sorted(details_dir.glob("*.json")):
            if not path.stem.isdigit():
                continue
            try:
                payload = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            for rec in payload.get("records") or []:
                hero_data = (
                    ((rec.get("hero") or {}).get("data") or {}) if isinstance(rec, dict) else {}
                )
                rmp = hero_data.get("recommendmasterplan")
                if isinstance(rmp, list) and rmp:
                    non_empty.append(int(path.stem))
                    break
        return non_empty

    async def sync(
        self,
        client: PoliteGmsClient,
        registry: EndpointRegistry,
        *,
        include_third_party: bool = True,
        include_builds: bool = True,
        include_full_builds: bool = True,
        download_icons: bool = True,
        force: bool = False,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> ReferenceSyncSummary:
        """Fetch official reference JSONs, Patch Notes, Fandom revisions, and icons."""
        self.paths.raw_reference_dir.mkdir(parents=True, exist_ok=True)
        manifest = self._load_manifest()
        summary = ReferenceSyncSummary()
        sources_meta: dict[str, dict[str, Any]] = manifest["sources"]

        ref_urls = (registry.metadata.reference_urls if registry.metadata else {}) or {}

        async with httpx.AsyncClient(
            headers=DEFAULT_BROWSER_HEADERS,
            timeout=self.pacing.timeout_sec,
            follow_redirects=True,
            transport=transport,
        ) as http:
            # 1. Official Moonton CDN JSONs (equip, emblem, battle_skill)
            for key, filename in _OFFICIAL_CDN_KEYS:
                url = ref_urls.get(key)
                if not url:
                    summary.failed += 1
                    summary.last_error = (
                        f"Missing discovered official CDN URL for '{key}'. "
                        "Re-run `mlbb-ds discover --force`."
                    )
                    continue
                if self.pacing.min_delay_sec > 0:
                    await asyncio.sleep(min(self.pacing.min_delay_sec, 0.5))
                try:
                    resp = await http.get(url)
                    resp.raise_for_status()
                    raw_bytes = resp.content
                    parsed = json.loads(raw_bytes.decode("utf-8"))
                    digest = _sha256_bytes(raw_bytes)
                    dest = self.paths.raw_reference_dir / filename
                    prev_sha = (sources_meta.get(f"official_{key}") or {}).get("sha256")
                    if force or not dest.exists() or prev_sha != digest:
                        write_json_atomic(dest, parsed)
                        summary.official_fetched += 1
                    else:
                        summary.skipped += 1
                    sources_meta[f"official_{key}"] = {
                        "url": url,
                        "file": filename,
                        "fetched_at": _utc_now_iso(),
                        "source_updated_at": resp.headers.get("Last-Modified") or "",
                        "sha256": digest,
                        "kind": "official_cdn",
                    }
                except Exception as exc:
                    summary.failed += 1
                    summary.last_error = f"official_{key}: {exc}"

            # 2. Official Patch Notes baseline (GMS 2672947)
            articles_spec = registry.endpoints.get("official_articles")
            if articles_spec is not None:
                try:
                    patch_records: list[dict[str, Any]] = []
                    for page_idx in range(1, 4):
                        payload = dict(articles_spec.payload_template)
                        payload["pageIndex"] = page_idx
                        payload["pageSize"] = max(int(payload.get("pageSize", 30)), 30)
                        raw = await client.post_gms("official_articles", articles_spec, payload)
                        recs, total = extract_records(raw)
                        for rec in recs:
                            if _is_patch_article(rec):
                                patch_records.append(rec)
                        if not recs or len(patch_records) >= 5:
                            break
                        if total is not None and page_idx * int(payload["pageSize"]) >= total:
                            break
                    out_payload = {
                        "endpoint": "official_articles",
                        "fetched_at": _utc_now_iso(),
                        "record_count": len(patch_records),
                        "records": patch_records,
                    }
                    raw_bytes = json.dumps(out_payload, sort_keys=True, ensure_ascii=False).encode(
                        "utf-8"
                    )
                    dest = self.paths.raw_reference_dir / "official_patches.json"
                    write_json_atomic(dest, out_payload)
                    summary.official_fetched += 1
                    summary.patches_found = len(patch_records)
                    latest_ms = max(
                        (
                            int(r["start_time"])
                            for r in patch_records
                            if isinstance(r.get("start_time"), (int, float))
                        ),
                        default=None,
                    )
                    latest_iso = (
                        datetime.fromtimestamp(latest_ms / 1000, tz=UTC).isoformat()
                        if latest_ms is not None
                        else ""
                    )
                    sources_meta["official_patches"] = {
                        "url": articles_spec.url,
                        "file": "official_patches.json",
                        "fetched_at": _utc_now_iso(),
                        "source_updated_at": latest_iso,
                        "sha256": _sha256_bytes(raw_bytes),
                        "kind": "official_gms",
                    }
                except CircuitBreakerOpenError as exc:
                    summary.aborted_by_circuit_breaker = True
                    summary.last_error = str(exc)
                    self._save_manifest(manifest)
                    return summary
                except Exception as exc:
                    summary.failed += 1
                    summary.last_error = f"official_patches: {exc}"

            # 3. Trusted single third-party source: Fandom MLBB MediaWiki API
            if include_third_party:
                fandom_headers = {
                    "User-Agent": FANDOM_USER_AGENT,
                    "Accept": "application/json",
                }
                for key, title in FANDOM_REFERENCE_PAGES.items():
                    if self.pacing.min_delay_sec > 0:
                        await asyncio.sleep(min(self.pacing.min_delay_sec, 0.8))
                    src_key = f"fandom_{key}"
                    dest = self.paths.raw_reference_dir / f"{src_key}.json"
                    try:
                        resp = await http.get(
                            FANDOM_API_URL,
                            headers=fandom_headers,
                            params={
                                "action": "query",
                                "titles": title,
                                "redirects": 1,
                                "prop": "revisions",
                                "rvprop": "ids|timestamp|user|comment|content",
                                "rvslots": "main",
                                "rvlimit": 1,
                                "format": "json",
                            },
                        )
                        resp.raise_for_status()
                        data = resp.json()
                        pages = (data.get("query") or {}).get("pages") or {}
                        if not pages:
                            raise ValueError(f"Empty MediaWiki response for '{title}'")
                        page = next(iter(pages.values()))
                        revisions = page.get("revisions") or []
                        if not revisions:
                            raise ValueError(f"No revisions found for '{title}'")
                        rev = revisions[0]
                        revid = rev.get("revid")
                        ts = str(rev.get("timestamp") or "")
                        editor = str(rev.get("user") or "")
                        comment = str(rev.get("comment") or "")
                        content = ((rev.get("slots") or {}).get("main") or {}).get("*") or ""
                        digest = _sha256_bytes(content.encode("utf-8"))
                        prev_revid = (sources_meta.get(src_key) or {}).get("revid")

                        if force or not dest.exists() or prev_revid != revid:
                            write_json_atomic(
                                dest,
                                {
                                    "source": "fandom_mlbb",
                                    "requested_title": title,
                                    "resolved_title": str(page.get("title") or title),
                                    "revid": revid,
                                    "timestamp": ts,
                                    "editor": editor,
                                    "comment": comment,
                                    "fetched_at": _utc_now_iso(),
                                    "wikitext": content,
                                },
                            )
                            summary.third_party_fetched += 1
                        else:
                            summary.skipped += 1

                        sources_meta[src_key] = {
                            "url": FANDOM_API_URL,
                            "title": str(page.get("title") or title),
                            "file": dest.name,
                            "fetched_at": _utc_now_iso(),
                            "source_updated_at": ts,
                            "revid": revid,
                            "editor": editor,
                            "comment": comment,
                            "sha256": digest,
                            "kind": "fandom_api",
                        }
                    except Exception as exc:
                        # Soft fail: preserve existing raw file and official data.
                        summary.failed += 1
                        summary.last_error = f"{src_key}: {exc}"

            # 3b. Dedicated third-party hero builds source: mlbbcore.com builds.json (1 GET)
            if include_builds:
                builds_key = "mlbbcore_builds"
                builds_dest = self.paths.raw_reference_dir / f"{builds_key}.json"
                if self.pacing.min_delay_sec > 0:
                    await asyncio.sleep(min(self.pacing.min_delay_sec, 0.5))
                try:
                    resp = await http.get(
                        MLBBCORE_BUILDS_URL,
                        headers={
                            "User-Agent": MLBBCORE_USER_AGENT,
                            "Accept": "application/json",
                        },
                    )
                    resp.raise_for_status()
                    raw_bytes = resp.content
                    parsed = json.loads(raw_bytes.decode("utf-8"))
                    if (
                        not isinstance(parsed, dict)
                        or not isinstance(parsed.get("heroes"), dict)
                        or not isinstance(parsed.get("catalog"), dict)
                    ):
                        raise ValueError("Unexpected mlbbcore builds.json schema")
                    digest = _sha256_bytes(raw_bytes)
                    prev_meta = sources_meta.get(builds_key) or {}
                    prev_sha = prev_meta.get("sha256")
                    source_day = str(parsed.get("day") or "")
                    source_updated = str(parsed.get("updatedAt") or "")
                    contract = str(parsed.get("contract") or "")
                    summary.builds_heroes = len(parsed["heroes"])

                    if (
                        force
                        or not builds_dest.exists()
                        or prev_sha != digest
                        or prev_meta.get("day") != source_day
                    ):
                        write_json_atomic(builds_dest, parsed)
                        summary.builds_fetched += 1
                    else:
                        summary.skipped += 1

                    sources_meta[builds_key] = {
                        "url": MLBBCORE_BUILDS_URL,
                        "file": builds_dest.name,
                        "fetched_at": _utc_now_iso(),
                        "source_updated_at": source_updated,
                        "day": source_day,
                        "contract": contract,
                        "sha256": digest,
                        "hero_count": len(parsed["heroes"]),
                        "kind": "mlbbcore_json",
                    }
                except Exception as exc:
                    # Soft fail: preserve existing raw file, official, and Fandom data.
                    summary.failed += 1
                    summary.last_error = f"{builds_key}: {exc}"

        # 3b. Polite mlbbhub.com full 6-item + flexItems builds (Allow: /; avoids Disallow: /api/)
        if include_full_builds:
            full_key = "mlbbhub_full_builds"
            try:
                fb_fetched, fb_heroes, fb_err = await sync_mlbbhub_full_builds(
                    self.paths,
                    force=force,
                )
                summary.full_builds_fetched = fb_fetched
                summary.full_builds_heroes = fb_heroes
                raw_fb = self.paths.raw_reference_dir / "mlbbhub_full_builds.json"
                if raw_fb.exists():
                    fb_bytes = raw_fb.read_bytes()
                    sources_meta[full_key] = {
                        "url": "https://mlbbhub.com/heroes/<slug>",
                        "sha256": _sha256_bytes(fb_bytes),
                        "bytes": len(fb_bytes),
                        "heroes": fb_heroes,
                        "fetched_at": _utc_now_iso(),
                    }
                if fb_err and fb_fetched == 0 and fb_heroes == 0:
                    summary.failed += 1
                    summary.last_error = fb_err
            except Exception as exc:
                summary.failed += 1
                summary.last_error = f"{full_key}: {exc}"

        # 4. Zero-request watcher for Moonton recommendmasterplan
        non_empty_rmp = self.scan_local_recommendmasterplan()
        summary.recommendmasterplan_found = len(non_empty_rmp)
        summary.recommendmasterplan_heroes = tuple(non_empty_rmp)
        manifest["recommendmasterplan_watch"] = {
            "checked_at": _utc_now_iso(),
            "non_empty_count": len(non_empty_rmp),
            "hero_ids": non_empty_rmp,
        }

        # 5. Diff-only official reference icon sync
        if download_icons:
            icon_summary = await self._sync_icons(client, manifest, force=force)
            summary.icons_downloaded = icon_summary[0]
            summary.skipped += icon_summary[1]
            summary.failed += icon_summary[2]
            if icon_summary[3]:
                summary.aborted_by_circuit_breaker = True

        self._save_manifest(manifest)
        return summary

    def _collect_desired_icons(self) -> list[tuple[str, str, Path]]:
        desired: list[tuple[str, str, Path]] = []
        raw_dir = self.paths.raw_reference_dir

        equip_file = raw_dir / "official_equip.json"
        if equip_file.exists():
            data = json.loads(equip_file.read_text(encoding="utf-8"))
            for item in data.get("equip_list") or []:
                eid = item.get("equipid")
                url = str(item.get("equipicon") or "")
                if eid is not None and url.startswith(("http://", "https://")):
                    ext = Path(urlparse(url).path).suffix or ".png"
                    dest = self.paths.assets_reference_dir / "equip" / f"{eid}{ext}"
                    desired.append((f"equip:{eid}", url, dest))

        emblem_file = raw_dir / "official_emblem.json"
        if emblem_file.exists():
            data = json.loads(emblem_file.read_text(encoding="utf-8"))
            for item in data.get("emblem") or []:
                eid = item.get("emblemid")
                url = str(item.get("attriicon") or "")
                if eid is not None and url.startswith(("http://", "https://")):
                    ext = Path(urlparse(url).path).suffix or ".png"
                    dest = self.paths.assets_reference_dir / "emblems" / f"{eid}{ext}"
                    desired.append((f"emblem:{eid}", url, dest))

        spell_file = raw_dir / "official_battle_skill.json"
        if spell_file.exists():
            data = json.loads(spell_file.read_text(encoding="utf-8"))
            for item in data.get("battle_skill_list") or []:
                inner = item.get("__data") or {}
                sid = item.get("battleskillid") or inner.get("skillid")
                url = str(inner.get("skillicon") or "")
                if sid is not None and url.startswith(("http://", "https://")):
                    ext = Path(urlparse(url).path).suffix or ".png"
                    dest = self.paths.assets_reference_dir / "spells" / f"{sid}{ext}"
                    desired.append((f"spell:{sid}", url, dest))

        return desired

    async def _sync_icons(
        self,
        client: PoliteGmsClient,
        manifest: dict[str, Any],
        *,
        force: bool = False,
    ) -> tuple[int, int, int, bool]:
        icons_meta: dict[str, dict[str, str]] = manifest["icons"]
        desired = self._collect_desired_icons()
        downloaded = 0
        skipped = 0
        failed = 0
        aborted = False

        for key, url, dest in desired:
            prev_url = (icons_meta.get(key) or {}).get("url")
            url_changed = prev_url is not None and prev_url != url
            needs = force or not dest.exists() or dest.stat().st_size == 0 or url_changed
            if not needs:
                if prev_url is None:
                    icons_meta[key] = {
                        "url": url,
                        "local_path": dest.relative_to(self.paths.root).as_posix(),
                    }
                skipped += 1
                continue
            try:
                changed = await client.download_file(url, dest, overwrite=force or url_changed)
                if changed:
                    downloaded += 1
                icons_meta[key] = {
                    "url": url,
                    "local_path": dest.relative_to(self.paths.root).as_posix(),
                }
            except CircuitBreakerOpenError:
                aborted = True
                break
            except Exception:
                failed += 1

        return downloaded, skipped, failed, aborted
