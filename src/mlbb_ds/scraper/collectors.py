"""Separated Phase 1 collectors: static metadata, daily rank tables, and optional matchups."""

from __future__ import annotations

import asyncio
import copy
import json
import time
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from mlbb_ds.config import RANK_TIERS, TIMEFRAME_DAYS, PacingConfig, ProjectPaths
from mlbb_ds.scraper.client import CircuitBreakerOpenError, PoliteGmsClient
from mlbb_ds.scraper.models import (
    CheckpointState,
    EndpointRegistry,
    EndpointSpec,
    extract_records,
)


def write_json_atomic(path: Path, data: Any) -> None:
    """Write JSON atomically via a sibling temporary file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(f"{path.suffix}.tmp")
    tmp_path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    for attempt in range(5):
        try:
            tmp_path.replace(path)
            return
        except PermissionError:
            if attempt == 4:
                raise
            time.sleep(0.05 * (attempt + 1))


def _positive_int(val: Any) -> int | None:
    if isinstance(val, (int, float)) and int(val) > 0:
        return int(val)
    if isinstance(val, str) and val.isdigit() and int(val) > 0:
        return int(val)
    return None


def extract_hero_id(record: dict[str, Any]) -> int | None:
    """Extract numeric hero_id uniformly across catalog, rank, and detail record shapes."""
    for key in ("hero_id", "heroid", "main_heroid", "main_hero_id"):
        if (hid := _positive_int(record.get(key))) is not None:
            return hid
    for container_key in ("main_hero", "hero"):
        obj = record.get(container_key)
        if isinstance(obj, dict):
            nested = obj.get("data") if isinstance(obj.get("data"), dict) else obj
            for key in ("heroid", "hero_id", "main_heroid", "id"):
                if (hid := _positive_int(nested.get(key))) is not None:
                    return hid
    return _positive_int(record.get("id"))


def _build_gms_payload(
    template: dict[str, Any],
    *,
    page_index: int = 1,
    extra_filters: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    payload = copy.deepcopy(template) if template else {}
    payload.setdefault("pageSize", 150)
    payload["pageIndex"] = page_index
    filters = [copy.deepcopy(f) for f in (payload.get("filters") or []) if isinstance(f, dict)]
    if extra_filters:
        index_by_field = {
            f["field"]: idx for idx, f in enumerate(filters) if isinstance(f.get("field"), str)
        }
        for item in extra_filters:
            field_name = item.get("field")
            if isinstance(field_name, str) and field_name in index_by_field:
                filters[index_by_field[field_name]] = {
                    **filters[index_by_field[field_name]],
                    **item,
                }
            else:
                filters.append(copy.deepcopy(item))
    payload["filters"] = filters
    payload.setdefault("sorts", [])
    payload.setdefault("object", [])
    return payload


async def paginate_gms(
    client: PoliteGmsClient,
    endpoint_name: str,
    spec: EndpointSpec,
    *,
    extra_filters: list[dict[str, Any]] | None = None,
    max_pages: int = 25,
) -> dict[str, Any]:
    """Fetch all pages for a GMS table endpoint and return consolidated raw payload."""
    all_records: list[dict[str, Any]] = []
    raw_pages: list[dict[str, Any]] = []
    page_size = int(spec.payload_template.get("pageSize", 150))

    for page_index in range(1, max_pages + 1):
        payload = _build_gms_payload(
            spec.payload_template,
            page_index=page_index,
            extra_filters=extra_filters,
        )
        raw = await client.post_gms(endpoint_name, spec, payload)
        raw_pages.append(raw)
        records, total = extract_records(raw)
        all_records.extend(records)

        if not records or len(records) < page_size:
            break
        if total is not None and len(all_records) >= total:
            break

    return {
        "endpoint": endpoint_name,
        "url": spec.url,
        "filters": extra_filters or [],
        "fetched_at": datetime.now(UTC).isoformat(),
        "record_count": len(all_records),
        "records": all_records,
        "raw_pages": raw_pages,
    }


def resolve_rank_tiers(registry: EndpointRegistry) -> dict[str, int]:
    """Return dynamic CMS rank tiers if discovered, else fallback constants."""
    if registry.metadata and registry.metadata.ranks:
        return dict(registry.metadata.ranks)
    return dict(RANK_TIERS)


def resolve_days_list(registry: EndpointRegistry) -> tuple[int, ...]:
    """Return dynamic CMS day windows if discovered, else fallback constants."""
    if registry.metadata and registry.metadata.timeframes:
        return tuple(sorted(registry.metadata.timeframes.keys()))
    discovered = sorted(
        int(name.removeprefix("hero_rank_").removesuffix("d"))
        for name in registry.endpoints
        if name.startswith("hero_rank_") and name.endswith("d")
        and name.removeprefix("hero_rank_").removesuffix("d").isdigit()
    )
    if discovered:
        return tuple(discovered)
    return TIMEFRAME_DAYS


class CheckpointStore:
    """Persists completed and failed work keys so interrupted runs resume cleanly."""

    def __init__(self, path: Path, snapshot_date: str, kind: str) -> None:
        self.path = path
        self.state = self._load(snapshot_date, kind)

    def _load(self, snapshot_date: str, kind: str) -> CheckpointState:
        if self.path.exists():
            try:
                loaded = CheckpointState.model_validate(
                    json.loads(self.path.read_text(encoding="utf-8"))
                )
                if loaded.snapshot_date == snapshot_date and loaded.kind == kind:
                    return loaded
            except (OSError, ValueError):
                pass
        return CheckpointState(snapshot_date=snapshot_date, kind=kind)

    def is_done(self, key: str) -> bool:
        return key in self.state.completed_keys

    def mark_done(self, key: str, *, save: bool = True) -> None:
        if key not in self.state.completed_keys:
            self.state.completed_keys.append(key)
        self.state.failed_keys.pop(key, None)
        if save:
            self._save()

    def mark_failed(self, key: str, reason: str, *, save: bool = True) -> None:
        self.state.failed_keys[key] = reason
        if save:
            self._save()

    def save(self) -> None:
        self._save()

    def _save(self) -> None:
        self.state.updated_at = datetime.now(UTC).isoformat()
        write_json_atomic(self.path, self.state.model_dump())


@dataclass(slots=True)
class SyncSummary:
    """Summary metrics emitted by each collector run."""

    kind: str
    completed: int = 0
    skipped: int = 0
    failed: int = 0
    images_downloaded: int = 0
    new_hero_ids: tuple[int, ...] = ()
    aborted_by_circuit_breaker: bool = False
    last_error: str | None = None
    total_records: int = 0
    sample_record_keys: tuple[str, ...] = ()


class StaticCollector:
    """Tier 1 Collector: hero catalog, skills, lore, lanes, and incremental images."""

    def __init__(self, paths: ProjectPaths, pacing: PacingConfig | None = None) -> None:
        self.paths = paths
        self.pacing = pacing or PacingConfig()

    def existing_detail_ids(self) -> set[int]:
        details_dir = self.paths.raw_static_dir / "details"
        if not details_dir.exists():
            return set()
        return {int(p.stem) for p in details_dir.glob("*.json") if p.stem.isdigit()}

    def known_hero_ids(self) -> set[int]:
        """Collect known hero IDs across static details, catalog, and daily rank snapshots."""
        hero_ids = self.existing_detail_ids()
        catalog_path = self.paths.raw_static_dir / "heroes_catalog.json"
        if catalog_path.exists():
            hero_ids.update(_hero_ids_from_file(catalog_path))
        if self.paths.raw_daily_dir.exists():
            for rank_file in self.paths.raw_daily_dir.glob("*/rank_*.json"):
                hero_ids.update(_hero_ids_from_file(rank_file))
        return hero_ids

    async def sync(
        self,
        client: PoliteGmsClient,
        registry: EndpointRegistry,
        *,
        force: bool = False,
        download_images: bool = True,
        only_hero_ids: set[int] | None = None,
        sync_combos: bool = False,
    ) -> SyncSummary:
        summary = SyncSummary(kind="static")
        self.paths.raw_static_dir.mkdir(parents=True, exist_ok=True)
        catalog_path = self.paths.raw_static_dir / "heroes_catalog.json"

        records: list[dict[str, Any]] = []
        should_fetch_catalog = force or not catalog_path.exists() or only_hero_ids
        if "hero_list" in registry.endpoints and should_fetch_catalog:
            catalog_data = await paginate_gms(
                client, "hero_list", registry.endpoints["hero_list"]
            )
            write_json_atomic(catalog_path, catalog_data)
            records = catalog_data["records"]
        elif catalog_path.exists():
            records = json.loads(catalog_path.read_text(encoding="utf-8")).get("records", [])

        catalog_ids = {hid for rec in records if (hid := extract_hero_id(rec)) is not None}
        candidate_ids = set(only_hero_ids) if only_hero_ids else catalog_ids
        existing_ids = self.existing_detail_ids()
        target_ids = sorted(candidate_ids if force else candidate_ids - existing_ids)
        summary.new_hero_ids = tuple(sorted(candidate_ids - existing_ids))

        detail_spec = registry.endpoints.get("hero_detail")
        if detail_spec is not None:
            for hero_id in target_ids:
                detail_file = self.paths.raw_static_dir / "details" / f"{hero_id}.json"
                if detail_file.exists() and not force:
                    summary.skipped += 1
                    continue
                try:
                    raw_detail = await paginate_gms(
                        client,
                        "hero_detail",
                        detail_spec,
                        extra_filters=[{"field": "hero_id", "operator": "eq", "value": hero_id}],
                        max_pages=2,
                    )
                    raw_detail["hero_id"] = hero_id
                    write_json_atomic(detail_file, raw_detail)
                    summary.completed += 1
                except CircuitBreakerOpenError as exc:
                    summary.aborted_by_circuit_breaker = True
                    summary.last_error = str(exc)
                    return summary
                except Exception as exc:
                    summary.failed += 1
                    summary.last_error = str(exc)

        combo_spec = registry.endpoints.get("hero_combos")
        if sync_combos and combo_spec is not None:
            combo_targets = sorted(candidate_ids or self.known_hero_ids())
            for hero_id in combo_targets:
                combo_file = self.paths.raw_static_dir / "combos" / f"{hero_id}.json"
                if combo_file.exists() and not force:
                    continue
                try:
                    raw_combo = await paginate_gms(
                        client,
                        "hero_combos",
                        combo_spec,
                        extra_filters=[{"field": "hero_id", "operator": "eq", "value": hero_id}],
                        max_pages=2,
                    )
                    raw_combo["hero_id"] = hero_id
                    write_json_atomic(combo_file, raw_combo)
                except CircuitBreakerOpenError as exc:
                    summary.aborted_by_circuit_breaker = True
                    summary.last_error = str(exc)
                    return summary
                except Exception as exc:
                    summary.failed += 1
                    summary.last_error = str(exc)

        if download_images:
            img_summary = await ImageSyncCollector(self.paths, self.pacing).sync(
                client, registry, refresh_catalog=False
            )
            summary.images_downloaded = img_summary.images_downloaded

        return summary

class ImageSyncCollector:
    """Diff-only hero image collector: downloads only missing or URL-changed assets."""

    def __init__(self, paths: ProjectPaths, pacing: PacingConfig | None = None) -> None:
        self.paths = paths
        self.pacing = pacing or PacingConfig()

    def _load_manifest(self) -> dict[str, dict[str, str]]:
        manifest_file = self.paths.image_manifest_file
        if not manifest_file.exists():
            return {}
        try:
            raw = json.loads(manifest_file.read_text(encoding="utf-8"))
            if isinstance(raw, dict) and isinstance(raw.get("assets"), dict):
                return dict(raw["assets"])
            if isinstance(raw, dict):
                return dict(raw)
        except (OSError, ValueError):
            pass
        return {}

    def _save_manifest(self, assets: dict[str, dict[str, str]]) -> None:
        write_json_atomic(
            self.paths.image_manifest_file,
            {"updated_at": datetime.now(UTC).isoformat(), "assets": assets},
        )

    async def sync(
        self,
        client: PoliteGmsClient,
        registry: EndpointRegistry,
        *,
        force: bool = False,
        refresh_catalog: bool = True,
    ) -> SyncSummary:
        summary = SyncSummary(kind="images")
        self.paths.raw_static_dir.mkdir(parents=True, exist_ok=True)
        catalog_path = self.paths.raw_static_dir / "heroes_catalog.json"

        catalog_records: list[dict[str, Any]] = []
        if refresh_catalog and "hero_list" in registry.endpoints:
            catalog_data = await paginate_gms(
                client, "hero_list", registry.endpoints["hero_list"]
            )
            write_json_atomic(catalog_path, catalog_data)
            catalog_records = catalog_data["records"]
        elif catalog_path.exists():
            catalog_records = json.loads(catalog_path.read_text(encoding="utf-8")).get(
                "records", []
            )

        manifest = self._load_manifest()

        # Check lightweight rank table too if refreshing, to detect revamped head icons.
        changed_hero_ids: set[int] = set()
        if refresh_catalog and "hero_detail" in registry.endpoints:
            known_details = StaticCollector(self.paths, self.pacing).existing_detail_ids()
            for rec in catalog_records:
                hid = extract_hero_id(rec)
                if hid is None:
                    continue
                if hid not in known_details:
                    changed_hero_ids.add(hid)
                    continue
                for asset_kind, url in _extract_image_urls(rec):
                    prev = manifest.get(f"{hid}:{asset_kind}", {})
                    if prev.get("url") and prev.get("url") != url:
                        changed_hero_ids.add(hid)

            if changed_hero_ids:
                await StaticCollector(self.paths, self.pacing).sync(
                    client,
                    registry,
                    force=True,
                    download_images=False,
                    only_hero_ids=changed_hero_ids,
                )

        # Gather all image URLs from catalog + local details.
        all_sources: list[tuple[int, dict[str, Any]]] = []
        for rec in catalog_records:
            if (hid := extract_hero_id(rec)) is not None:
                all_sources.append((hid, rec))

        details_dir = self.paths.raw_static_dir / "details"
        if details_dir.exists():
            for path in sorted(details_dir.glob("*.json")):
                if not path.stem.isdigit():
                    continue
                hid = int(path.stem)
                payload = json.loads(path.read_text(encoding="utf-8"))
                for rec in payload.get("records", []):
                    all_sources.append((hid, rec))

        # Prefer detail records over catalog records when both provide the same kind.
        desired: dict[tuple[int, str], str] = {}
        for hid, rec in all_sources:
            for asset_kind, url in _extract_image_urls(rec):
                desired[(hid, asset_kind)] = url

        pending_downloads: list[tuple[str, str, Path, bool]] = []
        for (hid, asset_kind), url in sorted(desired.items()):
            key = f"{hid}:{asset_kind}"
            ext = Path(urlparse(url).path).suffix or ".png"
            dest = self.paths.assets_heroes_dir / str(hid) / f"{asset_kind}{ext}"
            prev_url = manifest.get(key, {}).get("url")
            url_changed = prev_url is not None and prev_url != url
            needs_download = (
                force or not dest.exists() or dest.stat().st_size == 0 or url_changed
            )
            if not needs_download:
                if prev_url is None:
                    manifest[key] = {
                        "url": url,
                        "local_path": dest.relative_to(self.paths.root).as_posix(),
                    }
                summary.skipped += 1
                continue
            pending_downloads.append((key, url, dest, force or url_changed))

        async def _fetch_one(key: str, url: str, dest: Path, overwrite: bool) -> None:
            if summary.aborted_by_circuit_breaker:
                return
            try:
                changed_on_disk = await client.download_file(url, dest, overwrite=overwrite)
                if changed_on_disk:
                    summary.images_downloaded += 1
                summary.completed += 1
                manifest[key] = {
                    "url": url,
                    "local_path": dest.relative_to(self.paths.root).as_posix(),
                }
            except CircuitBreakerOpenError:
                summary.aborted_by_circuit_breaker = True
            except Exception as exc:
                summary.last_error = str(exc)
                summary.failed += 1

        for idx in range(0, len(pending_downloads), 40):
            if summary.aborted_by_circuit_breaker:
                break
            batch = pending_downloads[idx : idx + 40]
            await asyncio.gather(*(_fetch_one(*item) for item in batch))
            self._save_manifest(manifest)

        self._save_manifest(manifest)
        summary.total_records = len(desired)
        return summary


def _extract_image_urls(record: dict[str, Any]) -> list[tuple[str, str]]:
    """Extract official hero image URLs (head icon, portrait, painting/banner) from a record."""
    urls: list[tuple[str, str]] = []
    hero_obj = record.get("hero")
    nested = (
        hero_obj.get("data")
        if isinstance(hero_obj, dict) and isinstance(hero_obj.get("data"), dict)
        else hero_obj
    )
    candidates = [record] + ([nested] if isinstance(nested, dict) else [])

    for obj in candidates:
        for field_name, asset_kind in (
            ("head", "head"),
            ("head_big", "head_big"),
            ("smallmap", "smallmap"),
            ("painting", "portrait"),
            ("squarehead", "squarehead"),
            ("squarehead_big", "squarehead_big"),
            ("squareheadbig", "squarehead_big"),
        ):
            val = obj.get(field_name)
            if isinstance(val, str) and val.startswith(("http://", "https://")):
                urls.append((asset_kind, val))
    return urls


class RankTableCollector:
    """Tier 2 Collector: lightweight daily sync of the official hero rank table."""

    def __init__(self, paths: ProjectPaths, pacing: PacingConfig | None = None) -> None:
        self.paths = paths
        self.pacing = pacing or PacingConfig()

    async def sync(
        self,
        client: PoliteGmsClient,
        registry: EndpointRegistry,
        *,
        ranks: tuple[str, ...] | None = None,
        days_list: tuple[int, ...] | None = None,
        snapshot_date: str | None = None,
        overwrite_latest: bool = True,
        force: bool = False,
    ) -> tuple[SyncSummary, set[int]]:
        rank_map = resolve_rank_tiers(registry)
        resolved_ranks = ranks if ranks is not None else tuple(rank_map.keys())
        resolved_days = days_list if days_list is not None else resolve_days_list(registry)

        actual_date = snapshot_date or date.today().isoformat()
        folder_name = "latest" if (snapshot_date is None and overwrite_latest) else actual_date
        day_dir = self.paths.raw_daily_dir / folder_name
        day_dir.mkdir(parents=True, exist_ok=True)
        checkpoint = CheckpointStore(day_dir / "checkpoint.json", actual_date, "daily_ranks")
        summary = SyncSummary(kind="daily_ranks")
        discovered_hero_ids: set[int] = set()

        base_rank_spec = registry.endpoints.get("hero_rank")
        if base_rank_spec is None and not any(
            f"hero_rank_{d}d" in registry.endpoints for d in resolved_days
        ):
            raise RuntimeError(
                "Missing 'hero_rank' endpoint. "
                "Run `mlbb-ds discover` or configure `config/endpoints.override.json`."
            )

        filter_mode_by_endpoint: dict[str, str] = {}

        for rank_name in resolved_ranks:
            if rank_name not in rank_map:
                raise ValueError(f"Unsupported rank '{rank_name}'. Valid: {list(rank_map)}")
            rank_code = rank_map[rank_name]

            for days in resolved_days:
                key = f"{rank_name}:{days}d"
                out_file = day_dir / f"rank_{rank_name}_{days}d.json"
                if not force and checkpoint.is_done(key) and out_file.exists():
                    summary.skipped += 1
                    discovered_hero_ids.update(_hero_ids_from_file(out_file))
                    continue

                day_endpoint_name = f"hero_rank_{days}d"
                if day_endpoint_name in registry.endpoints:
                    endpoint_name = day_endpoint_name
                    rank_spec = registry.endpoints[day_endpoint_name]
                    default_include_days = False
                elif base_rank_spec is not None:
                    endpoint_name = "hero_rank"
                    rank_spec = base_rank_spec
                    default_include_days = True
                else:
                    summary.failed += 1
                    summary.last_error = f"Missing '{day_endpoint_name}' endpoint."
                    continue

                active_mode = filter_mode_by_endpoint.get(
                    endpoint_name,
                    "template" if default_include_days else "no_days",
                )
                filters = self._build_rank_filters(
                    rank_spec, rank_code=rank_code, days=days, mode=active_mode
                )
                try:
                    data = await paginate_gms(
                        client, endpoint_name, rank_spec, extra_filters=filters
                    )
                    if not data["records"] and endpoint_name not in filter_mode_by_endpoint:
                        probed = await self._probe_filter_mode(
                            client,
                            rank_spec,
                            rank_name,
                            days,
                            rank_map=rank_map,
                            endpoint_name=endpoint_name,
                            prefer_no_days=not default_include_days,
                        )
                        filter_mode_by_endpoint[endpoint_name] = probed
                        if probed != active_mode:
                            filters = self._build_rank_filters(
                                rank_spec, rank_code=rank_code, days=days, mode=probed
                            )
                            data = await paginate_gms(
                                client, endpoint_name, rank_spec, extra_filters=filters
                            )
                    elif data["records"] and endpoint_name not in filter_mode_by_endpoint:
                        filter_mode_by_endpoint[endpoint_name] = active_mode

                    data["rank"] = rank_name
                    data["rank_code"] = rank_code
                    data["days"] = days
                    data["snapshot_date"] = actual_date
                    write_json_atomic(out_file, data)
                    checkpoint.mark_done(key)
                    summary.completed += 1
                    records = data["records"]
                    summary.total_records += len(records)
                    if (
                        records
                        and not summary.sample_record_keys
                        and isinstance(records[0], dict)
                    ):
                        summary.sample_record_keys = tuple(sorted(records[0].keys())[:15])
                    for rec in records:
                        if (hid := extract_hero_id(rec)) is not None:
                            discovered_hero_ids.add(hid)
                except CircuitBreakerOpenError:
                    summary.aborted_by_circuit_breaker = True
                    return summary, discovered_hero_ids
                except Exception as exc:
                    checkpoint.mark_failed(key, str(exc))
                    summary.last_error = str(exc)
                    summary.failed += 1

            if self.pacing.batch_pause_sec > 0:
                await asyncio.sleep(self.pacing.batch_pause_sec)

        return summary, discovered_hero_ids

    @staticmethod
    def _build_rank_filters(
        spec: EndpointSpec,
        *,
        rank_code: int,
        days: int,
        mode: str,
    ) -> list[dict[str, Any]]:
        if mode == "none":
            return []

        template_filters = [
            f for f in (spec.payload_template.get("filters") or []) if isinstance(f, dict)
        ]
        by_field = {f.get("field"): f for f in template_filters if f.get("field")}

        use_str = mode in ("str", "no_days_str") or (
            "bigrank" in by_field and isinstance(by_field["bigrank"].get("value"), str)
        )
        rank_val: int | str = str(rank_code) if use_str else rank_code
        days_val: int | str = str(days) if use_str else days

        filters: list[dict[str, Any]] = [
            {"field": "bigrank", "operator": "eq", "value": rank_val},
        ]
        if mode not in ("no_days", "no_days_str"):
            filters.append({"field": "days", "operator": "eq", "value": days_val})
        if mode == "match_type_0":
            filters.append({"field": "match_type", "operator": "eq", "value": 0})
        elif mode == "match_type_1":
            filters.append({"field": "match_type", "operator": "eq", "value": 1})
        elif mode in ("template", "no_days", "no_days_str") and "match_type" in by_field:
            filters.append(copy.deepcopy(by_field["match_type"]))
        return filters

    async def _probe_filter_mode(
        self,
        client: PoliteGmsClient,
        spec: EndpointSpec,
        sample_rank: str,
        sample_days: int,
        *,
        rank_map: dict[str, int] | None = None,
        endpoint_name: str = "hero_rank",
        prefer_no_days: bool = False,
    ) -> str:
        """Auto-detect which rank filter shape returns records on the live endpoint."""
        rank_code = (rank_map or RANK_TIERS).get(sample_rank, 101)
        modes = (
            ("no_days", "no_days_str", "template", "match_type_0", "match_type_1", "str", "none")
            if prefer_no_days
            else (
                "template",
                "match_type_0",
                "match_type_1",
                "str",
                "no_days",
                "no_days_str",
                "none",
            )
        )
        for mode in modes:
            filters = self._build_rank_filters(
                spec, rank_code=rank_code, days=sample_days, mode=mode
            )
            payload = _build_gms_payload(spec.payload_template, page_index=1, extra_filters=filters)
            payload["pageSize"] = min(int(payload.get("pageSize", 20)), 20)
            try:
                raw = await client.post_gms(endpoint_name, spec, payload)
            except CircuitBreakerOpenError:
                raise
            except Exception:
                continue
            records, _ = extract_records(raw)
            if records:
                return mode
        return "no_days" if prefer_no_days else "template"


class MatchupCollector:
    """Tier 3 Collector: optional/on-demand per-hero counter and synergy refresh."""

    def __init__(self, paths: ProjectPaths, pacing: PacingConfig | None = None) -> None:
        self.paths = paths
        self.pacing = pacing or PacingConfig()

    async def sync(
        self,
        client: PoliteGmsClient,
        registry: EndpointRegistry,
        hero_ids: list[int],
        *,
        ranks: tuple[str, ...] = ("glory",),
        days_list: tuple[int, ...] = (7,),
        snapshot_date: str | None = None,
        overwrite_latest: bool = True,
        types: tuple[str, ...] = ("counter", "synergy"),
        force: bool = False,
    ) -> SyncSummary:
        actual_date = snapshot_date or date.today().isoformat()
        folder_name = "latest" if (snapshot_date is None and overwrite_latest) else actual_date
        matchup_dir = self.paths.raw_matchups_dir / folder_name
        matchup_dir.mkdir(parents=True, exist_ok=True)
        checkpoint = CheckpointStore(matchup_dir / "checkpoint.json", actual_date, "matchups")
        summary = SyncSummary(kind="matchups")
        rank_map = resolve_rank_tiers(registry)

        type_to_ep = {"counter": "hero_counter", "synergy": "hero_synergy"}
        desired_eps = [type_to_ep[t] for t in types if t in type_to_ep]
        endpoint_specs = [
            (name, registry.endpoints[name])
            for name in desired_eps
            if name in registry.endpoints
        ]
        if not endpoint_specs and "hero_detail" in registry.endpoints:
            endpoint_specs = [("hero_detail", registry.endpoints["hero_detail"])]
        if not endpoint_specs:
            available = ", ".join(sorted(registry.endpoints)) or "none"
            raise RuntimeError(
                "Missing 'hero_counter'/'hero_synergy'/'hero_detail' endpoints "
                f"(discovered: {available}). "
                "Run `mlbb-ds discover` or configure overrides."
            )

        for rank_name in ranks:
            if rank_name not in rank_map:
                raise ValueError(f"Unsupported rank '{rank_name}'. Valid: {list(rank_map)}")

        pending_tasks: list[
            tuple[str, Path, str, EndpointSpec, list[dict[str, Any]], int, str, int]
        ] = []

        for rank_name in ranks:
            rank_code = rank_map[rank_name]
            for days in days_list:
                day_rank_spec = registry.endpoints.get(f"hero_rank_{days}d")
                for hero_id in sorted(hero_ids):
                    for endpoint_name, spec in endpoint_specs:
                        key = f"{endpoint_name}:{rank_name}:{days}d:{hero_id}"
                        filename = f"{endpoint_name}_{rank_name}_{days}d_{hero_id}.json"
                        out_file = matchup_dir / filename
                        if not force and checkpoint.is_done(key) and out_file.exists():
                            summary.skipped += 1
                            continue

                        hero_field = "hero_id" if endpoint_name == "hero_detail" else "main_heroid"
                        if (
                            endpoint_name in ("hero_counter", "hero_synergy")
                            and day_rank_spec is not None
                        ):
                            active_spec = EndpointSpec(
                                url=day_rank_spec.url,
                                method=spec.method,
                                headers=spec.headers or day_rank_spec.headers,
                                payload_template=spec.payload_template,
                            )
                            filters = [
                                {"field": hero_field, "operator": "eq", "value": hero_id},
                                {"field": "bigrank", "operator": "eq", "value": str(rank_code)},
                                {
                                    "field": "match_type",
                                    "operator": "eq",
                                    "value": 1 if endpoint_name == "hero_synergy" else 0,
                                },
                            ]
                        else:
                            active_spec = spec
                            filters = [
                                {"field": hero_field, "operator": "eq", "value": hero_id},
                                {"field": "bigrank", "operator": "eq", "value": rank_code},
                                {"field": "days", "operator": "eq", "value": days},
                            ]
                        pending_tasks.append(
                            (
                                key,
                                out_file,
                                endpoint_name,
                                active_spec,
                                filters,
                                hero_id,
                                rank_name,
                                days,
                            )
                        )

        sem = asyncio.Semaphore(max(1, self.pacing.max_concurrency))
        batch_size = max(10, self.pacing.max_concurrency * 5)

        async def _fetch_one(
            task: tuple[str, Path, str, EndpointSpec, list[dict[str, Any]], int, str, int],
        ) -> bool:
            key, out_file, endpoint_name, active_spec, filters, hero_id, rank_name, days = task
            if summary.aborted_by_circuit_breaker:
                return False
            async with sem:
                if summary.aborted_by_circuit_breaker:
                    return False
                try:
                    data = await paginate_gms(
                        client,
                        endpoint_name,
                        active_spec,
                        extra_filters=filters,
                        max_pages=3,
                    )
                    data["hero_id"] = hero_id
                    data["rank"] = rank_name
                    data["days"] = days
                    data["snapshot_date"] = actual_date
                    write_json_atomic(out_file, data)
                    checkpoint.mark_done(key, save=False)
                    summary.completed += 1
                    return True
                except CircuitBreakerOpenError as exc:
                    summary.aborted_by_circuit_breaker = True
                    summary.last_error = str(exc)
                    return False
                except Exception as exc:
                    checkpoint.mark_failed(key, str(exc), save=False)
                    summary.last_error = str(exc)
                    summary.failed += 1
                    return True

        for idx in range(0, len(pending_tasks), batch_size):
            batch = pending_tasks[idx : idx + batch_size]
            results = await asyncio.gather(*(_fetch_one(task) for task in batch))
            if any(results):
                checkpoint.save()
            if summary.aborted_by_circuit_breaker:
                return summary

        return summary


def _hero_ids_from_file(path: Path) -> set[int]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return {
            hid
            for rec in data.get("records", [])
            if (hid := extract_hero_id(rec)) is not None
        }
    except (OSError, ValueError):
        return set()
