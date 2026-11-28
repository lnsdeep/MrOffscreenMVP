"""Typer CLI for Phase 1 MLBB official data discovery, collection, and dataset export."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Annotated

import typer
from rich.console import Console
from rich.table import Table

from mlbb_ds.config import RANK_TIERS, TIMEFRAME_DAYS, PacingConfig, ProjectPaths
from mlbb_ds.dataset.builder import DatasetBuilder
from mlbb_ds.scraper.client import PoliteGmsClient
from mlbb_ds.scraper.collectors import MatchupCollector, RankTableCollector, StaticCollector
from mlbb_ds.scraper.discovery import EndpointDiscovery

app = typer.Typer(
    name="mlbb-ds",
    help="Phase 1: Polite, self-healing official MLBB data collection and dataset pipeline.",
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
            help="Use headless Playwright XHR capture instead of JS bundle scanning.",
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
    """Discover and cache official Moonton GMS endpoints from mobilelegends.com."""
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
        typer.Option("--force", help="Re-fetch all hero details (e.g. after revamp)."),
    ] = False,
    images: Annotated[
        bool,
        typer.Option("--images/--no-images", help="Download missing hero images."),
    ] = True,
    root: RootOpt = None,
) -> None:
    """Tier 1 Sync: Hero catalog, skills, lore, lanes, and incremental image downloads."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)

    async def _run() -> None:
        registry = await discovery.resolve()
        refresher = await _make_stale_refresher(discovery)
        async with PoliteGmsClient(PacingConfig(), on_stale_endpoint=refresher) as client:
            summary = await StaticCollector(paths).sync(
                client, registry, force=force, download_images=images
            )
            console.print(
                f"[green]Static sync done[/green] — completed={summary.completed}, "
                f"skipped={summary.skipped}, failed={summary.failed}, "
                f"images_downloaded={summary.images_downloaded}"
            )

    asyncio.run(_run())


@app.command("sync-ranks")
def sync_ranks(
    ranks: Annotated[
        str,
        typer.Option("--ranks", help="Comma-separated rank tiers."),
    ] = ",".join(RANK_TIERS.keys()),
    days: Annotated[
        str,
        typer.Option("--days", help="Comma-separated day windows."),
    ] = ",".join(str(d) for d in TIMEFRAME_DAYS),
    snapshot_date: Annotated[
        str | None,
        typer.Option("--date", help="Override YYYY-MM-DD snapshot date."),
    ] = None,
    auto_static: Annotated[
        bool,
        typer.Option(
            "--auto-static/--no-auto-static",
            help="Automatically fetch static details/images only if new hero IDs appear.",
        ),
    ] = True,
    static_images: Annotated[
        bool,
        typer.Option(
            "--static-images/--no-static-images",
            help="Download image binaries when auto-static triggers.",
        ),
    ] = True,
    root: RootOpt = None,
) -> None:
    """Tier 2 Sync: Daily lightweight scrape of the official hero rank table (~30-60 requests)."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)
    rank_tuple = _parse_csv_list(ranks)
    days_tuple = _parse_days_list(days)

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
                    "Re-run `mlbb-ds discover --force --use-browser --verify`.[/red]"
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
                    )
                    console.print(
                        f"[green]New hero static sync[/green] — completed={st_summary.completed}, "
                        f"images={st_summary.images_downloaded}"
                    )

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
    snapshot_date: Annotated[
        str | None,
        typer.Option("--date", help="Override YYYY-MM-DD snapshot date."),
    ] = None,
    root: RootOpt = None,
) -> None:
    """Tier 3 Sync: Separate/on-demand per-hero counter and synergy scrape."""
    paths = _resolve_paths(root)
    paths.ensure_base_dirs()
    discovery = EndpointDiscovery(paths)
    rank_tuple = _parse_csv_list(ranks)
    days_tuple = _parse_days_list(days)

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
            )
            console.print(
                f"[green]Matchup sync done[/green] — completed={summary.completed}, "
                f"skipped={summary.skipped}, failed={summary.failed}"
            )
            if summary.aborted_by_circuit_breaker:
                console.print(
                    "[red]Circuit breaker tripped; checkpoint preserved for resume.[/red]"
                )
                raise typer.Exit(code=2)

    asyncio.run(_run())


@app.command()
def build(root: RootOpt = None) -> None:
    """Build normalized Parquet and CSV datasets from raw snapshots atomically."""
    paths = _resolve_paths(root)
    report = DatasetBuilder(paths).build()

    table = Table(title="Processed Phase 1 Datasets")
    table.add_column("Table", style="cyan")
    table.add_column("Rows", justify="right")
    for name, count in sorted(report.table_rows.items()):
        table.add_row(name, str(count))
    console.print(table)


@app.command()
def status(root: RootOpt = None) -> None:
    """Show collected raw snapshot coverage and processed dataset row counts."""
    paths = _resolve_paths(root)
    daily_dates = (
        sorted(p.name for p in paths.raw_daily_dir.iterdir() if p.is_dir())
        if paths.raw_daily_dir.exists()
        else []
    )
    static_count = len(StaticCollector(paths).existing_detail_ids())
    console.print(f"Repository root: [bold]{paths.root}[/bold]")
    console.print(f"Static hero details cached: [cyan]{static_count}[/cyan]")
    console.print(f"Daily rank snapshots ({len(daily_dates)}): {', '.join(daily_dates) or 'none'}")

    if paths.processed_dir.exists():
        for csv_path in sorted(paths.processed_dir.glob("*.csv")):
            line_count = max(0, sum(1 for _ in csv_path.open(encoding="utf-8")) - 1)
            console.print(f"  - {csv_path.name}: {line_count} rows")


if __name__ == "__main__":
    app()
