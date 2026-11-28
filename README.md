# MrOffscreenMVP

Phase 1 pipeline for collecting official **Mobile Legends: Bang Bang (MLBB)** data from Moonton's web backend (`mobilelegends.com` / `api.gms.moontontech.com`) into clean, versioned Parquet and CSV datasets.

*(Phase 2 — same-lane counter picks and purely data-driven season tier lists — will be built once Phase 1 data is collected and inspected.)*

## Python Setup (Python 3.12 + `.venv`)

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
pytest -v
```

Or run the bootstrap helper directly:

```bash
bash scripts/bootstrap.sh
```

## Separated Collection Workflow (Anti-Alarm & Self-Healing)

Collection is split into three independent commands so daily refreshes stay lightweight (~30–60 requests total):

1. **Discover official GMS endpoints** (scans `mobilelegends.com` JS bundles, caches in `.cache/endpoints.json`, auto-refreshes if routes change):
   ```bash
   mlbb-ds discover
   # Optional if static JS discovery finds nothing:
   # pip install -e ".[browser]" && playwright install chromium
   # mlbb-ds discover --use-browser
   ```
2. **Tier 1 — Static hero metadata & images** (run once, then auto-runs only when new heroes release; pass `--force` after a hero revamp):
   ```bash
   mlbb-ds sync-static
   ```
3. **Tier 2 — Daily rank table stats** (Win Rate, Pick Rate, Ban Rate, and embedded `sub_hero` counters across all official ranks & `1, 3, 7, 15, 30` day windows):
   ```bash
   mlbb-ds sync-ranks
   ```
4. **Tier 3 — Optional deep per-hero matchups** (separate slice-scoped command with checkpoint/resume):
   ```bash
   mlbb-ds sync-matchups --ranks glory --days 7
   ```
5. **Build normalized Parquet & CSV datasets** (atomic `.staging/` validation into `data/processed/`):
   ```bash
   mlbb-ds build
   mlbb-ds status
   ```

## Output Tables (`data/processed/`)

- `heroes.parquet` / `.csv`: Hero ID, name, roles, lanes, primary lane, speciality, image URLs, story
- `hero_images.parquet` / `.csv`: Hero image asset manifest and local download status (`assets/heroes/`)
- `hero_skills.parquet` / `.csv`: Hero abilities, cooldowns/costs, icons, descriptions
- `hero_rank_stats.parquet` / `.csv`: Daily win rate, pick rate, and ban rate by `(rank_tier, days_window)`
- `hero_rank_subheroes.parquet` / `.csv`: Embedded counter column returned by the rank table
- `hero_matchups.parquet` / `.csv`: Optional deep per-hero counter and synergy tables
