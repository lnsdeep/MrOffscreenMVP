<div align="center">

# ⚔️ MrOffscreenMVP — MLBB Meta & 5v5 Draft Companion

**Official Mobile Legends: Bang Bang (MLBB)** hero statistics turned into calibrated **Tier Lists**, **133 × 133 Counter & Synergy Insights**, and a **Mobile-First 5v5 Draft Assistant**—powered by automated weekly refreshes and GitHub Pages.

[![Live App](https://img.shields.io/badge/Live_App-DraftLab_Web-38BDF8?style=for-the-badge&logo=githubpages&logoColor=white)](https://lnsdeep.github.io/MrOffscreenMVP/)
[![CI](https://img.shields.io/github/actions/workflow/status/lnsdeep/MrOffscreenMVP/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/ci.yml)
[![Weekly Refresh](https://img.shields.io/github/actions/workflow/status/lnsdeep/MrOffscreenMVP/weekly_refresh.yml?branch=main&style=for-the-badge&label=Weekly_Refresh)](https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/weekly_refresh.yml)
[![Deploy Pages](https://img.shields.io/github/actions/workflow/status/lnsdeep/MrOffscreenMVP/deploy_pages.yml?branch=main&style=for-the-badge&label=Pages_Deploy)](https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/deploy_pages.yml)

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white)
![React + Vite + TS](https://img.shields.io/badge/React_%2B_Vite_%2B_TS-SPA-61DAFB?style=flat-square&logo=react&logoColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-Mobile_First-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)

[🌐 **Open Live Web App**](https://lnsdeep.github.io/MrOffscreenMVP/) · [⚡ **Features**](#-what-this-project-does-at-a-glance) · [🧭 **Architecture**](#-how-everything-fits-together) · [📊 **Explore Data**](#-explore-the-data-without-running-code) · [🤖 **Agent Team**](#-meet-the-ai-agent-team) · [💻 **Developer Guide**](#developer-guide-local-setup-cli-commands--automated-workflows-click-to-expand)

</div>

> [!TIP]
> **New here? You don't need to read or write code to explore this project.**  
> Launch the **[Live Web App](https://lnsdeep.github.io/MrOffscreenMVP/)** on mobile or desktop, or browse the readable hero portraits, tier lists, matchup tables, and plans directly in `data/`, `assets/`, and `.agents/team/`.

---

## ⚡ What This Project Does (At a Glance)

- 📊 **Live Official Meta Tracking**: Pulls official hero win rates, pick rates, ban rates, and top matchups directly from Moonton's public game APIs across every rank (`Epic`, `Legend`, `Mythic`, `Mythical Honor`, `Mythical Glory+`, and `ALL`) and time window (`1`, `3`, `7`, `15`, and `30` days).
- 🏆 **Fair Meta Tier Lists (`S+` to `D`)**: Smooths out low-sample luck using statistical shrinkage (Empirical Bayes) and ranks heroes globally, by **Lane** (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`), and by **Role** (`Tank`, `Fighter`, `Assassin`, `Mage`, `Marksman`, `Support`).
- 🧬 **Complete 133 × 133 Counter & Synergy Intelligence**: Combines official observed matchup deltas with a hybrid machine-learning model (hero kit features + latent factors) so every hero pair has a calibrated counter and ally-synergy score.
- ⚔️ **5v5 Draft Simulator & Pick Recommender**: Evaluates partial or full 5v5 drafts using meta strength, counter matchups, teammate synergy, and team composition balance—with rank-aware `6` / `8` / `10` bans (`Epic` / `Legend` / `Mythic+`) and keyboard-safe mobile hero search.
- 🔄 **Polite, Self-Adapting Updates**: Discovers live endpoints and season metadata dynamically, caches diff-only hero images in git, and runs cleanly on automated weekly schedules without overloading game servers.

---

## 🧭 How Everything Fits Together

```mermaid
flowchart LR
    A["🎮 Moonton Official APIs<br/>(Ranks, Heroes, Matchups)"] --> B["📥 Phase 1: Scraper & Datasets<br/>(mlbb-ds · Weekly / Custom)"]
    B --> C["🧠 Phase 2: Analytics & Export<br/>(Tier Lists, 133×133 Matrices, DraftEngine)"]
    C --> D["🌐 Phase 3: GitHub Pages SPA<br/>(Live DraftLab Web App)"]
```

1. **📥 Phase 1 — Official Data Collection** *(Working & Verified)*: Safely fetches official hero details, skills, icons (`assets/heroes/<hero_id>/<kind>.<ext>` across `.png`/`.jpg`/`.webp`), rank stats, and matchups, saving clean `.csv` and `.parquet` datasets in [`data/processed/`](data/processed/).
2. **🧠 Phase 2 — Data Science, Analytics & Compact Web Export** *(Working & Verified)*: Computes tier lists (with 10-slot **Match Presence** `pick_rate * 10` and calibrated `contest_rate`), `133 × 133` counter/synergy matrices, model accuracy reports, 5v5 draft win-probability predictions in [`data/analytics/`](data/analytics/), and deterministic browser-ready JSON bundles (`< 200 KB` gzipped boot, `~168–195 KB gz` even with 6-slice `hero_matchups`, using compact columnar `slices`-only `tier_lists.min.json` so `web/` computes lane/role tiers client-side in `< 0.5 ms` via `_score_group` parity) in [`data/web/`](data/web/) via `mlbb-ds export-web`.
3. **🌐 Phase 3 — Mobile-First GitHub Pages Web App (`web/`)** *(All 4 Tabs & Pages CI/CD Done, QA Approved — [Live App](https://lnsdeep.github.io/MrOffscreenMVP/))*: Our **mobile-first (`360px`–`390px` primary viewport, desktop progressive enhancement / bonus)** static React + Vite + TypeScript SPA in [`web/`](web/) consumes `data/web/*.min.json` and `assets/heroes/`. **Batches 3–5 (`F4-S1`–`F4-S4`, `F5-S1`–`F5-S2`)** (`Done`, `QA_GATE.md = APPROVED`) deliver static asset staging, client-side `_score_group` lane/role tier scoring + Int16/bitset decoding in `loader.ts`, `52px` Context Bar, hash routing, **Tab 1 `#/tier-list`** Meta Tier List, **Tab 2 `#/draft`** 5v5 Draft Room (`draftEngine.ts` with `±0.0005` Python parity, 10-slot flex-lane board, rank-aware stacked `6`/`8`/`10` Ban Tray, keyboard-safe top-anchored `Radix Dialog` Hero Picker, `aria-live` Win Probability Gauge, and Counter-Picks / `O(133)` Ban Threats Advisor with `Official GMS` vs `Kit Model Est.` provenance badges), **Tab 3 `#/heroes`** Hero & Matchup Explorer (133-hero `squarehead`→`head` grid, `100dvh`/`92dvh` detail sheet or desktop split pane, lazy-loaded `hero_details.min.json`, conditional combos, Top 10 Counters/Countered-By/Synergies), **Tab 4 `#/status`** Data Freshness & Model Trust (season clock, `model_metrics`, Bundle Integrity cards, and manual refresh link), and `.github/workflows/deploy_pages.yml`—see [`UX_DESIGN.md`](.agents/team/UX_DESIGN.md), [`ARCHITECTURE.md`](.agents/team/ARCHITECTURE.md), and [`BACKLOG.md`](.agents/team/BACKLOG.md).

---

## 📊 Explore the Data Without Running Code

Want to browse the outputs directly on GitHub? Start here:

| What You Want to See | Where to Open |
| :--- | :--- |
| 📖 **Plain-English Data Dictionary** | [`data/README.md`](data/README.md) — explains every table, column, and counter/synergy sign rule |
| 🗓️ **Current Season & Rank Metadata** | [`data/processed/meta.json`](data/processed/meta.json) — live season start date, rank IDs, lanes, roles, and table sizes |
| 🏆 **Meta Tier List (Spreadsheet)** | [`data/analytics/tier_lists.csv`](data/analytics/tier_lists.csv) — hero tiers (`S+`–`D`), win rate, **Match Presence** (`pick_rate * 10`), `contest_rate`, and `meta_score` (`0–100`) |
| 🛣️ **Lane & Role Tier Lists** | [`data/analytics/tier_lists_by_lane.csv`](data/analytics/tier_lists_by_lane.csv) & [`tier_lists_by_role.csv`](data/analytics/tier_lists_by_role.csv) |
| ⚔️ **Counter & Synergy Matrices** | [`counter_matrix_base.csv`](data/analytics/counter_matrix_base.csv) & [`synergy_matrix_base.csv`](data/analytics/synergy_matrix_base.csv) |
| 📈 **Model Accuracy Report** | [`data/analytics/model_metrics.json`](data/analytics/model_metrics.json) — cross-validation error and sign accuracy |
| 🖼️ **Hero Portrait Gallery** | [`assets/hero_image_gallery.md`](assets/hero_image_gallery.md) & [`assets/heroes/`](assets/heroes/) |

> [!NOTE]
> **Reading Counter & Synergy Numbers:**  
> - **Counter (`+` / `-`)**: Positive means the hero **counters** the opponent; negative means the opponent **counters** the hero.  
> - **Synergy (`+` / `-`)**: Positive means a **strong duo**; negative means **anti-synergy** (such as double Marksman compositions).

---

## 🤖 Meet the AI Agent Team

This repository is designed, maintained, and verified by an organized **8-agent delivery team** working together and reporting to the project owner. Every release requires **independent Quality Assurance approval** before any code is pushed.

- 🏗️ **Technical Architect** — Top of the delivery hierarchy; designs system architecture, reviews UI/UX feasibility, splits features with the Business Analyst, and assigns tasks.
- 🎮 **Domain Expert** — MOBA / MLBB gaming specialist; validates rank/lane meta, counter & synergy semantics, draft rules, and player ergonomics.
- 🎨 **UI/UX Designer** — Works closely with the Domain Expert and Technical Architect to craft mobile-first wireframes, accessibility standards, and draft workflows ([`UX_DESIGN.md`](.agents/team/UX_DESIGN.md)).
- 📋 **Business Analyst** — Co-owns Feature → Story → Task planning ([`BACKLOG.md`](.agents/team/BACKLOG.md)) and audits deliverable & context documentation for continuity.
- 🔧 **Data Engineer** — Maintains polite scrapers, dataset normalization, pipeline recovery, and weekly/customized GitHub Actions refreshes.
- 🧪 **Data Science Developer** — Maintains Tier Lists, Hybrid Kit + Latent-Factor matchup models, 5v5 Draft Engine scoring, and compact web exports.
- 💻 **Front-End Developer** — Builds and maintains the static GitHub Pages dashboards, tabs, and 5v5 draft tools from the UI/UX and data contracts.
- 🛡️ **Quality Assurance (Independent Gate)** — Independently verifies linting, unit tests, data integrity, docs, and builds before signing off in [`QA_GATE.md`](.agents/team/QA_GATE.md).

Team governance and agent context documents live in [`.agents/team/`](.agents/team/CHARTER.md) and [`.agents/skills/mlbb-team/`](.agents/skills/mlbb-team/SKILL.md).

---

## 🙏 Credits & Acknowledgments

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

### Node 20 LTS Setup & Web App (`web/`)

Phase 3 (`web/`) requires **Node 20 LTS** (`node v20.9.0+` / `npm 10+`). On Windows, if `node` is installed at `C:\Program Files\nodejs\` but missing from your shell's `$env:PATH`, prepend it before running `node`/`npm` commands:
```powershell
$env:PATH = "C:\Program Files\nodejs;$env:PATH"
node -v; npm -v
```

Install dependencies, stage `data/web/*.min.json` and `assets/heroes/`, verify TypeScript + Vitest, and run or build the SPA:
```bash
cd web
npm ci              # or `npm install` on first local setup
npm run sync-static # copies ../data/web/*.min.json & ../assets/heroes/ -> web/public/
npm run typecheck   # tsc --noEmit
npm test            # vitest run (loader parity, DraftEngine golden vectors, Tier List, Draft Room, Hero Explorer & Status tests)
npm run build       # sync-static + tsc --noEmit + vite build -> web/dist/ (base: "./")
npm run dev         # sync-static + local Vite dev server
```

### Automated & Manual Refresh Workflows

All three data-writing workflows below share `concurrency: { group: repo-data-write, cancel-in-progress: false }`, grant `contents: write`, `pages: write`, and `id-token: write`, run `mlbb-ds build`, `mlbb-ds analyze`, and `mlbb-ds export-web`, expose `outputs.data_changed`, and chain [`deploy_pages.yml`](.github/workflows/deploy_pages.yml) via `workflow_call` when bot commits update `data/` or `assets/`.

| Cadence | Command / Workflow | What It Updates | Requests |
| :--- | :--- | :--- | :--- |
| **Weekly (Automated Cron `30 1 * * 0`) + Custom Dispatch** | `mlbb-ds discover --force --verify` → `sync-ranks` → optional `sync-images` / `sync-matchups` → `build` → `analyze` → `export-web` → `deploy-pages` ([`weekly_refresh.yml`](.github/workflows/weekly_refresh.yml), 9 `workflow_dispatch` inputs: `ranks`, `days`, `auto_static`, `sync_combos`, `sync_matchups`, `matchup_ranks`, `matchup_days`, `sync_images`, `force_refresh`) | Overwrites `data/raw/daily/latest/`, updates `data/processed/*`, `data/analytics/*`, `data/web/*.min.json`, and `assets/` (when `sync_images=true`), and chains `deploy_pages.yml` when `data_changed == 'true'`. | ~33+ reqs |
| **Weekly / On Revamp (Diff-Only)** | `mlbb-ds sync-images` → `build` → `analyze` → `export-web` → `deploy-pages` ([`sync_images.yml`](.github/workflows/sync_images.yml)) | Compares live CDN image URLs against `data/raw/static/image_manifest.json`, downloads **only** missing or changed images into `assets/heroes/`, rebuilds processed/analytics/web bundles, and chains `deploy_pages.yml` on change. | 1–2 reqs (0 downloads if unchanged) |
| **Manual / Seasonal / Patch** | `mlbb-ds sync-static --force --no-images --combos` + `mlbb-ds sync-matchups` + `build` + `analyze` + `export-web` → `deploy-pages` ([`seasonal_static_sync.yml`](.github/workflows/seasonal_static_sync.yml)) | Hero skills, cooldowns, lore, relations, skill combos, deep per-hero counters (`match_type=0`) & synergies (`match_type=1`), `data/analytics/*`, `data/web/*.min.json`, and chained Pages deploy on change. | On-demand |
| **GitHub Pages Deploy (Push / Dispatch / `workflow_call`)** | `npm ci && npm run build` (`sync-static` + `vite build`) → `actions/upload-pages-artifact@v3` → `actions/deploy-pages@v4` ([`deploy_pages.yml`](.github/workflows/deploy_pages.yml)) | Builds `web/dist/` and deploys to [`https://lnsdeep.github.io/MrOffscreenMVP/`](https://lnsdeep.github.io/MrOffscreenMVP/) on `main` pushes (`web/**`, `data/web/**`, `assets/heroes/**`, `deploy_pages.yml`), manual dispatch, or `workflow_call`. | 0 Moonton reqs |
| **CI Checks (Push / PR to `main`)** | Python 3.12 (`ruff check src tests`, `pytest -v`) + Node 20 (`npm ci`, `npm run typecheck`, `npm test`, `npm run build` in `web/`) ([`ci.yml`](.github/workflows/ci.yml)) | Validates Python lint/tests and frontend TypeScript, Vitest, and production build with `ci-${{ github.ref }}` concurrency. | 0 Moonton reqs |

### CLI Quick Reference

```bash
# 1. Discover live endpoints & CMS metadata (ranks, timeframes, season clock)
mlbb-ds discover --force --verify

# 2. Rank table sync across all discovered ranks & day windows (overwrites latest/)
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

# 5. Build Phase 1 datasets, run Phase 2 analytics (auto-exports web bundle by default), or export web JSONs standalone
mlbb-ds build
mlbb-ds analyze                    # Runs tier lists, matchup matrices, and export-web (--export-web default)
mlbb-ds analyze --no-export-web    # Skip compact web JSON export during analyze
mlbb-ds export-web                 # Deterministically emit data/web/*.min.json (< 200 KB gz boot; ~168–195 KB gz)

# 6. Query counter-picks & 5v5 draft win probability directly from CLI
mlbb-ds recommend --enemy "Miya" --lane gold --role Marksman --rank glory --days 7
mlbb-ds draft-eval --ally "Tigreal,Melissa,Valentina,Fanny,Terizla" --enemy "Miya,Estes,Eudora,Saber,Zilong" --rank glory --days 7

# 7. Inspect coverage, season info, and dataset shapes
mlbb-ds status
```

### Repository Map

See [`AGENTS.md`](AGENTS.md) for AI coding rules and [`data/README.md`](data/README.md) for full table schemas:

- `.github/workflows/` — `ci.yml`, `deploy_pages.yml`, `weekly_refresh.yml`, `sync_images.yml`, `seasonal_static_sync.yml`
- `src/mlbb_ds/scraper/` — CMS discovery, polite `httpx` client, circuit breakers, collectors
- `src/mlbb_ds/dataset/` — auto-evolving Parquet/CSV dataset builder & `meta.json`
- `src/mlbb_ds/analytics/` — Tier Lists, Hybrid Counter/Synergy model, 5v5 Draft Engine, and `web_export.py`
- `web/` — mobile-first React + Vite + TypeScript SPA (`scripts/sync-static.mjs`, `src/data/`, `src/engine/`, `src/state/`, `src/components/` incl. `ProvenanceBadge.tsx`, `src/views/` with `TierListView.tsx`, `DraftView.tsx`, `HeroesView.tsx`, `StatusView.tsx`, and `src/__tests__/` with `loader.test.ts`, `tierList.test.tsx`, `draftEngine.test.ts`, `draftRoom.test.tsx`, `heroesExplorer.test.tsx`, `statusView.test.tsx`)
- `data/processed/`, `data/analytics/`, & `data/web/` — normalized datasets, pre-computed analytics, and compact browser JSON bundles (`*.min.json`)
- `assets/heroes/<hero_id>/<kind>.<ext>` — hero icons, portraits, and minimap assets (`.png`, `.jpg`, `.webp`)
- `.agents/team/` & `.agents/skills/mlbb-team/` — 8-agent charter, mobile-first (`360px`–`390px`) UX spec, architecture, backlog, and QA gate

</details>
