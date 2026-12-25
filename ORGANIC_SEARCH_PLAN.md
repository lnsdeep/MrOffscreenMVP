# Organic Search Implementation Plan — Non-Branded MLBB Queries (`MrOffscreenMVP`)

> **How to use this file in a new chat**: Start a new chat and say:  
> `/mlbb-team Implement ORGANIC_SEARCH_PLAN.md step by step (Phase 1 -> Phase 5), verify all checks, update docs, and record QA_GATE.md sign-off before pushing.`

---

## Goal Description

Eliminate the **0-result** organic search visibility problem for `https://lnsdeep.github.io/MrOffscreenMVP/` strictly using **changes inside the site and GitHub repository** — targeting **non-branded MLBB player queries** (*hero counters*, *meta tier lists*, *5v5 draft calculator*) without begging Google or relying on external outreach.

Based on the completed 8-agent `/mlbb-team` debate, this plan fixes four observed root causes:
1. **Invisible single-URL architecture**: Hash routing (`#/tier-list`, `#/draft`, `#/heroes`, `#/status`), 1-URL `sitemap.xml`, `createRoot` blanking pre-rendered HTML into `<BootSkeleton />`, missing `<h1>` in `TierListView.tsx`, and hero profiles rendered as `<button>` instead of `<a href>`.
2. **Brand-first metadata & generic repo anchors**: `<title>`, `<h1>`, `og:title`, and `README.md` lead with unknown brand names (`DraftLab`, `MrOffscreenMVP`) and generic `"Live App"` links; `web/index.html` hardcodes `<link rel="canonical">` and `og:url` to `/`.
3. **Noisy matchup data & thin-content risk**: Cross-lane threats (`Estes`, `Floryn`) appear as EXP counters to `Masha`; same-lane Mid Mages appear as synergies for `Zhuxin`; `synergy_model` is 92.4% imputed (`1,330/17,556`); `counter_model` `val_rmse` (`0.0393`) trails `baseline_rmse` (`0.0350`); `hero_combos` has `0` rows; `hero_details.min.json` leaks raw `<font>`/`<1005>` tokens behind lazy load.
4. **Formula drift, stale slice & mobile fold risk**: `scoreLaneGroup()` in `generate-seo-llms.mjs` diverges from `tier_list.py` / `loader.ts`; matrix lookup hardcodes `"glory:1"` instead of `"glory:7"`; the injected 9-column fallback `<table>` lacks overflow wrapping on `360×800`.

---

## User Review Required

> [!IMPORTANT]
> **Key Architecture Decision**: This plan keeps `web/vite.config.ts` at **`base: "./"`** (no hardcoded `/MrOffscreenMVP/` path) and emits real **`HTTP 200` static directory HTML pages** in `web/dist/` (e.g., `dist/draft/index.html`, `dist/tier-list/gold-lane/index.html`, `dist/heroes/masha/index.html`). Depth-aware relative rewriting (`./`, `../`, `../../`) plus `<meta name="app-base">` preserves single-artifact dual-mount portability across both `/` and `/MrOffscreenMVP/`.
> We explicitly **reject** the `BrowserRouter` + `404.html` redirect trick because GitHub Pages returns HTTP `404`, telling Googlebot to drop the URL.

> [!WARNING]
> **No 133-Hero Link Spam in `README.md`**: `README.md` gets only **4–6 natural, task-descriptive links** to the core HTML hubs (`Mythical Glory+ Tier List`, `EXP & Gold Lane Meta`, `5v5 Draft Simulator`, `Hero Counters Directory`). Do **not** dump 133 hero links into `README.md`.

---

## Open Questions (Recommended Defaults Pre-Selected)

Before executing in the new chat, confirm or override these 4 defaults:

1. **Wave 1 Hubs vs. Quality-Gated Hero Pages**  
   *Default*: Ship **Wave 1 Hubs** (`/`, `/draft/`, `/heroes/`, 5 Lane Hubs, 6 Rank Hubs = 14 URLs) **and** emit `/heroes/<slug>/index.html` for all 133 heroes, adding a hero to `sitemap.xml` (`index, follow`) **only if** it passes the build-time quality gate (`cleanedSkills >= 3 && observedCounters >= 3 && laneMatchedCounters >= 1`, `Official GMS` only). Sparse heroes get `noindex, follow`.
2. **Naming Order**  
   *Default*: Move `DraftLab` / `MrOffscreenMVP` to the **end** of `<title>`, `og:title`, and `README.md` headings so MLBB player queries lead (e.g., `MLBB Gold Lane Tier List — Mythical Glory+ Win & Ban Rates | DraftLab`).
3. **Weekly Matchup Freshness**  
   *Default*: Keep `weekly_refresh.yml` polite (`~30` requests/week, `sync_matchups: false`), fix the generator lookup to `"glory:7"`, and display split dates (`Meta & Top Counters` vs `Deep Matchups`). Optionally add a monthly cron if desired later.
4. **`/status/` Indexation**  
   *Default*: Exclude `/status/` from `sitemap.xml` and mark any standalone `/status/index.html` as `noindex, follow`.

---

## Architecture Overview

```mermaid
flowchart LR
    A["src/mlbb_ds/analytics/web_export.py<br/>(Clean skill tokens once)"] --> B["data/web/*.min.json"]
    B --> C["web/scripts/sync-static.mjs<br/>(Stage JSON + assets + /llm/*.txt)"]
    C --> D["vite build<br/>(base: './' SPA bundle)"]
    D --> E["generate-seo-llms.mjs --prerender<br/>(Emit HTTP 200 HTML hubs + gated /heroes/<slug>/ + sitemap.xml)"]
    E --> F["web/dist/<br/>(Dual-mount safe: '/' & '/MrOffscreenMVP/')"]
```

---

## Proposed Changes

### Component 1 — Python Web Export Hygiene (`src/mlbb_ds/analytics/`)

Strip `<font>` markup and expand `<1005>`–`<1999>` stat tokens once during export so both static HTML pre-rendering and React receive clean text without duplicating regexes.

#### [MODIFY] [web_export.py](file:///c:/Users/mrper/MrOffscreenMVP/src/mlbb_ds/analytics/web_export.py)
- Add `_format_skill_desc(raw: str) -> str` helper matching `STAT_TOKEN_MAP` from `web/src/views/HeroesView.tsx:70-93`:
  - `<1005>` → `Max HP`, `<1020>` → `Physical Attack`, `<1030>` → `Magic Power`, `<1060>` → `Physical Defense`, `<1070>` → `Magic Defense`, `<1997>` → `HP`, `<1998>` → `Lost HP`, `<1999>` → `Hybrid Defense`.
  - Strip `</?font\b[^>]*>` case-insensitively and normalize blank lines.
- Apply `_format_skill_desc` inside `_build_hero_details_payload()` (`web_export.py:346`) on `skill_desc`.
- Re-run `mlbb-ds export-web` so `data/web/hero_details.min.json` is clean and deterministic.

#### [MODIFY] [test_web_export.py](file:///c:/Users/mrper/MrOffscreenMVP/tests/test_web_export.py)
- Add unit test asserting exported `hero_details.min.json` contains zero `<font` tags and zero `<1005>`/`<1020>`/`<1030>`/`<1060>`/`<1070>`/`<1997>`/`<1998>`/`<1999>` tokens.

---

### Component 2 — Static Pre-Renderer, Parity Fixes & Quality Gate (`web/scripts/`, `web/package.json`)

This is the core SEO engine. Keep `vite build` output portable with `base: "./"`.

#### [MODIFY] [generate-seo-llms.mjs](file:///c:/Users/mrper/MrOffscreenMVP/web/scripts/generate-seo-llms.mjs)
1. **Fix `scoreLaneGroup()` parity (lines 145–188)**:
   - Update weights from `0.55 / 0.30 / 0.15` to **`0.52 / 0.30 / 0.18`** to match `web/src/data/loader.ts:231` and `src/mlbb_ds/analytics/tier_list.py`.
   - Replace linear min-max scaling with second z-score + logistic transform: `Math.round((100 / (1 + Math.exp(-sliceZ[i] * 1.15))) * 100) / 100` (matching `loader.ts:234-238`).
   - Add tie-breaker `(b.metaScore - a.metaScore) || (b.smoothedRaw - a.smoothedRaw) || (a.heroId - b.heroId)`.
2. **Fix matrix slice lookup & split freshness dates**:
   - In `buildCountersGroupTxt()` (line 380), change `buildMatrixLookup(matrices, "glory:1")` to **`buildMatrixLookup(matrices, "glory:7")`** so it reads the actual `hero_matchups` slice.
   - Add helper `formatSeasonWeek(manifest)` converting `season_start_iso` + `last_updated_utc` into human-readable text (e.g., `Season Week 12 · Dec 2026`) alongside split dates (`Meta & Top Counters` vs `Deep Matchups`).
3. **Domain-clean counters & synergies (used for both `/llm/*.txt` and pre-rendered HTML)**:
   - **Split Counters**: Separate **`Direct Lane Counters`** (opponents sharing at least one lane in `hero.lanes`) from **`Teamwide Threats`** (cross-lane heroes such as Roam healers `Estes`, `Floryn`).
   - **Draft-Valid Synergies**: Filter out allies sharing a **non-flex core lane** (`mid`, `gold`, `jungle`) when that would create a double-Mid / double-Gold / double-Jungle violation.
   - **Suppress `Kit Model Est.` from SEO headlines**: Only emit **`Official GMS`** (`observed === true`) edges in static HTML / SEO headline lists. (Keep imputed edges inside the interactive `#/draft` engine.)
   - **Dampen extreme `+15.0%` low-pick spikes**: Flag or down-rank low-`pick_rate` clipped outliers when sorting headline counters.
4. **Hero slug helper**:
   - `heroSlug(name)` → lowercase alphanumeric kebab-case (e.g., `"Yi Sun-shin"` → `"yi-sun-shin"`, `"Popol and Kupa"` → `"popol-and-kupa"`, `"X.Borg"` → `"x-borg"`). Verify zero slug collisions across all 133 heroes (throw build error on collision).
5. **Emit `HTTP 200` Static HTML Directory Pages (`--prerender` / replacing `--inject-dist`)**:
   - Read built `web/dist/index.html` as the HTML template (with its hashed CSS/JS bundle tags).
   - For each page at directory depth `d` (`0` for `/`, `1` for `/draft/`, `2` for `/tier-list/gold-lane/` or `/heroes/masha/`):
     - Prefix relative asset URLs (`./assets/...`, `./llms.txt`, `./llm/...`) with `d === 0 ? "./" : "../".repeat(d)`.
     - Inject `<meta name="app-base" content="${prefix}" />` into `<head>`.
     - Rewrite `<title>`, `<meta name="description">`, `<meta name="robots">`, `<link rel="canonical">`, `<meta property="og:url">`, `<meta property="og:title">`, `<meta property="og:description">`, `<meta name="twitter:title">`, `<meta name="twitter:description">`, and page-specific JSON-LD (`WebApplication`, `BreadcrumbList`, `ItemList`, visible `FAQPage`).
     - Inject **overflow-safe** (`overflow-x:auto`) semantic HTML inside `<div id="root">...</div>`:
       - **Wave 1 Core Hubs (`index, follow`, in `sitemap.xml`)**:
         - `/` (`dist/index.html`): Top 25 Mythical Glory+ table + rank divergence note + links to hubs.
         - `/draft/` (`dist/draft/index.html`): `MLBB 5v5 Draft Calculator & Counter Picker | DraftLab` + 4-term formula summary + rank-aware `6/8/10` ban FAQ.
         - `/heroes/` (`dist/heroes/index.html`): Complete directory of all 133 heroes with real `<a href="./<slug>/">` links.
         - `/tier-list/{exp,mid,roam,jungle,gold}-lane/` (5 pages): Full lane-normalized tier table using fixed `scoreLaneGroup()`.
         - `/tier-list/{epic,legend,mythic,honor,glory,all}/` (6 pages): Full Top 30 rank-specific tier table + Top 5 per lane.
       - **`/status/` (`dist/status/index.html`)**: `noindex, follow`, excluded from `sitemap.xml`.
       - **Wave 2 Quality-Gated Hero Pages (`/heroes/<slug>/index.html`)**:
         - Load `data/web/hero_details.min.json` inside `generate-seo-llms.mjs` **only at build time** (never bundled into client boot JS).
         - Evaluate gate: `cleanedSkills >= 3 && observedCounters >= 3 && laneMatchedCounters >= 1`.
         - Pass → `robots: index, follow` and add to `sitemap.xml`.
         - Fail → `robots: noindex, follow` (still deep-linkable for SPA users, omitted from `sitemap.xml`).
         - Omit `combos` boilerplate when `combos.length === 0`.
6. **Upgrade `buildSitemapXml()`**:
   - Accept the generated list of `index, follow` routes (Wave 1 Hubs + Wave 2 passing heroes; **no** `/status/`, **no** `noindex` heroes).
   - Keep strict W3C `xsi:schemaLocation` `<urlset>`.

#### [MODIFY] [package.json](file:///c:/Users/mrper/MrOffscreenMVP/web/package.json)
- Ensure `build` script runs:  
  `"build": "node scripts/sync-static.mjs && tsc --noEmit && vite build && node scripts/generate-seo-llms.mjs --inject-dist"`  
  (keeping `--inject-dist` flag compatible or renaming to `--prerender` and updating any tests/docs that reference it).

#### [MODIFY] [index.html](file:///c:/Users/mrper/MrOffscreenMVP/web/index.html)
- Lead `<title>`, `og:title`, and `twitter:title` with player intent (`MLBB Meta Tier List, Hero Counters & 5v5 Draft Calculator | DraftLab`).
- Remove hardcoded `133` from `<title>` (prevents stale counts on hero releases).
- Remove `<meta name="keywords">` (ignored by Google).
- Leave `<link rel="canonical">` and `og:url` as defaults overridden per page during pre-rendering.

---

### Component 3 — Client Boot Base Path, Clean Path Routing & Progressive Hydration (`web/src/`)

Keep SPA navigation fast (`0 ms` client transitions, preserved `localStorage` draft state) and dual-mount safe (`/` and `/MrOffscreenMVP/`).

#### [MODIFY] [loader.ts](file:///c:/Users/mrper/MrOffscreenMVP/web/src/data/loader.ts)
- Add `resolveAppBasePath(): string` reading `<meta name="app-base" content="..." />` once at boot (fallback `"./"`), so `loadBootBundle()` and `loadHeroDetails()` always fetch `${APP_BASE_PATH}data/web/...` even after navigating via `history.pushState` from `/MrOffscreenMVP/heroes/masha/` to `/MrOffscreenMVP/draft/`.
- Ensure `getHeroImage()` prefixes `./assets/...` paths with `APP_BASE_PATH`.

#### [MODIFY] [router.ts](file:///c:/Users/mrper/MrOffscreenMVP/web/src/state/router.ts)
- Extend route state to parse **clean path routes** relative to boot mount root (`/`, `/draft/`, `/heroes/`, `/heroes/<slug>/`, `/tier-list/<lane-or-rank>/`, `/status/`).
- Preserve **hash-route backward compatibility**: if someone visits `#/draft`, `#/tier-list`, `#/heroes`, or `#/status`, normalize with `window.history.replaceState` to the clean path route.
- Use `history.pushState` on in-app navigation and listen to `popstate` so browser Back/Forward works cleanly.
- Expose parsed route params (`selectedHeroSlug`, `selectedLane`, `selectedRank`) so deep-linked static pages hydrate directly into the matching hero/lane/rank view.

#### [MODIFY] [App.tsx](file:///c:/Users/mrper/MrOffscreenMVP/web/src/App.tsx)
- Read `APP_BASE_PATH` once via `resolveAppBasePath()` and pass it to `loadBootBundle` / `loadHeroDetails`.
- Avoid flashing blank `<BootSkeleton />` when pre-rendered fallback HTML is present in `#root` on initial load — keep lightweight loading indicator non-destructive or hydrate quickly without losing the DOM structure on initial render.
- Keep `360×800` interactive tool above the fold; place concise below-the-fold methodology & FAQ `<details>` above `<footer>`.

#### [MODIFY] [ContextBar.tsx](file:///c:/Users/mrper/MrOffscreenMVP/web/src/components/ContextBar.tsx) & [BottomNav.tsx](file:///c:/Users/mrper/MrOffscreenMVP/web/src/components/BottomNav.tsx)
- Update nav `<a>` links to point to real clean paths (`${APP_BASE_PATH}`, `${APP_BASE_PATH}draft/`, `${APP_BASE_PATH}heroes/`, `${APP_BASE_PATH}status/`) and intercept clicks with `e.preventDefault()` + `onNavigate(...)` for instant SPA transitions.

#### [MODIFY] [TierListView.tsx](file:///c:/Users/mrper/MrOffscreenMVP/web/src/views/TierListView.tsx)
- Add a compact, single-line semantic **`<h1>`** matching the active rank/lane intent (e.g., `MLBB Mythical Glory+ Meta Tier List`) visible on both mobile and desktop without pushing cards below the fold.
- Sync active lane/rank filter from route params when landing on `/tier-list/gold-lane/` or `/tier-list/epic/`.

#### [MODIFY] [HeroesView.tsx](file:///c:/Users/mrper/MrOffscreenMVP/web/src/views/HeroesView.tsx)
- Convert hero grid cards and Top 10 matchup rows from `<button type="button">` to real **`<a href="${APP_BASE_PATH}heroes/${slug}/">`** links with `onClick` `preventDefault()` interception so crawlers can discover every hero page while users keep instant SPA drawer/split-pane UX.
- Split Top 10 Counters into **Direct Lane Counters** vs **Teamwide Threats** to match the pre-rendered HTML and `/llm/*.txt` files.
- Open the matching hero automatically when `selectedHeroSlug` is present in the route.
- Keep existing `formatSkillDescription()` as a harmless defensive fallback (or simplify once Python export cleans tokens).

---

### Component 4 — Repository Metadata & Docs Continuity

Follow the repository's mandatory BA + QA Documentation & Agent Context Rule.

#### [MODIFY] [README.md](file:///c:/Users/mrper/MrOffscreenMVP/README.md)
- Lead the H1/subtitle with MLBB player-query phrasing (`MLBB Meta Tier List, Hero Counters & 5v5 Draft Simulator — MrOffscreenMVP`).
- Replace generic `"Live App"` / `"Open Live Web App"` anchors with **4–6 descriptive deep links** to the new `HTTP 200` static HTML hubs:
  - `Mythical Glory+ Meta Tier List`
  - `EXP & Gold Lane Tier Rankings`
  - `5v5 MLBB Draft Calculator`
  - `Hero Counters & Synergies Directory`
  - `Epic vs Glory+ Rank Tier Comparison`
- Update the 4-view section from `#/...` hash links to clean path URLs.
- *(Manual GitHub UI step for owner)*: Set GitHub repo **About** description and **Topics**: `mobile-legends`, `mlbb`, `mlbb-tier-list`, `draft-simulator`, `esports-analytics`.

#### [MODIFY] [AGENTS.md](file:///c:/Users/mrper/MrOffscreenMVP/AGENTS.md), [ARCHITECTURE.md](file:///c:/Users/mrper/MrOffscreenMVP/.agents/team/ARCHITECTURE.md), [UX_DESIGN.md](file:///c:/Users/mrper/MrOffscreenMVP/.agents/team/UX_DESIGN.md), [BACKLOG.md](file:///c:/Users/mrper/MrOffscreenMVP/.agents/team/BACKLOG.md), [QA_GATE.md](file:///c:/Users/mrper/MrOffscreenMVP/.agents/team/QA_GATE.md)
- Record the clean static pre-render architecture, `app-base` dual-mount contract, quality-gated `/heroes/<slug>/` rules, updated `scoreLaneGroup` parity, and QA verification evidence.

---

## Verification Plan

### Automated Tests
1. **Python lint, tests & export regeneration** (repo root):
   ```powershell
   .\.venv\Scripts\ruff.exe check src tests
   .\.venv\Scripts\pytest.exe -v
   .\.venv\Scripts\mlbb-ds.exe export-web
   ```
   Confirm `hero_details.min.json` contains zero `<font` tags or `<1005>`–`<1999>` tokens.

2. **Web typecheck, unit tests & production build** (`web/`, with Node 20 LTS on `PATH`):
   ```powershell
   $env:PATH = "C:\Program Files\nodejs;$env:PATH"
   Push-Location web
   npm run typecheck
   npm test
   npm run build
   Pop-Location
   ```
   Add/update Vitest assertions covering:
   - `scoreLaneGroup()` parity vs `loader.ts` `scoreTierGroup()` (`max_err <= 0.01`).
   - `counters-exp.txt` / `counters-mage.txt` lane-split counters, no double-Mid synergies, `Official GMS` only in SEO headlines, `"glory:7"` slice lookup.
   - `generate-seo-llms.mjs` emits expected Wave 1 HTML hubs, quality-gated Wave 2 `/heroes/<slug>/index.html`, unique per-page `<link rel="canonical">`, `noindex, follow` on `/status/` and sparse heroes, and valid `sitemap.xml` with zero `/status/` or `noindex` URLs.
   - `resolveAppBasePath()` and `router.ts` clean path + `#/` hash redirect handling.

3. **Sitemap XML & pre-rendered HTML spot checks**:
   ```powershell
   .\.venv\Scripts\python.exe -c "import xml.etree.ElementTree as ET; r=ET.parse('web/dist/sitemap.xml').getroot(); print('urls:', len(r), 'status_present:', any('/status' in (u[0].text or '') for u in r))"
   ```
   Assert `status_present: False` and `urls > 14`.

### Manual & Browser Verification (Playwright / Preview)
- Serve `web/dist/` on **both** `/` and `/MrOffscreenMVP/` mounts.
- Verify `360×800` and `1280×800` viewports across `/`, `/draft/`, `/tier-list/gold-lane/`, `/heroes/`, and `/heroes/masha/`:
  - `scrollWidth <= clientWidth` (zero horizontal overflow, including pre-hydration fallback `<table>`).
  - Interactive Tier List / Draft Board remains above the fold on `360×800` (SEO copy below fold).
  - Direct load of `/MrOffscreenMVP/heroes/masha/` returns `HTTP 200`, loads `manifest.min.json` and hero portraits from `${APP_BASE_PATH}`, and opens Masha's detail view immediately.
  - Visiting `#/draft` redirects cleanly to `/draft/` while preserving `localStorage` draft state.
  - Zero console, page, or 404 errors; `hero_details.min.json` stays lazy (not fetched on `/` or `/heroes/` grid mount).
- Record final **Domain Expert** spot-check (checking `Masha`, `Zhuxin`, `EXP Lane`, `Gold Lane`) and **Quality Assurance `APPROVED`** sign-off in `.agents/team/QA_GATE.md` before pushing to `origin`.
