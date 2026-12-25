<div align="center">

# ⚔️ DraftLab — MLBB Meta, Full Builds, Counters & 5v5 Draft App

**Open, zero-backend Mobile Legends: Bang Bang (MLBB) analytics pipeline, reference catalog, full 6-item build planner, and mobile-first 5v5 Draft Pick web app — powered by automated GitHub Actions & GitHub Pages.**

![Python](https://img.shields.io/badge/Python-3.12-blue?logo=python&logoColor=white)
![Node](https://img.shields.io/badge/Node-20_LTS-339933?logo=nodedotjs&logoColor=white)
![CI](https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/ci.yml/badge.svg)
![Pages](https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/deploy_pages.yml/badge.svg)
![AI Assisted](https://img.shields.io/badge/Built_with-Google_Antigravity_%2B_Gemini_4_Helium-8B5CF6)
![Live App](https://img.shields.io/badge/Live_App-DraftLab_Web_App-FBBF24)

### 🚀 Explore DraftLab Live

[🏆 **Meta Tier List**](https://lnsdeep.github.io/MrOffscreenMVP/) · [⚔️ **5v5 Draft Room**](https://lnsdeep.github.io/MrOffscreenMVP/draft/) · [🔍 **Heroes & Builds**](https://lnsdeep.github.io/MrOffscreenMVP/heroes/) · [🛡️ **Armory Catalog**](https://lnsdeep.github.io/MrOffscreenMVP/armory/items/) · [🧪 **Custom Build Lab**](https://lnsdeep.github.io/MrOffscreenMVP/build/) · [📊 **Data Trust**](https://lnsdeep.github.io/MrOffscreenMVP/status/)

</div>

> [!TIP]
> **No coding needed to use this project.** Open the live app on your phone (`360px`–`390px` primary layout) or desktop (`1280px+`), or browse clean `.csv`/`.parquet` tables and assets directly inside `data/` and `assets/`.

---

## ✨ Key Features

- 🏆 **Empirical Bayes Meta Tier Lists (`S+` to `D`)**: Live win/pick/ban stats across `Epic`, `Legend`, `Mythic`, `Mythical Honor`, `Mythical Glory+`, and `ALL` (`1d`, `3d`, `7d`, `15d`, `30d`), with client-side **Lane** (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`) and **Role** normalization, **Match Presence** (`pick_rate × 10`), **Rank Delta** comparisons, and quick `[+ Draft]` popovers.
- ⚔️ **5v5 Draft Simulator, Quick-Build Popover & Counter-Items Advisor**:
  - 10-slot flex-lane board (`allyLanes`/`enemyLanes` overrides) with rank-aware **`6` / `8` / `10` bans** (`Epic` / `Legend` / `Mythic+`).
  - Live **Win Probability Gauge** + 4-way edge breakdown (`Meta`, `Counter`, `Synergy`, `Comp` checking double Gold/Jungle/Mid, frontline, CC, and physical/magic damage split).
  - **Quick-Build Popover** on every filled slot (mobile & desktop): lazy-loads that hero's **Full 6-Item Build**, spell, emblem, talents, and situational swaps — with 1-tap **Full Builds →** and **Customize →** links.
  - **3-Tab Draft Advisor**: `Counter-Picks` · `Ban Threats` · **`Counter-Items`** (auto-recommends official **`Lifebane` Anti-Heal**, **HP-Shred / Armor & Magic Pen**, **Anti-Magic Burst**, **Anti-Crit**, and **Anti-Burst Survival** items against locked enemy heroes).
- 🔎 **Cross-Lane, Typo-Tolerant Fuzzy Hero Search Everywhere**:
  - Shared zero-dependency search ([heroSearch.ts](web/src/data/heroSearch.ts)) wired into **Draft Picker**, **Tier List**, **Hero Explorer**, and **Build Lab**.
  - Searching ignores the active lane filter (e.g., typing `Akai` while selecting `Jungle` finds Akai immediately, ranked cleanly with an `Off-lane` badge).
  - Handles acronyms (`yss` → `Yi Sun-shin`), compact names (`xborg` → `X.Borg`), and typos via Damerau-Levenshtein distance (`akay`, `balmnd`, `valntina`, `fany`).
- 🧱 **Full 6-Item Builds + Optional Situational Swaps (`134/134` Heroes)**:
  - Primary **`mlbbhub.com`** (`Patch 2.2.38a`) full **6-item builds** (`3` curated builds per hero), highlighting the **`3` Core items**, **Battle Spell + Boot Blessing**, **Lv. 60 Emblem + 3 Talents** (with icons & inline effects), total full-build gold, and **`flexItems` Optional Situational Swaps** showing *which exact item to replace* and *when to swap*.
  - Secondary **`mlbbcore.com`** ranked **Win% / Pick% core stats** preserved cleanly underneath in a collapsible summary.
- 🛡️ **Armory Reference Catalog (`/armory/`)**:
  - **All `152` Equipment Items** (`152/152` gold costs + local icons! Search, category/tier filters, clickable **`Built From`** / **`Builds Into`** recipe trees).
  - **All `12` Battle Spells** (cooldowns, unlock levels, full descriptions).
  - **All `7` Core Emblems (Lv. 60) & `26` Universal Talents** (Tier 1–3).
- 🧪 **Custom Build Lab (`/build/`) + Shareable URLs**:
  - Pick any hero, load a **Full 6-Item Meta Preset** (or build from scratch across 6 slots + spell + emblem + 3 talents).
  - Deterministic stat engine ([buildStats.ts](web/src/engine/buildStats.ts)) parses **all 23 official stat line patterns** + static Tier 1 talent bonuses — computing total gold, **`40%` / `45%` CDR cap** (with *Enchanted Talisman*), **`100%` Crit cap**, attack/defense/pen/lifesteal/MS/regen, and listing non-summed active passives separately.
  - **Copy Share Link** encodes everything into clean URL params (`?h&l&s&e&t&i`) — works identically on `/` and `/MrOffscreenMVP/` mounts!
- 🤖 **AI & Search Engine Discovery**:
  - Pre-renders **`154` `HTTP 200` static HTML pages** (`153` `sitemap.xml` URLs across `19` Wave-1 hubs incl. `/armory/{items,spells,emblems}/` & `/build/` + `134` hero pages; `/status/` `noindex`).
  - Emits compact **`/llms.txt`** + **`20` focused `/llm/*.txt` files** (rank meta, lane/role `Official GMS` counters, plus `equipment.txt`, `spells.txt`, `emblems.txt`).
- ⚡ **Sub-200 KiB Eager Boot Budget**:
  - Initial boot stays **`~165.2 KiB` gzipped** (`manifest`, `heroes`, `tier_lists`, quantized `matrices` w/ observed-edge bitsets). `hero_details.min.json`, `hero_builds.min.json`, and `reference_catalog.min.json` all load **strictly lazily** on demand with absolute `mountRoot` paths (zero SPA `pushState` 404s!).

---

## 🧭 End-to-End Architecture

| Official & Reference Sources | ➔ | Phase 1 Pipeline (`src/mlbb_ds/`) | ➔ | Phase 2 Analytics & Export | ➔ | Phase 3 Web App (`web/`) |
| :--- | :---: | :--- | :---: | :--- | :---: | :--- |
| Moonton CMS/GMS · Fandom Wiki API · `mlbbhub.com` · `mlbbcore.com` | | Polite paced collectors, diff-only icons, Parquet/CSV normalizers | | Empirical Bayes tiers, `N×N` Kit-Ridge + ALS matrices, 5v5 log-odds engine, compact JSON bundles | | React 18 + Vite + TS + Tailwind + Radix UI + TanStack Table on GitHub Pages |

---

## 📊 Data Sources & Attribution

| Source | What We Use |
| :--- | :--- |
| **[Moonton / Mobile Legends: Bang Bang](https://www.mobilelegends.com/)** | Primary official hero catalog, skills, relations, rank win/pick/ban rates, matchups, equipment/emblem/spell catalogs, patch notes & assets (`© Moonton`). |
| **[MLBB Wiki (Fandom)](https://mobile-legends.fandom.com/wiki/Mobile_Legends:_Bang_Bang_Wiki)** | Reference gap-fillers: equipment gold costs & recipes (`152/152` matched incl. `Athena's Shield` ↔ `Valkyrie's Shield`), battle spell cooldowns (`12/12`), and `26` Tier 1–3 emblem talents. |
| **[MLBB Hub (`mlbbhub.com`)](https://mlbbhub.com/)** | Curated Patch `2.2.38a` **full 6-item hero builds**, `coreItems` highlights, spells, boot blessings, emblems/talents & **`flexItems` situational swaps** (`134/134` heroes, `robots.txt: Allow: /`, avoiding `/api/`). |
| **[MLBB Core (`mlbbcore.com`)](https://mlbbcore.com/)** | Secondary ranked **Win% / Pick% core build stats** (1 polite GET/week), mapped back onto official Moonton + Fandom IDs. |

---

## 🔄 Automated & Manual Refresh Workflows (`.github/workflows/`)

All data-write workflows share `concurrency: { group: repo-data-write, cancel-in-progress: false }`, run `build` + `analyze` + `export-web`, and chain `deploy_pages.yml` automatically via `workflow_call` when data changes.

| Workflow | Schedule / Trigger | What It Does |
| :--- | :--- | :--- |
| [`weekly_refresh.yml`](.github/workflows/weekly_refresh.yml) | Cron `30 1 * * 0` (Sundays) + 9 dispatch inputs | Discovers live endpoints, syncs rank tables (+ optional static/combos/matchups/images/`--force`), rebuilds analytics & web bundle. |
| [`weekly_reference_sync.yml`](.github/workflows/weekly_reference_sync.yml) | Cron `0 2 * * 3` (Wednesdays) + 5 dispatch inputs (`include_third_party`, `include_builds`, `include_full_builds`, `sync_icons`, `force_refresh`) | Syncs official CDN equip/emblem/spell/patches, Fandom gap-fillers, `mlbbcore.com` WR% cores, **`mlbbhub.com` full 6-item + `flexItems` builds**, and diff-only icons in `assets/reference/`. |
| [`sync_images.yml`](.github/workflows/sync_images.yml) | Cron `0 3 * * 0` + manual `force` | Diff-only hero image downloads into `assets/heroes/<hero_id>/<kind>.<ext>`. |
| [`seasonal_static_sync.yml`](.github/workflows/seasonal_static_sync.yml) | Manual (`workflow_dispatch`) | Full seasonal/patch static details, skill combos & deep per-hero matchups. |
| [`deploy_pages.yml`](.github/workflows/deploy_pages.yml) | Push to `main`, manual, & `workflow_call` | Builds `web/`, stages assets + SEO/LLM files, and deploys to GitHub Pages. |
| [`ci.yml`](.github/workflows/ci.yml) | Push / PR on `main` | Python 3.12 (`ruff` + `pytest`) & Node 20 (`typecheck` + `vitest` + `build`). |

---

## 🛠️ Local Quick Start

### Python Pipeline (`mlbb-ds`)
```powershell
python -m venv .venv
.\.venv\Scripts\pip install -e ".[dev,parquet]"

# Refresh reference data (official + Fandom + mlbbcore + mlbbhub full 6-item builds)
.\.venv\Scripts\mlbb-ds.exe discover --force --verify
.\.venv\Scripts\mlbb-ds.exe sync-reference --third-party --builds --full-builds --icons

# Normalize tables, run analytics, export < 200 KiB web bundles
.\.venv\Scripts\mlbb-ds.exe build
.\.venv\Scripts\mlbb-ds.exe analyze --export-web

# Lint & test
.\.venv\Scripts\ruff.exe check src tests
.\.venv\Scripts\pytest.exe -v
```

### Web App (`web/`, Node 20 LTS)
```powershell
$env:PATH = "C:\Program Files\nodejs;$env:PATH"  # Windows if node isn't on PATH
cd web
npm ci
npm run dev        # local Vite server
npm run typecheck  # tsc --noEmit
npm test           # Vitest suites
npm run build      # sync-static + typecheck + vite build + SEO/LLM prerender
```

---

## 🤖 Built With Google Antigravity & 8-Agent Team

This project is architected, implemented, documented, and independently QA-gated inside **Google Antigravity** using:
- **Gemini 4 Helium** — Primary AI reasoning & engineering model powering architecture, MOBA domain analysis, pipelines, statistical modeling, UI/UX design, documentation, and verification.
- **8-Agent Delivery Team** ([`.agents/skills/mlbb-team/SKILL.md`](.agents/skills/mlbb-team/SKILL.md)): `Technical Architect`, `Domain Expert`, `UI/UX Designer`, `Business Analyst`, `Quality Assurance` *(independent push veto in [`.agents/team/QA_GATE.md`](.agents/team/QA_GATE.md))*, `Data Engineer`, `Data Science Developer`, and `Front-End Developer`.

For full schemas and join contracts, see [`data/README.md`](data/README.md) and [`AGENTS.md`](AGENTS.md).
