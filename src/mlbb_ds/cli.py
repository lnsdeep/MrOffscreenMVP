"""Typer CLI for MLBB official discovery, collection, dataset export, and draft analytics."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Annotated

import typer
from rich.console import Console
from rich.table import Table

from mlbb_ds.analytics.draft_engine import DraftEngine
from mlbb_ds.analytics.matchup_model import (
    DEFAULT_CV_FOLDS,
    DEFAULT_MATCHUP_DAYS,
    DEFAULT_MATCHUP_RANKS,
    DEFAULT_MIN_APPEARANCE_RATE,
    DEFAULT_SUBHERO_DAYS,
    DEFAULT_SUBHERO_RANKS,
    MAX_MATCHUP_LIFT,
    MatchupTrainingConfig,
    build_matchup_matrices,
)
from mlbb_ds.analytics.tier_list import build_tier_lists
from mlbb_ds.analytics.web_export import WebExportReport, export_web_bundle
from mlbb_ds.config import PacingConfig, ProjectPaths
from mlbb_ds.dataset.builder import DatasetBuilder
from mlbb_ds.scraper.client import PoliteGmsClient
from mlbb_ds.scraper.collectors import (
    ImageSyncCollector,
    MatchupCollector,
    RankTableCollector,
    StaticCollector,
)
from mlbb_ds.scraper.discovery import EndpointDiscovery
from mlbb_ds.scraper.reference import ReferenceCollector

app = typer.Typer(
    name="mlbb-ds",
    help="Official MLBB data collection, auto-evolving datasets, and draft analytics pipeline.",
    no_args_is_help=True,
)
console = Console()

RootOpt = Annotated[
    Path | None,
    typer.Option("--root", help="Repository root directory."),
]


def _resolve_paths(root: Path | None) -> ProjectPaths:
    return ProjectPaths(root=root or Path.cwd())


def _parse_csv_list(raw: str) -> tuple[str, ...]:
    return tuple(part.strip() for part in raw.split(",") if part.strip())


def _parse_days_list(raw: str) -> tuple[int, ...]:
    return tuple(int(part.strip()) for part in raw.split(",") if part.strip())


async def _make_stale_refresher(discovery: EndpointDiscovery):
    async def _refresh(endpoint_name: str):
        registry = await discovery.resolve(force_refresh=True)
        return registry.endpoints.get(endpoint_name)

    return _refresh


@app.command()
def discover(
    force: Annotated[
        bool,
        typer.Option("--force", help="Ignore cached endpoints and rediscover."),
    ] = False,
    use_browser: Annotated[
        bool,
        typer.Option(
            "--use-browser",
            help="Use headless Playwright XHR capture instead of CMS/JS discovery.",
        ),
    ] = False,
    require: Annotated[
        str,
        typer.Option(
            "--require",
            help="Comma-separated endpoint names that must be discovered (exits 1 if missing).",
        ),
    ] = "",
    verify: Annotated[
        bool,
        typer.Option(
            "--verify",
            help="Verify required/hero_rank endpoints return live records (exits 1 on failure).",
        ),
    ] = False,
    root: RootOpt = None,
) -> None:
    """Discover and cache official Moonton GMS endpoints and live CMS metadata."""
    paths = _resolve_paths(root)
    discovery = EndpointDiscovery(paths)
    registry = asyncio.run(discovery.resolve(force_refresh=force, use_browser=use_browser))

    if not registry.endpoints:
        console.print(
            "[yellow]No GMS endpoints auto-discovered. "
            "Try `mlbb-ds discover --use-browser` or populate "
            "`config/endpoints.override.json`.[/yellow]"
        )
        raise typer.Exit(code=1)

    table = Table(title=f"Discovered Official Endpoints ({registry.source})")
    table.add_column("Name", style="cyan")
    table.add_column("Method")
    table.add_column("URL")
    for name, spec in sorted(registry.endpoints.items()):
        table.add_row(name, spec.method, spec.url)
    console.print(table)

    if registry.metadata:
        meta = registry.metadata
        console.print(
            f"CMS Metadata — ranks={list(meta.ranks.keys())}, "
            f"days={list(meta.timeframes.keys())}, "
            f"season_start={meta.season_start_iso or 'unknown'}"
        )

    required = _parse_csv_list(require)
    missing = [name for name in required if name not in registry.endpoints]
    if missing:
        console.print(f"[yellow]Missing required endpoint(s): {', '.join(missing)}[/yellow]")
        raise typer.Exit(code=1)

    if verify:
        targets = required or (("hero_rank",) if "hero_rank" in registry.endpoints else ())
        for name in targets:
            ok, msg = asyncio.run(discovery.verify_endpoint(name, registry.endpoints[name]))
            if ok:
                console.print(f"[green]{msg}[/green]")
            else:
                console.print(f"[red]Verification failed: {msg}[/red]")
                raise typer.Exit(code=1)


@app.command("sync-static")
def sync_static(
    force: Annotated[
        bool,
        typer.Option("--force", help="Re-fetch all hero details (e.g. after revamp or season)."),
    ] = False,
    images: Annotated[
        bool,
        typer.Option("--images/--no-images", help="Run diff-only hero image sync too."),
    ] = False,
    combos: Annotated[
        bool,
        typer.Option("--combos/--no-combos", help="Also fetch official skill combo tips."),
    ] = False,
    root: RootOpt = None,
) -> None:
    """Manual/Seasonal Sync: Hero catalog, skills, lore, lanes, relations, and combos."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)

    async def _run() -> None:
        registry = await discovery.resolve()
        refresher = await _make_stale_refresher(discovery)
        async with PoliteGmsClient(PacingConfig(), on_stale_endpoint=refresher) as client:
            summary = await StaticCollector(paths).sync(
                client,
                registry,
                force=force,
                download_images=images,
                sync_combos=combos,
            )
            console.print(
                f"[green]Static sync done[/green] — completed={summary.completed}, "
                f"skipped={summary.skipped}, failed={summary.failed}, "
                f"images_downloaded={summary.images_downloaded}"
            )
            if summary.last_error:
                console.print(f"[red]Last static sync error: {summary.last_error}[/red]")
            if summary.aborted_by_circuit_breaker:
                console.print("[red]Circuit breaker tripped; static sync aborted.[/red]")
                raise typer.Exit(code=2)

    asyncio.run(_run())


@app.command("sync-images")
def sync_images(
    force: Annotated[
        bool,
        typer.Option("--force", help="Re-download all hero images regardless of manifest."),
    ] = False,
    refresh_catalog: Annotated[
        bool,
        typer.Option(
            "--refresh-catalog/--no-refresh-catalog",
            help="Check live hero catalog for new heroes or revamped image URLs first.",
        ),
    ] = True,
    root: RootOpt = None,
) -> None:
    """Diff-only Hero Image Sync: downloads only new or URL-changed assets into assets/heroes/."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)

    async def _run() -> None:
        registry = await discovery.resolve()
        refresher = await _make_stale_refresher(discovery)
        async with PoliteGmsClient(PacingConfig(), on_stale_endpoint=refresher) as client:
            summary = await ImageSyncCollector(paths).sync(
                client,
                registry,
                force=force,
                refresh_catalog=refresh_catalog,
            )
            console.print(
                f"[green]Image sync done[/green] — downloaded={summary.images_downloaded}, "
                f"skipped={summary.skipped}, failed={summary.failed}, "
                f"tracked_assets={summary.total_records}"
            )
            if summary.aborted_by_circuit_breaker:
                raise typer.Exit(code=2)

    asyncio.run(_run())


@app.command("sync-reference")
def sync_reference(
    third_party: Annotated[
        bool,
        typer.Option(
            "--third-party/--no-third-party",
            help="Fetch Fandom API gap-fillers (gold costs, spell cooldowns, 26 emblem talents).",
        ),
    ] = True,
    builds: Annotated[
        bool,
        typer.Option(
            "--builds/--no-builds",
            help="Fetch hero core builds (WR%/Pick%) from mlbbcore.com (1 GET).",
        ),
    ] = True,
    full_builds: Annotated[
        bool,
        typer.Option(
            "--full-builds/--no-full-builds",
            help="Fetch full 6-item + flexItems builds from mlbbhub.com (polite HTML/RSC).",
        ),
    ] = True,
    icons: Annotated[
        bool,
        typer.Option(
            "--icons/--no-icons",
            help="Diff-sync official equip, emblem, and spell icons to assets/reference/.",
        ),
    ] = True,
    force: Annotated[
        bool,
        typer.Option(
            "--force",
            help="Bypass revision/SHA/icon manifest skips and re-fetch all reference sources.",
        ),
    ] = False,
    root: RootOpt = None,
) -> None:
    """Wednesday Sync: Official equip/emblem/spell/patch JSONs + Fandom API gap-fillers."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)

    async def _run() -> None:
        registry = await discovery.resolve()
        refresher = await _make_stale_refresher(discovery)
        async with PoliteGmsClient(PacingConfig(), on_stale_endpoint=refresher) as client:
            summary = await ReferenceCollector(paths).sync(
                client,
                registry,
                include_third_party=third_party,
                include_builds=builds,
                include_full_builds=full_builds,
                download_icons=icons,
                force=force,
            )
            console.print(
                f"[green]Reference sync done[/green] — "
                f"official_fetched={summary.official_fetched}, "
                f"third_party_fetched={summary.third_party_fetched}, "
                f"builds_fetched={summary.builds_fetched} "
                f"(heroes={summary.builds_heroes}), "
                f"full_builds_fetched={summary.full_builds_fetched} "
                f"(heroes={summary.full_builds_heroes}), skipped={summary.skipped}, "
                f"failed={summary.failed}, icons_downloaded={summary.icons_downloaded}, "
                f"patches={summary.patches_found}"
            )
            if summary.recommendmasterplan_found > 0:
                console.print(
                    f"[yellow]Alert: Moonton recommendmasterplan populated for "
                    f"{summary.recommendmasterplan_found} hero(es): "
                    f"{list(summary.recommendmasterplan_heroes[:10])}[/yellow]"
                )
            if summary.last_error:
                console.print(f"[red]Last reference sync error: {summary.last_error}[/red]")
            if summary.aborted_by_circuit_breaker:
                console.print("[red]Circuit breaker tripped; reference sync aborted.[/red]")
                raise typer.Exit(code=2)

    asyncio.run(_run())


@app.command("sync-ranks")
def sync_ranks(
    ranks: Annotated[
        str,
        typer.Option("--ranks", help="Comma-separated rank tiers (default: all discovered ranks)."),
    ] = "",
    days: Annotated[
        str,
        typer.Option("--days", help="Comma-separated day windows (default: all discovered)."),
    ] = "",
    snapshot_date: Annotated[
        str | None,
        typer.Option("--date", help="Archive under YYYY-MM-DD instead of overwriting latest/."),
    ] = None,
    archive: Annotated[
        bool,
        typer.Option("--archive", help="Store under today's YYYY-MM-DD folder instead of latest/."),
    ] = False,
    auto_static: Annotated[
        bool,
        typer.Option(
            "--auto-static/--no-auto-static",
            help="Automatically fetch static details only if brand-new hero IDs appear.",
        ),
    ] = False,
    static_images: Annotated[
        bool,
        typer.Option(
            "--static-images/--no-static-images",
            help="Download image binaries when auto-static triggers.",
        ),
    ] = False,
    static_combos: Annotated[
        bool,
        typer.Option(
            "--static-combos/--no-static-combos",
            help="Fetch official skill combos when auto-static triggers.",
        ),
    ] = True,
    force: Annotated[
        bool,
        typer.Option(
            "--force",
            help="Bypass same-day checkpoint and re-fetch all requested rank slices.",
        ),
    ] = False,
    root: RootOpt = None,
) -> None:
    """Daily Sync: Lightweight scrape of official hero rank tables (overwrites latest/)."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)
    rank_tuple = _parse_csv_list(ranks) if ranks.strip() else None
    days_tuple = _parse_days_list(days) if days.strip() else None

    async def _run() -> None:
        registry = await discovery.resolve()
        refresher = await _make_stale_refresher(discovery)
        async with PoliteGmsClient(PacingConfig(), on_stale_endpoint=refresher) as client:
            summary, discovered_ids = await RankTableCollector(paths).sync(
                client,
                registry,
                ranks=rank_tuple,
                days_list=days_tuple,
                snapshot_date=snapshot_date,
                overwrite_latest=not archive,
                force=force,
            )
            console.print(
                f"[green]Rank table sync done[/green] — completed={summary.completed}, "
                f"skipped={summary.skipped}, failed={summary.failed}, "
                f"records={summary.total_records}, heroes={len(discovered_ids)}, "
                f"requests={client.request_count}"
            )
            if summary.sample_record_keys:
                console.print(f"Sample record keys: {list(summary.sample_record_keys)}")
            if summary.last_error:
                console.print(f"[red]Last rank sync error: {summary.last_error}[/red]")
            if summary.aborted_by_circuit_breaker:
                console.print("[red]Circuit breaker tripped; partial snapshot saved safely.[/red]")
                raise typer.Exit(code=2)
            if not discovered_ids:
                console.print(
                    "[red]Rank table sync returned 0 hero IDs. "
                    "Re-run `mlbb-ds discover --force --verify`.[/red]"
                )
                raise typer.Exit(code=1)

            if auto_static and discovered_ids:
                static = StaticCollector(paths)
                new_ids = discovered_ids - static.existing_detail_ids()
                if new_ids:
                    console.print(
                        f"[cyan]Detected {len(new_ids)} new hero(es); "
                        "syncing static details...[/cyan]"
                    )
                    st_summary = await static.sync(
                        client,
                        registry,
                        only_hero_ids=new_ids,
                        download_images=static_images,
                        sync_combos=static_combos,
                    )
                    console.print(
                        f"[green]New hero static sync[/green] — completed={st_summary.completed}, "
                        f"failed={st_summary.failed}, images={st_summary.images_downloaded}"
                    )
                    if st_summary.last_error:
                        console.print(
                            f"[red]Last auto-static sync error: {st_summary.last_error}[/red]"
                        )
                    if st_summary.aborted_by_circuit_breaker:
                        console.print("[red]Circuit breaker tripped during auto-static sync.[/red]")
                        raise typer.Exit(code=2)

    asyncio.run(_run())


@app.command("sync-matchups")
def sync_matchups(
    ranks: Annotated[
        str,
        typer.Option("--ranks", help="Comma-separated rank tiers to query."),
    ] = "glory",
    days: Annotated[
        str,
        typer.Option("--days", help="Comma-separated day windows to query."),
    ] = "7",
    types: Annotated[
        str,
        typer.Option("--types", help="Comma-separated matchup types: counter,synergy."),
    ] = "counter,synergy",
    snapshot_date: Annotated[
        str | None,
        typer.Option("--date", help="Archive under YYYY-MM-DD instead of overwriting latest/."),
    ] = None,
    archive: Annotated[
        bool,
        typer.Option("--archive", help="Store under today's YYYY-MM-DD folder instead of latest/."),
    ] = False,
    force: Annotated[
        bool,
        typer.Option(
            "--force",
            help="Bypass same-day checkpoint and re-fetch all requested matchups.",
        ),
    ] = False,
    root: RootOpt = None,
) -> None:
    """Manual/Seasonal Sync: Deep per-hero counters (match_type=0) & synergies (match_type=1)."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)
    rank_tuple = _parse_csv_list(ranks)
    days_tuple = _parse_days_list(days)
    type_tuple = _parse_csv_list(types)

    async def _run() -> None:
        registry = await discovery.resolve()
        hero_ids = sorted(StaticCollector(paths).known_hero_ids())
        if not hero_ids:
            console.print(
                "[yellow]No hero IDs cached yet. "
                "Run `mlbb-ds sync-ranks` or `sync-static` first.[/yellow]"
            )
            raise typer.Exit(code=1)

        refresher = await _make_stale_refresher(discovery)
        async with PoliteGmsClient(PacingConfig(), on_stale_endpoint=refresher) as client:
            summary = await MatchupCollector(paths).sync(
                client,
                registry,
                hero_ids=hero_ids,
                ranks=rank_tuple,
                days_list=days_tuple,
                snapshot_date=snapshot_date,
                overwrite_latest=not archive,
                types=type_tuple,
                force=force,
            )
            console.print(
                f"[green]Matchup sync done[/green] — completed={summary.completed}, "
                f"skipped={summary.skipped}, failed={summary.failed}"
            )
            if summary.last_error:
                console.print(f"[red]Last matchup sync error: {summary.last_error}[/red]")
            if summary.aborted_by_circuit_breaker:
                console.print(
                    "[red]Circuit breaker tripped; checkpoint preserved for resume.[/red]"
                )
                raise typer.Exit(code=2)

    asyncio.run(_run())


@app.command()
def build(
    include_history: Annotated[
        bool,
        typer.Option("--include-history", help="Include dated folders even when latest/ exists."),
    ] = False,
    root: RootOpt = None,
) -> None:
    """Build normalized Parquet, CSV, and meta.json datasets atomically."""
    paths = _resolve_paths(root)
    report = DatasetBuilder(paths).build(include_history=include_history)

    table = Table(title="Processed Datasets (data/processed/)")
    table.add_column("Table", style="cyan")
    table.add_column("Rows", justify="right")
    for name, count in sorted(report.table_rows.items()):
        table.add_row(name, str(count))
    console.print(table)


def _print_web_export_table(report: WebExportReport) -> None:
    table = Table(title="Compact Web Bundle (data/web/)")
    table.add_column("File", style="cyan")
    table.add_column("Rows", justify="right")
    table.add_column("Raw Bytes", justify="right")
    table.add_column("Gzip Bytes", justify="right")
    for fname in (
        "manifest.min.json",
        "heroes.min.json",
        "tier_lists.min.json",
        "matrices.min.json",
        "hero_details.min.json",
        "hero_builds.min.json",
    ):
        stat = report.file_stats.get(fname)
        if not stat:
            continue
        table.add_row(
            fname,
            str(stat["rows"]),
            f"{stat['bytes']:,}",
            f"{stat['gzip_bytes']:,}",
        )
    console.print(table)
    boot_kb = report.boot_gzip_bytes / 1024.0
    budget_style = "green" if report.boot_gzip_bytes < 200 * 1024 else "red"
    lazy_kb = report.lazy_gzip_bytes / 1024.0
    console.print(
        f"Eager boot total: [{budget_style}]{report.boot_gzip_bytes:,} B ({boot_kb:.2f} KB)"
        f"[/{budget_style}] gzipped (< 200 KB budget) | "
        f"Lazy bundles: {report.lazy_gzip_bytes:,} B ({lazy_kb:.2f} KB) gzipped"
    )


@app.command()
def analyze(
    export_web: Annotated[
        bool,
        typer.Option(
            "--export-web/--no-export-web",
            help="Export compact browser JSON bundle to data/web/ after analytics.",
        ),
    ] = True,
    matchup_ranks: Annotated[
        str,
        typer.Option(
            "--matchup-ranks",
            help="Comma-separated rank tiers from hero_matchups to train on.",
        ),
    ] = ",".join(DEFAULT_MATCHUP_RANKS),
    matchup_days: Annotated[
        str,
        typer.Option(
            "--matchup-days",
            help="Comma-separated day windows from hero_matchups to train on.",
        ),
    ] = ",".join(str(d) for d in DEFAULT_MATCHUP_DAYS),
    subhero_ranks: Annotated[
        str,
        typer.Option(
            "--subhero-ranks",
            help="Comma-separated rank tiers from hero_rank_subheroes for counter supplement.",
        ),
    ] = ",".join(DEFAULT_SUBHERO_RANKS),
    subhero_days: Annotated[
        str,
        typer.Option(
            "--subhero-days",
            help="Comma-separated day windows from hero_rank_subheroes for counter supplement.",
        ),
    ] = ",".join(str(d) for d in DEFAULT_SUBHERO_DAYS),
    min_appearance: Annotated[
        float,
        typer.Option(
            "--min-appearance",
            help="Minimum hero_matchups appearance_rate to include (drops tiny-sample pairs).",
        ),
    ] = DEFAULT_MIN_APPEARANCE_RATE,
    max_abs_lift: Annotated[
        float,
        typer.Option(
            "--max-abs-lift",
            help="Reject raw |increase_win_rate| anomalies above this threshold (never clip).",
        ),
    ] = MAX_MATCHUP_LIFT,
    cv_folds: Annotated[
        int,
        typer.Option(
            "--cv-folds",
            help="Number of unordered-pair-grouped cross-validation folds (default: 5).",
        ),
    ] = DEFAULT_CV_FOLDS,
    root: RootOpt = None,
) -> None:
    """Run Phase 2 Data Science pipeline: Tier Lists + Counter/Synergy Matrices."""
    paths = _resolve_paths(root)
    tier_report = build_tier_lists(paths)
    training_cfg = MatchupTrainingConfig(
        matchup_ranks=tuple(_parse_csv_list(matchup_ranks)),
        matchup_days=tuple(_parse_days_list(matchup_days)),
        subhero_ranks=tuple(_parse_csv_list(subhero_ranks)),
        subhero_days=tuple(_parse_days_list(subhero_days)),
        min_appearance_rate=min_appearance,
        max_abs_lift=max_abs_lift,
        cv_folds=cv_folds,
    )
    matchup_report = build_matchup_matrices(paths, config=training_cfg)

    table = Table(title="Phase 2 Analytics Outputs (data/analytics/)")
    table.add_column("Artifact", style="cyan")
    table.add_column("Details", justify="right")
    table.add_row(
        "tier_lists",
        f"{tier_report.global_rows} rows ({tier_report.slices_count} rank x day slices)",
    )
    table.add_row("tier_lists_by_lane", f"{tier_report.lane_rows} rows")
    table.add_row("tier_lists_by_role", f"{tier_report.role_rows} rows")
    table.add_row(
        "counter_matrix_base",
        f"{matchup_report.hero_count * max(0, matchup_report.hero_count - 1)} pairs "
        f"({matchup_report.counter_observed_edges} observed)",
    )
    table.add_row(
        "synergy_matrix_base",
        f"{matchup_report.hero_count * max(0, matchup_report.hero_count - 1)} pairs "
        f"({matchup_report.synergy_observed_edges} observed)",
    )
    console.print(table)

    if matchup_report.counter_metrics:
        console.print(f"Counter CV metrics: {matchup_report.counter_metrics}")
    if matchup_report.synergy_metrics:
        console.print(f"Synergy CV metrics: {matchup_report.synergy_metrics}")

    if export_web:
        web_report = export_web_bundle(paths)
        _print_web_export_table(web_report)


@app.command("export-web")
def export_web(root: RootOpt = None) -> None:
    """Export compact browser JSON bundle (data/web/*.min.json)."""
    paths = _resolve_paths(root)
    report = export_web_bundle(paths)
    _print_web_export_table(report)


@app.command("recommend")
def recommend(
    ally: Annotated[
        str, typer.Option("--ally", help="Comma-separated ally hero names/IDs.")
    ] = "",
    enemy: Annotated[
        str, typer.Option("--enemy", help="Comma-separated enemy hero names/IDs.")
    ] = "",
    banned: Annotated[
        str, typer.Option("--banned", help="Comma-separated banned hero names/IDs.")
    ] = "",
    lane: Annotated[
        str | None, typer.Option("--lane", help="Filter by lane (gold/mid/exp/roam/jungle).")
    ] = None,
    role: Annotated[
        str | None, typer.Option("--role", help="Filter by role (Marksman/Mage/Tank/...).")
    ] = None,
    rank: Annotated[
        str, typer.Option("--rank", help="Rank tier (all/epic/legend/mythic/honor/glory).")
    ] = "glory",
    days: Annotated[
        int, typer.Option("--days", help="Timeframe window in days (1/3/7/15/30).")
    ] = 7,
    top: Annotated[int, typer.Option("--top", help="Number of recommendations to print.")] = 10,
    root: RootOpt = None,
) -> None:
    """Recommend best counter/meta picks for the current draft state."""
    paths = _resolve_paths(root)
    engine = DraftEngine(paths)
    ally_ids = engine.resolve_hero_ids(_parse_csv_list(ally))
    enemy_ids = engine.resolve_hero_ids(_parse_csv_list(enemy))
    banned_ids = engine.resolve_hero_ids(_parse_csv_list(banned))

    recs = engine.recommend_picks(
        ally_ids,
        enemy_ids,
        banned_ids=banned_ids,
        lane=lane,
        role=role,
        rank_tier=rank,
        days_window=days,
        top_n=top,
    )
    if recs.empty:
        console.print("[yellow]No matching candidates found.[/yellow]")
        raise typer.Exit(code=1)

    title = (
        f"Recommended Picks ({rank}, {days}d, lane={lane or 'any'}, role={role or 'any'})"
    )
    table = Table(title=title)
    table.add_column("Hero", style="cyan")
    table.add_column("Tier")
    table.add_column("Meta", justify="right")
    table.add_column("Counter Lift", justify="right")
    table.add_column("Synergy", justify="right")
    table.add_column("Draft Win%", justify="right")
    for row in recs.itertuples(index=False):
        table.add_row(
            str(row.hero_name),
            str(row.tier),
            f"{row.meta_score:.1f}",
            f"{row.avg_counter_vs_enemies:+.2%}",
            f"{row.avg_synergy_with_allies:+.2%}",
            f"{row.draft_win_prob:.2%}",
        )
    console.print(table)


@app.command("draft-eval")
def draft_eval(
    ally: Annotated[str, typer.Option("--ally", help="Comma-separated ally hero names/IDs.")],
    enemy: Annotated[str, typer.Option("--enemy", help="Comma-separated enemy hero names/IDs.")],
    rank: Annotated[str, typer.Option("--rank", help="Rank tier.")] = "glory",
    days: Annotated[int, typer.Option("--days", help="Timeframe window in days.")] = 7,
    root: RootOpt = None,
) -> None:
    """Evaluate 5v5 / partial draft win probability for both teams."""
    paths = _resolve_paths(root)
    engine = DraftEngine(paths)
    ally_ids = engine.resolve_hero_ids(_parse_csv_list(ally))
    enemy_ids = engine.resolve_hero_ids(_parse_csv_list(enemy))
    res = engine.predict_draft(ally_ids, enemy_ids, rank_tier=rank, days_window=days)
    console.print(
        f"[bold]Draft Evaluation ({rank}, {days}d)[/bold]\n"
        f"  Ally Win Prob : [green]{res.ally_win_prob:.2%}[/green]\n"
        f"  Enemy Win Prob: [red]{res.enemy_win_prob:.2%}[/red]\n"
        f"  Breakdown     : meta={res.meta_edge:+.3f}, counter={res.counter_edge:+.3f}, "
        f"synergy={res.synergy_edge:+.3f}, comp={res.comp_edge:+.3f}"
    )


@app.command()
def status(root: RootOpt = None) -> None:
    """Show raw snapshot coverage, CMS metadata, processed tables, and analytics outputs."""
    paths = _resolve_paths(root)
    daily_dirs = (
        sorted(p.name for p in paths.raw_daily_dir.iterdir() if p.is_dir())
        if paths.raw_daily_dir.exists()
        else []
    )
    static_count = len(StaticCollector(paths).existing_detail_ids())
    console.print(f"Repository root: [bold]{paths.root}[/bold]")
    console.print(f"Static hero details cached: [cyan]{static_count}[/cyan]")
    console.print(f"Daily rank snapshots ({len(daily_dirs)}): {', '.join(daily_dirs) or 'none'}")

    if paths.processed_meta_file.exists():
        meta = json.loads(paths.processed_meta_file.read_text(encoding="utf-8"))
        console.print(
            f"Season start: {meta.get('season_start_iso') or 'unknown'} | "
            f"Ranks: {list((meta.get('ranks') or {}).keys())} | "
            f"Windows: {list((meta.get('timeframes') or {}).keys())}"
        )

    if paths.reference_freshness_file.exists():
        rf = json.loads(paths.reference_freshness_file.read_text(encoding="utf-8"))
        patch = rf.get("latest_official_patch") or {}
        gaps = rf.get("gaps") or {}
        stale_sources = [
            k
            for k, v in (rf.get("sources") or {}).items()
            if isinstance(v, dict) and v.get("is_stale_vs_patch") is True
        ]
        console.print(
            f"Latest patch: {patch.get('title') or 'unknown'} "
            f"({patch.get('published_at_iso') or 'n/a'}) | "
            f"Stale 3rd-party: {stale_sources or 'none'} | "
            f"Missing gold: {gaps.get('equipment_missing_gold_cost_count', 0)} | "
            f"Missing spell CD: {gaps.get('spells_missing_cooldown_count', 0)} | "
            f"Talents: {gaps.get('emblem_talent_count', 0)}/"
            f"{gaps.get('emblem_talents_expected', 26)} | "
            f"Builds unmapped items: {len(gaps.get('builds_unmapped_items') or [])} | "
            f"Builds missing heroes: {len(gaps.get('builds_missing_heroes') or [])}"
        )

    for label, folder in (("Processed", paths.processed_dir), ("Analytics", paths.analytics_dir)):
        if folder.exists():
            console.print(f"[bold]{label} ({folder}):[/bold]")
            for pq_path in sorted(folder.glob("*.parquet")):
                import pandas as pd

                df = pd.read_parquet(pq_path)
                console.print(f"  - {pq_path.name}: {len(df)} rows x {len(df.columns)} cols")


if __name__ == "__main__":
    app()
