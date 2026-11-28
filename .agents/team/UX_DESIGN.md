# MrOffscreenMVP — Phase 3 Web App UI/UX Specification (`UX_DESIGN.md`)

**Author**: UI/UX Designer (co-designed with Domain Expert)  
**Target**: `web/` (Vite + TypeScript static SPA on GitHub Pages)  
**Status**: Architect Feasibility Approved (Ready for BA Backlog Sync & FE Implementation)  
**Upstream Contracts**: `.agents/team/ARCHITECTURE.md` (§5), `.agents/team/BACKLOG.md` (`F3`, `F4`), `data/processed/meta.json`

---

## 1. Design Principles & Mobile-First Player Journey

### Core UX Principles
1. **Live-Draft Speed (<= 2 Taps)**: During an active MLBB ranked draft (~25–30s pick timer), players hold their phone one-handed. Primary actions (switch tab, filter by lane, pick/ban a hero, inspect top counter) must execute in **<= 2 taps** within the lower 60% thumb zone.
2. **Zero Clutter, High Signal**: Surface `tier` (`S+`–`D`), `meta_score`, `smoothed_win_rate`, and net counter/synergy lift immediately; defer lore, skill descriptions, and model diagnostics to drill-down/secondary tabs.
3. **Domain-Authentic Clarity**: Preserve MLBB sign conventions (`+` = advantage/counters enemy or strong ally duo; `−` = countered by enemy or anti-synergy) and lane order (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`).
4. **Zero-Server Static Speed**: Initial boot renders from eager `data/web/` bundles (`< 200 KB` gzipped); `hero_details.min.json` loads lazily only on Hero Explorer detail open.

### Primary User Journeys
| Persona | Context | <= 2-Tap Flow |
| :--- | :--- | :--- |
| **Live Ranked Mobile Player** | In MLBB lobby ban/pick countdown on phone | Open `#/draft` (or tap **Add to Draft** from `#/tier-list`) → Tap Enemy slot → Tap/search hero → Instant **Counter-Pick** & **Ban Advisor** updates below |
| **Meta Climber** | Pre-queue check on mobile/desktop | Lands on `#/tier-list` (defaults: `glory`, `7d`) → Tap lane chip (`Gold` / `Jungle` / etc.) → Optionally toggle **Rank Delta** (`vs Epic`) to spot high-elo risers |
| **Hero Learner / Analyst** | Studying matchups, combos, or model trust | Open `#/heroes` → Tap hero portrait (`head.<ext>`) → Inspect lazy-loaded kit, Top 10 Counters/Countered-By/Synergies, & conditional combos; check `#/status` for CV trust |

---

## 2. Information Architecture & Hash-Routed Navigation

### Persistent Top Context Bar (Sticky, `height: 52px` mobile / `56px` desktop)
Visible across all 4 tabs so rank/window context never resets when switching views:
- **Brand Mark**: Compact `MLBB DraftLab` badge + active route title.
- **Rank Tier Selector**: Compact `<select>` / pill dropdown populated from `manifest.min.json` (`ranks` + `rank_labels`).
  - **Default**: `glory` (*Mythical Glory+*), with 1-tap quick switch to `mythic` (*Mythic*), `honor` (*Mythical Honor*), `legend` (*Legend*), `epic` (*Epic*), `all` (*ALL*).
- **Timeframe Selector**: Segmented pills / compact select (`1d`, `3d`, `7d`, `15d`, `30d` from `manifest.timeframes`).
  - **Default**: `7` (*7d*).
- **Data Freshness Badge**: Tappable status pill (`Updated Xh/Xd ago` from `manifest.last_updated_utc`) linking directly to `#/status` (green if `< 8d`, amber if `8–14d`, rose if `> 14d`).

### 4 Hash-Routed Views (`window.location.hash`)
| Route | Label | Mobile Bottom Nav (`<= 767px`) | Desktop Top Nav (`>= 768px`) |
| :--- | :--- | :--- | :--- |
| `#/tier-list` *(default)* | **Meta** | Fixed bottom bar (4 equal tabs, `60px` + `env(safe-area-inset-bottom)`) | Inline top header tabs next to context selectors |
| `#/draft` | **Draft** | Fixed bottom bar | Inline top header tabs |
| `#/heroes` | **Heroes** | Fixed bottom bar | Inline top header tabs |
| `#/status` | **Trust** | Fixed bottom bar | Inline top header tabs |

> **Routing Rule**: All routes use hash URLs (`#/tier-list`, etc.) and `./`-relative asset paths so deployment works identically at `/` and `https://<user>.github.io/<repo>/`.

---

## 3. Screen-by-Screen Wireframes & Interaction States

### Tab 1: Meta Tier List (`#/tier-list`)
**Data Sources**: `tier_lists.min.json` (`<rank>:<days>` + `lane_tiers` + `role_tiers`), `heroes.min.json`, `manifest.min.json` (`lanes`).

```text
+-------------------------------------------------------+
| [MLBB DraftLab]  [Glory+ v] [7d v]   [● 2d ago ->]   |  <- Sticky Context Bar
+-------------------------------------------------------+
| Lane: [All] [EXP*] [Mid*] [Roam*] [Jgl*] [Gold*]     |  <- Horizontal scroll chips w/ lane icons
| Role: [All Roles v]   [🔍 Search hero...]  [Δ vs: Off v]| <- Rank-Delta toggle (Off / vs Epic / vs 30d)
+-------------------------------------------------------+
| Sort: [Tier/Score v] [Win%] [Pick%] [Ban%] [Contest%] |
+-------------------------------------------------------+
| [S+] Belerick      Roam · Tank     Score 92.6  +Δ4.1  |
|      WR 51.7% | Pres 16.0% | Ban 56.4% | Cst 72.4% [+Draft] |
|-------------------------------------------------------|
| [S+] Obsidia       Gold · Marksman Score 94.7  -Δ1.2  |
|      WR 52.2% | Pres 20.0% | Ban 56.3% | Cst 76.3% [+Draft] |
+-------------------------------------------------------+
```
**Behavior & Interaction States**:
- **View Modes**:
  - `All` lane: uses global slice rankings (`tier_lists.min.json`).
  - Specific lane (`exp`, `mid`, `roam`, `jungle`, `gold`): switches immediately to `lane_tiers[lane]` so scores/tiers normalize against lane peers; lane chips render official lane icon URLs (`manifest.lanes[id].icon`) with crisp inline SVG fallback if offline/blocked (no `assets/lanes/` sync needed).
  - Role filter (`Tank`, `Fighter`, `Assassin`, `Mage`, `Marksman`, `Support`): filters rows; optional "Score by Role" toggle uses `role_tiers[role]`.
- **Pick Share vs Match Presence Display**: Raw `pick_rate` in `tier_lists.min.json` stays normalized hero share (`sum ≈ 1.0` across 133 heroes) for exact `tier_lists.csv` parity; the UI displays **Match Presence (`Pres%`)** = `pick_rate * 10` (summing to `~10.0`, i.e., 10 picks per match) alongside `Ban%` (`ban_rate`) and **Contest (`Cst%`)** = `clip(pick_rate * 10 + ban_rate, 0, 1)` (with raw `Share` shown in tooltip/sub-label), aligning visually with `F2-S1`.
- **Visual Tiers**: `S+`, `S`, `A`, `B`, `C`, `D` rendered as high-contrast pill badges; desktop shows sortable dense table (`max-width: 1200px`), mobile renders stacked 2-line hero cards (`>= 44px` tap area).
- **Rank-Delta Comparison Toggle**: Dropdown (`Off`, `vs Epic`, `vs Legend`, `vs Mythic`, `vs 30d`). When active, displays `Δ Score` (e.g., `+6.4` Emerald / `-4.2` Rose) and `Δ WR` (`+1.8%`) comparing active slice minus baseline slice.
- **Quick "Add to Draft" Action**: `[+ Draft]` button on each row/card opens a tiny popover (`Blue Pick` / `Red Pick` / `Ban`) or 1-tap adds to next open Ally/Enemy slot and navigates/badges `#/draft`.
- **Empty State**: Search/filter returning 0 heroes shows `"No heroes match '<query>' in <Lane/Role>"` + `Reset Filters` button.

---

### Tab 2: 5v5 Draft Room & Counter/Ban Advisor (`#/draft`)
**Data Sources**: `heroes.min.json`, `tier_lists.min.json`, `matrices.min.json` (base Int16 + active `slice_overrides`), client-side `DraftEngine` (`web/src/engine/draftEngine.ts`).

```text
+-------------------------------------------------------+
| DRAFT BOARD   [Bans: 6 | 10*]  [Swap Sides] [Reset]  |
+-------------------------------------------------------+
| BLUE BANS: [x][x][x][ ][ ]   RED BANS: [x][x][ ][ ][ ]|  <- 3 or 5 slots/side (6 vs 10 ban toggle)
+-------------------------------------------------------+
| BLUE (ALLY) 54.8%  [=========|========]  45.2% RED   |  <- Win Probability Bar
| Edges: Meta +0.18 | Counter +0.24 | Syn +0.09 | Comp -0.14 |
| Warnings: [⚠ Double Gold Lane] [⚠ No CC]             |  <- Comp Warning Pills
+-------------------------------------------------------+
| Lane    | BLUE (ALLY)         | RED (ENEMY)           |
| [EXP]   | [+ Pick EXP]        | [Terizla       ×]     |
| [Mid]   | [Valentina      ×]  | [+ Pick Mid]          |
| [Roam]  | [Tigreal        ×]  | [Estes         ×]     |
| [Jgl]   | [+ Pick Jungle]     | [Fanny         ×]     |
| [Gold]  | [Melissa        ×]  | [+ Pick Gold]         |
+-------------------------------------------------------+
| ADVISOR: [Counter-Picks (Ally)] [Ban Threats]         |  <- Advisor Mode Tabs
| Filter Lane: [All][EXP][Mid][Roam][Jgl][Gold]         |
| 1. [Phoveus]  S  +3.4% ΔWin  Ctr +0.028 [Official GMS] [+]|
|    vs Fanny (+0.031) · Syn +0.012                        |
| 2. [Khufra]   A  +2.9% ΔWin  Ctr +0.024 [Kit Model Est.][+]|
+----------------------------------------------------------+
```
**Behavior & Interaction States**:
- **10-Slot Lane Board (Flex-Pick Slot Parity)**: Fixed 5-row lane grid (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`) side-by-side on both mobile and desktop (compact horizontal split on mobile: Ally left / Lane icon center / Enemy right) so all 10 slots fit in one screen without scrolling!
  - Flex picks are allowed in any slot; assigned slot lanes (`ally_lanes` / `enemy_lanes`) are passed into `predictDraft` / Python `DraftEngine` (`primary_lane` fallback when omitted/unassigned), preventing false `Double Lane` penalties on legitimate flex picks while keeping exact `±2e-4` parity. Clicking an empty lane slot pre-filters the Hero Picker modal/drawer *and* Advisor to that lane (with a `Show All Heroes` toggle).
- **6-Ban vs 10-Ban Toggle**:
  - `6 Bans` (3 Blue + 3 Red — `epic`/`legend` standard) vs `10 Bans` (5 Blue + 5 Red — `mythic`/`honor`/`glory`/`all` standard). Rank changes auto-default to `10 Bans` (`mythic`/`honor`/`glory`/`all`) or `6 Bans` (`epic`/`legend`) unless manually overridden; only active `banLimit` (`3` or `5` per side) slots count toward excluded heroes.
- **Hero Picker Drawer / Modal**:
  - Bottom sheet (`80vh`) on mobile; centered modal (`560px`) on desktop.
  - Auto-focuses search input on desktop (tappable on mobile to avoid unwanted keyboard pop), includes lane/role chips, and **disables/dims** heroes already picked or banned across Blue, Red, and active Ban trays (with tooltip/label `Picked` / `Banned`).
- **Live Win Probability Bar & 4-Part Breakdown**:
  - `ally_win_prob` vs `enemy_win_prob` animated bar (`50.0% / 50.0%` neutral baseline when empty).
  - 4 semantic edge chips matching Python `DraftEngine.predict_draft`: `Meta` (`meta_edge`), `Counter` (`counter_edge`), `Synergy` (`synergy_edge`), `Comp` (`comp_edge`), formatted with signed values (`+0.24` / `-0.14`).
- **Comp Warning Pills**: Live rule checks mirroring `DraftEngine._composition_score` (`F2-S3`):
  - `Double Gold Lane` / `Double Jungle` / `Double Mid` (evaluated against slot-assigned `ally_lanes`/`enemy_lanes` or `primary_lane` fallback)
  - `No Tank/Support Frontline` (when `>= 3` picks)
  - `No Crowd Control (CC)` (when `>= 3` picks)
  - `Heavy Physical` / `Heavy Magic` damage skew warning (when `>= 4` picks)
- **Ranked Next-Pick & Ban Recommendations**:
  - **Counter-Picks Tab**: Ranks available heroes by `draft_win_prob` / `win_prob_delta`, showing `tier`, `ΔWin%`, `avg_counter_vs_enemies`, `avg_synergy_with_allies`, and 1-tap `[+]` insert into the active/matching lane slot.
  - **Ban Threats Tab**: Pure client-side `O(133)` threat scorer combining active slice `contest_rate` + normalized `meta_score`, positive counter lift against locked Ally picks (`max(0, net_counter(h, ally))`), and open Enemy lane relevance (`lanes` intersecting unfilled Enemy slots), with 1-tap `[Ban]` insert.
  - **Provenance Badge**: Displays `Official GMS` (`observed` — active `slice_overrides` entry or `counter_observed_bits`/`synergy_observed_bits` bit = 1) vs `Kit Model Est.` (`model_predicted` — bit = 0 and no slice override).

---

### Tab 3: Hero & Matchup Explorer (`#/heroes`)
**Data Sources**: Eager `heroes.min.json`, `tier_lists.min.json`, `matrices.min.json`; **lazy** `hero_details.min.json` (fetched once on first hero selection, cached in memory).

```text
+-------------------------------------------------------+
| [🔍 Search 133 heroes...]                             |
| Role: [All][Tank][Fighter][Assn][Mage][MM][Support]   |
| Lane: [All][EXP][Mid][Roam][Jungle][Gold]             |
+-------------------------------------------------------+
| [Head]  [Head]  [Head]  [Head]   <- 4 cols mobile     |
| Miya S  Balm C  Saber B Alice A     7-8 cols desktop  |
+-------------------------------------------------------+
         | (Tap hero -> Detail Drawer / Split Pane)
         v
+-------------------------------------------------------+
| [Portrait/Head]  Valentina  [S+]  Mid · Mage          |
| Meta Score: 86.4 | WR: 51.8% | Pres: 19.0% | Ban: 22%  |
| [+ Add to Draft]                                      |
|-------------------------------------------------------|
| Kit Ratings:  Dur [██░░░] Off [████░] Ctrl [███░░] Diff [████░] |
| Skills: [Passive] [S1 6s] [S2 10s] [Ult 42s]          |
|   -> S1 Shadow Strike · CD 6.0s · Cost 60 · [CC][Burst]|
|-------------------------------------------------------|
| Matchups (Glory+ · 7d): [Counters] [Countered By] [Synergies] |
|  1. [Estes]     +0.041 (+4.1% lift)  [Official GMS]   |
|  2. [Faramis]   +0.036 (+3.6% lift)  [Kit Model Est.] |
|-------------------------------------------------------|
| Official Relations: Strong vs / Weak vs / Assist with |
| Official Combos: *(Rendered ONLY when combos.length > 0)* |
+-------------------------------------------------------+
```
**Behavior & Interaction States**:
- **133-Hero Grid**: Uses `hero.images.head` (`./assets/heroes/<id>/head.<ext>`) with `loading="lazy"`, `decoding="async"`, `tier` corner badge, and hero name.
- **Detail View**: Desktop shows master-detail split pane or slide-over (`480px`); mobile opens full-height detail sheet with sticky back button (`Escape` or `← Back`).
- **Lazy Loading State**: On first hero detail open, if `hero_details.min.json` is not cached, show skeleton shimmer for `Skills / Lore / Relations / Combos` while `Ability` ratings and `Matrices` matchups render immediately from eager data! If lazy fetch fails, show retry banner without crashing eager sections.
- **Top 10 Lists**: `Counters` (`counter_score > 0` descending), `Countered By` (`counter_score < 0` ascending), `Best Synergies` (`synergy_score > 0` descending) for active `(rank_tier, days_window)`, each tagged `Official GMS` vs `Kit Model Est.` (from `slice_overrides` + `counter_observed_bits`/`synergy_observed_bits`). Tapping any target hero opens their detail sheet.
- **Conditional `hero_combos`**: Render the `Skill Combos` section **only** if `details.combos && details.combos.length > 0`. Omit the section entirely when empty (avoid showing an empty placeholder when `hero_combos` has 0 rows).

---

### Tab 4: Data Freshness & Model Trust (`#/status`)
**Data Sources**: `manifest.min.json` (`last_updated_utc`, `generated_at_utc`, `season_start_iso`, `hero_count`, `model_metrics`, `files`).

```text
+-------------------------------------------------------+
| DATA FRESHNESS & SEASON CONTEXT                       |
| ● Status: Healthy (Updated 18h ago)                   |
| Last Data Sync: 2026-11-28 18:10 UTC                  |
| Web Bundle Built: 2026-11-28 18:15 UTC                |
| Season Start: 2026-09-16 (Day 73) · Heroes: 133       |
+-------------------------------------------------------+
| MODEL CALIBRATION (Held-Out Raw Edge Cross-Validation)|
| Counter Model (7,632 observed edges)                  |
|   Val RMSE: 0.0453 (vs Baseline 0.0462) | MAE: 0.0336 |
|   Sign Accuracy: 59.4%                                |
| Synergy Model (2,383 observed edges)                  |
|   Val RMSE: 0.0367 (vs Baseline 0.0485) | MAE: 0.0283 |
|   Sign Accuracy: 69.8%                                |
+-------------------------------------------------------+
| REFRESH CADENCE & MANUAL TRIGGER                      |
| • Weekly Auto Refresh: Sundays 01:30 UTC (Ranks+Model)|
| • Diff-Only Images: Sundays 03:00 UTC                 |
| • Seasonal Static/Combos: Manual patch trigger        |
| [Open GitHub Actions Manual Refresh ↗]                |
+-------------------------------------------------------+
| BUNDLE INTEGRITY (data/web/*.min.json)                |
| manifest | heroes | tier_lists | matrices | details   |
+-------------------------------------------------------+
```
**Behavior & Interaction States**:
- Displays human-friendly relative time + exact UTC ISO tooltip for `last_updated_utc` and `season_start_iso`.
- Explains RMSE vs baseline RMSE and Sign Accuracy in plain language so non-ML players understand why `Observed` edges are empirical and `Model-Predicted` edges come from Kit-Ridge + ALS imputation.
- Manual refresh link points to the repository's GitHub Actions `weekly_refresh.yml` dispatch page (`https://github.com/<owner>/<repo>/actions/workflows/weekly_refresh.yml`, configurable via build env/repo constant with fallback to GitHub Actions root).

---

## 4. Design Tokens & Accessibility

### Color Palette (Dark MOBA Esports Theme — WCAG AA Verified)
| Token | Hex | Usage & Contrast Notes |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0B0F19` | Primary app background (deep esports obsidian) |
| `--bg-surface` | `#131A2A` | Cards, draft board rows, tables (`16.5:1` vs `#F8FAFC`) |
| `--bg-elevated` | `#1B2438` | Sticky header, bottom nav, modals, hover states |
| `--border-subtle` | `#2A3650` | Card/slot borders, dividers |
| `--text-primary` | `#F8FAFC` | Hero names, primary metrics (`>= 12:1` on surface) |
| `--text-secondary` | `#94A3B8` | Labels, secondary stats (`>= 5.7:1` on `#131A2A` — AA pass) |
| `--accent-blue` | `#38BDF8` | Ally/Blue side, focus rings (`#38BDF8` `2px` outline) |
| `--accent-red` | `#FB7185` | Enemy/Red side, ban highlights |
| `--accent-gold` | `#FBBF24` | MLBB mythic gold accent, active tab highlight |

### Tier Badge Colors (`S+`..`D`) — All `>= 4.5:1` Text Contrast
| Tier | Background | Text | Border |
| :--- | :--- | :--- | :--- |
| `S+` | `#7F1D1D` (Crimson-900) | `#FEE2E2` | `#EF4444` |
| `S` | `#78350F` (Amber-900) | `#FEF3C7` | `#F59E0B` |
| `A` | `#4C1D95` (Violet-900) | `#EDE9FE` | `#8B5CF6` |
| `B` | `#1E3A8A` (Blue-900) | `#DBEAFE` | `#3B82F6` |
| `C` | `#1E293B` (Slate-800) | `#CBD5E1` | `#64748B` |
| `D` | `#0F172A` (Slate-900) | `#94A3B8` | `#475569` |

### Semantic Counter / Synergy / Provenance Colors
- **Positive Edge (`> 0`, Countering / Good Synergy / Positive Delta)**: Text `#34D399` (Emerald-400) on `#064E3B/40` pill (`>= 7.1:1` on surface).
- **Negative Edge (`< 0`, Countered By / Anti-Synergy / Negative Delta)**: Text `#FDA4AF` (Rose-300) on `#881337/40` pill (`>= 6.9:1` on surface).
- **Neutral (`0` / Unavailable)**: Text `#94A3B8`.
- **Provenance Badges**:
  - `Official GMS`: Solid teal pill (`#0F766E` bg, `#CCFBF1` text).
  - `Kit Model Est.`: Muted slate outline pill (`#334155` border, `#CBD5E1` text).

### Typography & Spacing
- **Font Stack**: `'Inter', system-ui, -apple-system, sans-serif` for UI; `'JetBrains Mono', ui-monospace, monospace` with `font-variant-numeric: tabular-nums` on all win rates, scores, logits, and deltas.
- **Scale**: Base `14px` (`0.875rem`), card titles `16px` (`1rem`), page/win-prob headlines `20–24px`, micro-badges `12px` (`0.75rem`, minimum readable size).
- **Touch Targets**: All buttons, lane chips, nav tabs, draft slots, and remove (`×`) hit areas enforce **`min-width: 44px; min-height: 44px`** (using invisible padding hitbox where visual icon is `28–36px`).

### Keyboard Navigation & Accessibility
- Landmark structure (`<header>`, `<nav aria-label="Primary">`, `<main>`, `<section>`).
- Arrow-key navigation inside tab bars and radio pill groups (`6/10 bans`, advisor mode); `Escape` closes Hero Picker modal and Hero Detail sheet, returning focus to trigger button.
- Visible `:focus-visible` outline (`2px solid #38BDF8`, `offset: 2px`) across all interactive controls.
- Screen-reader `aria-live="polite"` region announces updated Draft Win Probability (`"Blue win probability 54.8%"`) and filtered result counts.

### Loading, Empty & Mixed-Extension Image Fallbacks
- **Mixed Image Extensions (`.png` / `.jpg` / `.webp`)**:
  - Never construct `./assets/heroes/${id}/head.png` manually.
  - Resolve via helper `getHeroImage(hero, kind = "head")`:
    1. `./${hero.images[kind]}` (exact verified `local_path`, e.g., `assets/heroes/1/head_big.jpg` or `assets/heroes/1/head.png`)
    2. Fallback to `./${hero.images.head}` if requested `kind` is missing
    3. Fallback to `hero.head_url` (CDN) if no local path exists
  - Attach `onError` handler rendering a styled SVG circular monogram (`hero.name.slice(0, 2).toUpperCase()`) so broken images never show ugly browser broken-file icons or trigger layout shift (`aspect-ratio: 1 / 1` fixed container).
- **App Boot Loading**: Skeleton placeholders matching Tier List rows during `< 200 KB` boot JSON fetch; friendly error card with `Retry` button if network fetch fails.

---

## 5. Feasibility Review Sign-Off (Technical Architect)

**Verdict**: **APPROVED WITH CONTRACT UPDATES** (2026-11-28) — Static GitHub Pages architecture, `< 200 KB` gzipped boot budget, and `DraftEngine` client-side parity are feasible with the 7 contract clarifications below synced to `ARCHITECTURE.md`:

1. **Payload Budget (`< 200 KB` gz boot)**:
   - `manifest.min.json`, `heroes.min.json`, `tier_lists.min.json`, and `matrices.min.json` load on boot; `hero_details.min.json` is strictly deferred until Tab 3 hero detail click.
2. **Provenance Bitsets in `matrices.min.json` (`F3-S1`)**:
   - **Approved**: `export-web` will emit `counter_observed_bits` and `synergy_observed_bits` as base64-encoded bitsets (`ceil(N² / 8) = 2,212` bytes raw / ~1.5 KB gz each for `N = 133`, row-major `idx = a_idx * N + b_idx`, LSB-first bit `idx & 7` in byte `idx >> 3`).
   - UI renders **`Official GMS`** when the pair is in active `slice_overrides` OR its base bitset bit equals `1`, and **`Kit Model Est.`** otherwise.
3. **Pick Share vs Match Presence Display (`F2-S1` Alignment)**:
   - `tier_lists.min.json` preserves raw `pick_rate` (normalized hero share summing to `~1.0` across 133 heroes) for strict schema parity with `tier_lists.csv`.
   - `#/tier-list` and `#/heroes` display **Match Presence** (`pick_rate * 10`, summing to `~10.0`) alongside `ban_rate` and `contest_rate` (`clip(pick_rate * 10 + ban_rate, 0, 1)`), eliminating visual arithmetic confusion.
4. **Flex-Pick Lane Slots & `DraftEngine` Parity (`F2-S3` / `F4-S3`)**:
   - **Approved**: Both Python `DraftEngine.predict_draft` (`_composition_score`) and TS `draftEngine.ts` (`predictDraft`) will accept optional `ally_lanes` / `enemy_lanes` slot overrides (`allyLanes` / `enemyLanes` in TS), falling back to `hero.primary_lane` when omitted/unassigned. This preserves `±2e-4` mathematical parity while supporting legitimate flex picks in the 5-lane draft board without false `Double Lane` warnings.
5. **Lane Icons & Offline Fallback**:
   - **Approved**: Use `manifest.min.json` `lanes[id].icon` CDN URLs with 5 inline `<svg>` lane fallbacks bundled directly in `web/` (zero `assets/lanes/` scraper or staging complexity).
6. **Rank-Aware 6/10 Bans & Client-Side Ban Advisor (`F4-S3`)**:
   - **Approved**: Auto-default `6` bans (3/side) for `epic`/`legend` and `10` bans (5/side) for `mythic`/`honor`/`glory`/`all` (manual override supported; only active `banLimit` slots exclude heroes). Ban Advisor runs synchronously in `O(133)` (< 1 ms) using `contest_rate`, `meta_score`, counter lift against locked allies, and open enemy lane relevance.
7. **Static Subpath Compatibility**:
   - Vite `base: "./"`, hash routing `#/...`, and pre-build staging of `data/web/` + `assets/heroes/` into `web/public/` guarantee zero path breakage on GitHub Pages.

| Reviewer Role | Review Scope | Status | Date / Notes |
| :--- | :--- | :--- | :--- |
| **Domain Expert** | MLBB draft workflows, defaults (`glory` 7d), 6/10 bans, comp warnings, sign conventions | `Aligned` | Co-designed flows & UX alignment notes incorporated; verify final UAT in F4 |
| **Technical Architect** | Static GitHub Pages feasibility, `< 200 KB` budget, `matrices.min.json` bitsets, `DraftEngine` slot parity | `Approved` | **2026-11-28**: Feasibility approved; contracts synced into `ARCHITECTURE.md` §3–§5 |
| **Business Analyst** | Alignment with `BACKLOG.md` `F2-S3`, `F3-S1`, `F4-S0`..`F4-S4` Acceptance Criteria | `Synced` | **2026-11-28**: Synced into `BACKLOG.md` (`F4-S0`, `ally_lanes` in `F2-S3`/`F4-S3`, provenance bitsets in `F3-S1`, Match Presence in `F4-S2`/`F4-S4`) |
