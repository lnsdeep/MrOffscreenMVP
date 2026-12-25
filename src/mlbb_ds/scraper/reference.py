"""2-source reference collector: Official Moonton CDN/GMS + Fandom Wiki API."""

from __future__ import annotations

import asyncio
import hashlib
import json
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
    skipped: int = 0
    failed: int = 0
    icons_downloaded: int = 0
    patches_found: int = 0
    recommendmasterplan_found: int = 0
    recommendmasterplan_heroes: tuple[int, ...] = ()
    aborted_by_circuit_breaker: bool = False
    last_error: str | None = None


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
