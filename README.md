# MrOffscreenMVP — Mobile Legends: Bang Bang Meta & Draft Companion

Welcome to **MrOffscreenMVP**!  
This project turns **official Mobile Legends: Bang Bang (MLBB)** hero and ranked match statistics into clear **Tier Lists**, **Counter & Synergy Insights**, and a **5v5 Draft Assistant**—designed to refresh automatically and power a fast, mobile-friendly **GitHub Pages** web app.

> **New here? You don't need to read or write code to explore this project.**  
> All hero portraits, tier lists, matchup tables, and project plans are stored in readable folders (`data/`, `assets/`, `.agents/team/`) and documented in plain English below.

---

## What This Project Does (At a Glance)

- **Live Official Meta Tracking**: Pulls official hero win rates, pick rates, ban rates, and top matchups directly from Moonton's public game APIs across every rank (`Epic`, `Legend`, `Mythic`, `Mythical Honor`, `Mythical Glory+`, and `ALL`) and time window (`1`, `3`, `7`, `15`, and `30` days).
- **Fair Meta Tier Lists (`S+` to `D`)**: Smooths out low-sample luck using statistical shrinkage (Empirical Bayes) and ranks heroes globally, by **Lane** (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`), and by **Role** (`Tank`, `Fighter`, `Assassin`, `Mage`, `Marksman`, `Support`).
- **Complete 133 × 133 Counter & Synergy Intelligence**: Combines official observed matchup deltas with a hybrid machine-learning model (hero kit features + latent factors) so every hero pair has a calibrated counter and ally-synergy score.
- **5v5 Draft Simulator & Pick Recommender**: Evaluates partial or full 5v5 drafts using meta strength, counter matchups, teammate synergy, and team composition balance—and recommends the best next pick for your open lane.
- **Polite, Self-Adapting Updates**: Discovers live endpoints and season metadata dynamically, caches diff-only hero images in git, and runs cleanly on automated schedules without overloading game servers.

---

## How Everything Fits Together

```text
  Moonton Official APIs          Automated Analytics             GitHub Pages Web App
  (Ranks, Heroes, Matchups)  ─▶  (Tier Lists, 133×133       ─▶  (Interactive Tier Lists,
   Polite Weekly / Custom         Counter & Synergy Models,      Hero Explorer & Live
   GitHub Actions Refresh         5v5 Draft Engine)              5v5 Draft Assistant)
```

1. **Phase 1 — Official Data Collection** *(Working & Verified)*: Safely fetches official hero details, skills, icons (`assets/heroes/<hero_id>/<kind>.<ext>` across `.png`/`.jpg`/`.webp`), rank stats, and matchups, saving clean `.csv` and `.parquet` datasets in [`data/processed/`](data/processed/).
2. **Phase 2 — Data Science & Draft Analytics** *(Working & Verified)*: Computes tier lists (with 10-slot **Match Presence** `pick_rate * 10` and calibrated `contest_rate`), `133 × 133` counter/synergy matrices, model accuracy reports, and 5v5 draft win-probability predictions in [`data/analytics/`](data/analytics/).
3. **Phase 3 — Weekly/Custom Refresh Optimization & GitHub Pages App** *(Planned Roadmap)*: Our 8-agent team has designed a compact browser data bundle (`data/web/*.min.json` via `mlbb-ds export-web` *(Planned — F3-S1 / Batch 2)*, `< 200 KB` gzipped), customizable weekly/manual GitHub Actions refreshes, and a mobile-first static web app hosted on GitHub Pages—see [`ARCHITECTURE.md`](.agents/team/ARCHITECTURE.md) and [`BACKLOG.md`](.agents/team/BACKLOG.md).

---

## Explore the Data Without Running Code

Want to browse the outputs directly on GitHub? Start here:

| What You Want to See | Where to Open |
| :--- | :--- |
| **Plain-English Data Dictionary** | [`data/README.md`](data/README.md) — explains every table, column, and counter/synergy sign rule |
| **Current Season & Rank Metadata** | [`data/processed/meta.json`](data/processed/meta.json) — live season start date, rank IDs, lanes, roles, and table sizes |
| **Meta Tier List (Spreadsheet)** | [`data/analytics/tier_lists.csv`](data/analytics/tier_lists.csv) — hero tiers (`S+`–`D`), win rate, **Match Presence** (`pick_rate * 10`), `contest_rate`, and `meta_score` (`0–100`) |
| **Lane & Role Tier Lists** | [`data/analytics/tier_lists_by_lane.csv`](data/analytics/tier_lists_by_lane.csv) & [`tier_lists_by_role.csv`](data/analytics/tier_lists_by_role.csv) |
| **Counter & Synergy Matrices** | [`counter_matrix_base.csv`](data/analytics/counter_matrix_base.csv) & [`synergy_matrix_base.csv`](data/analytics/synergy_matrix_base.csv) |
| **Model Accuracy Report** | [`data/analytics/model_metrics.json`](data/analytics/model_metrics.json) — cross-validation error and sign accuracy |
| **Hero Portrait Gallery** | [`assets/hero_image_gallery.md`](assets/hero_image_gallery.md) & [`assets/heroes/`](assets/heroes/) |

> **Reading Counter & Synergy Numbers:**  
> - **Counter (`+` / `-`)**: Positive means the hero **counters** the opponent; negative means the opponent **counters** the hero.  
> - **Synergy (`+` / `-`)**: Positive means a **strong duo**; negative means **anti-synergy** (such as double Marksman compositions).

---

## Meet the AI Agent Team

This repository is designed, maintained, and verified by an organized **8-agent delivery team** working together and reporting to the project owner. Every release requires **independent Quality Assurance approval** before any code is pushed.

- **Technical Architect** — Top of the delivery hierarchy; designs system architecture, reviews UI/UX feasibility, splits features with the Business Analyst, and assigns tasks.
- **Domain Expert** — MOBA / MLBB gaming specialist; validates rank/lane meta, counter & synergy semantics, draft rules, and player ergonomics.
- **UI/UX Designer** — Works closely with the Domain Expert and Technical Architect to craft mobile-first wireframes, accessibility standards, and draft workflows ([`UX_DESIGN.md`](.agents/team/UX_DESIGN.md)).
- **Business Analyst** — Co-owns Feature → Story → Task planning ([`BACKLOG.md`](.agents/team/BACKLOG.md)) and audits deliverable & context documentation for continuity.
- **Data Engineer** — Maintains polite scrapers, dataset normalization, pipeline recovery, and weekly/customized GitHub Actions refreshes.
- **Data Science Developer** — Maintains Tier Lists, Hybrid Kit + Latent-Factor matchup models, 5v5 Draft Engine scoring, and compact web exports.
- **Front-End Developer** — Builds and maintains the static GitHub Pages dashboards, tabs, and 5v5 draft tools from the UI/UX and data contracts.
- **Quality Assurance (Independent Gate)** — Independently verifies linting, unit tests, data integrity, docs, and builds before signing off in [`QA_GATE.md`](.agents/team/QA_GATE.md).

Team governance and agent context documents live in [`.agents/team/`](.agents/team/CHARTER.md) and [`.agents/skills/mlbb-team/`](.agents/skills/mlbb-team/SKILL.md).

---

## Credits & Acknowledgments

This project is powered by:

- **Google Antigravity** — The agentic AI development platform enabling structured multi-agent orchestration, workspace skills and rules (`.agents/`), tool-verified coding, and independent quality gates.
- **Gemini 4 Hydrogen** — The AI reasoning and engineering model driving architecture design, MOBA domain analysis, data engineering, statistical modeling, UI/UX design, documentation, and verification across this repository.
- **The 8-Agent MrOffscreenMVP Team** — Crediting every specialized agent role contributing to the platform:
  - *Technical Architect* (`technical-architect`) — system blueprint, feature split-ups, and UI/UX feasibility governance.
  - *Domain Expert* (`domain-expert`) — MLBB meta semantics, counter/synergy sign invariants, and draft UX alignment.
  - *UI/UX Designer* (`ui-ux-designer`) — mobile-first draft room, tier list, explorer, and accessibility design specification.
  - *Business Analyst* (`business-analyst`) — bite-sized Feature → Story → Task backlog and documentation continuity review.
  - *Data Engineer* (`data-engineer`) — polite CMS discovery, scraping collectors, schema evolution, and refresh automation.
  - *Data Science Developer* (`data-science-developer`) — Empirical Bayes tier scoring, hybrid ridge/ALS matrices, and 5v5 draft math.
  - *Front-End Developer* (`frontend-developer`) — static GitHub Pages architecture and interactive web dashboard planning.
  - *Quality Assurance* (`quality-assurance`) — independent test/lint/data/documentation verification and repository push gatekeeper.
- **Official Data Source** — Hero metadata, portraits, and ranked statistics are retrieved politely from Moonton's official Mobile Legends: Bang Bang web portals (`mobilelegends.com` / `api.gms.moontontech.com`).

---

<details>
<summary><strong>Developer Guide: Local Setup, CLI Commands & Automated Workflows (Click to Expand)</strong></summary>

### Python Setup (Python 3.12 + `.venv`)

Using `uv` (recommended):
```bash
uv venv --python 3.12 .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# Linux/macOS:        source .venv/bin/activate
uv pip install -e ".[dev,parquet]"
pytest -v
```

Or with standard `venv`:
```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev,parquet]"
pytest -v
```

*(Optional browser discovery fallback: `pip install -e ".[browser]" && playwright install chromium`)*

### Automated & Manual Refresh Workflows

| Cadence | Command / Workflow | What It Updates | Requests |
| :--- | :--- | :--- | :--- |
| **Daily (Automated Cron)** | `mlbb-ds discover --force --verify` → `mlbb-ds sync-ranks` → `mlbb-ds build` → `mlbb-ds analyze` ([`daily_collect.yml`](.github/workflows/daily_collect.yml)) | Overwrites `data/raw/daily/latest/`, `data/processed/hero_rank_stats.*`, `hero_rank_subheroes.*`, `meta.json`, and `data/analytics/*`. | ~33 reqs |
| **Weekly / On Revamp (Diff-Only)** | `mlbb-ds sync-images` → `mlbb-ds build` ([`sync_images.yml`](.github/workflows/sync_images.yml)) | Compares live CDN image URLs against `data/raw/static/image_manifest.json` and downloads **only** missing or changed images into `assets/heroes/`. | 1–2 reqs (0 downloads if unchanged) |
| **Manual / Seasonal / Patch** | `mlbb-ds sync-static --force --no-images --combos` + `mlbb-ds sync-matchups` + `build` + `analyze` ([`seasonal_static_sync.yml`](.github/workflows/seasonal_static_sync.yml)) | Hero skills, cooldowns, lore, relations, skill combos, and deep per-hero counters (`match_type=0`) & synergies (`match_type=1`). | On-demand |

### CLI Quick Reference

```bash
# 1. Discover live endpoints & CMS metadata (ranks, timeframes, season clock)
mlbb-ds discover --force --verify

# 2. Daily rank table sync across all discovered ranks & day windows (overwrites latest/)
mlbb-ds sync-ranks --no-auto-static
#    Bypass same-day checkpoint (re-fetch), or sync new hero details + combos/images automatically:
mlbb-ds sync-ranks --force --no-auto-static
mlbb-ds sync-ranks --auto-static --static-combos --no-static-images

# 3. Diff-only hero image sync (downloads only new/revamped assets into assets/heroes/<id>/<kind>.<ext>)
mlbb-ds sync-images

# 4. Manual/seasonal static details + combos + deep per-hero counters & synergies (use --force to re-fetch)
mlbb-ds sync-static --force --no-images --combos
mlbb-ds sync-matchups --ranks glory,honor,mythic --days 7,30 --types counter,synergy
mlbb-ds sync-matchups --ranks glory --days 7 --force

# 5. Build Phase 1 datasets & run Phase 2 Data Science analytics
mlbb-ds build
mlbb-ds analyze
# Planned — F3-S1 / Batch 2: emit compact web bundle into data/web/*.min.json
# mlbb-ds export-web

# 6. Query counter-picks & 5v5 draft win probability directly from CLI
mlbb-ds recommend --enemy "Miya" --lane gold --role Marksman --rank glory --days 7
mlbb-ds draft-eval --ally "Tigreal,Melissa,Valentina,Fanny,Terizla" --enemy "Miya,Estes,Eudora,Saber,Zilong" --rank glory --days 7

# 7. Inspect coverage, season info, and dataset shapes
mlbb-ds status
```

### Repository Map

See [`AGENTS.md`](AGENTS.md) for AI coding rules and [`data/README.md`](data/README.md) for full table schemas:

- `src/mlbb_ds/scraper/` — CMS discovery, polite `httpx` client, circuit breakers, collectors
- `src/mlbb_ds/dataset/` — auto-evolving Parquet/CSV dataset builder & `meta.json`
- `src/mlbb_ds/analytics/` — Tier Lists, Hybrid Counter/Synergy model, 5v5 Draft Engine
- `data/processed/` & `data/analytics/` — normalized datasets & pre-computed analytics (`data/web/*.min.json` Planned — `F3-S1` / Batch 2)
- `assets/heroes/<hero_id>/<kind>.<ext>` — hero icons, portraits, and minimap assets (`.png`, `.jpg`, `.webp`)
- `.agents/team/` & `.agents/skills/mlbb-team/` — 8-agent charter, UX spec, architecture, backlog, and QA gate

</details>
