# MrOffscreenMVP — Phase 3 Web App UI/UX Specification (`UX_DESIGN.md`)

**Author**: UI/UX Designer (co-designed with Domain Expert; Mobile-First Alignment synced with Architect & Front-End)  
**Target**: `web/` (Vite + TypeScript static SPA on GitHub Pages)  
**Status**: Complete & Approved — Architect Feasibility Approved + Mobile-First (`360px`–`390px`) Aligned (Batches 3–5 `F4-S1`–`F4-S4` & `F5-S1` Done & `APPROVED` in `QA_GATE.md`)  
**Upstream Contracts**: `.agents/team/ARCHITECTURE.md` (§5), `.agents/team/BACKLOG.md` (`F3`, `F4`), `data/processed/meta.json`

> **Batches 3–5 Implementation Note (`F4-S1`–`F4-S4` — `Done`, `QA_GATE.md = APPROVED`)**: All 4 SPA tabs are implemented and QA-verified across 56 Playwright viewport/mount/route checks: `web/` scaffold (`52px` single-row Context Bar, mobile bottom nav / desktop top nav, hash routing, `localStorage` persistence), **Tab 1: Meta Tier List (`#/tier-list`)**, **Tab 2: 5v5 Draft Room & Counter/Ban Advisor (`#/draft`)**, **Tab 3: Hero & Matchup Explorer (`#/heroes`)** (133-hero `squarehead`→`head` grid, `100dvh`/`92dvh` mobile detail sheet or `480px` desktop split pane, lazy `hero_details.min.json`, conditional `combos.length > 0`, Top 10 Counters/Countered-By/Synergies), and **Tab 4: Data Freshness & Model Trust (`#/status`)** (`manifest.min.json`, CV metrics, manual Actions link, `grid-cols-1 sm:grid-cols-2` Bundle Integrity cards).

---

## 1. Design Principles & Mobile-First Player Journey

### Core UX Principles
1. **Mobile-First (`360px`–`390px` Primary Viewport, Desktop Progressive Enhancement / Bonus)**: Design every control, card, draft slot, and sheet first for **`360×800`** (`336px` inner width with `12px` horizontal padding) and **`390×844`** phone viewports; `>= 768px` / `1280px+` desktop views progressively enhance layout density (split panes, multi-column tables, side-by-side trays). Enforce `overflow-x: hidden` / zero horizontal overflow (`document.documentElement.scrollWidth <= clientWidth`) at `360px`.
2. **Live-Draft Speed (<= 2 Taps)**: During an active MLBB ranked draft (~25–30s pick timer), players hold their phone one-handed. Primary actions (switch tab, filter by lane, pick/ban a hero, inspect top counter) must execute in **<= 2 taps** within the lower 60% thumb zone.
3. **Zero Clutter, High Signal**: Surface `tier` (`S+`–`D`), `meta_score`, `smoothed_win_rate`, and net counter/synergy lift immediately; defer lore, skill descriptions, and model diagnostics to drill-down/secondary tabs.
4. **Domain-Authentic Clarity**: Preserve MLBB sign conventions (`+` = advantage/counters enemy or strong ally duo; `−` = countered by enemy or anti-synergy) and lane order (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`).
5. **Zero-Server Static Speed & Bandwidth Discipline**: Initial boot renders from eager `data/web/` bundles (`< 200 KB` gzipped); dense grids/cards default to `squarehead` (`~4.7 KB` avg) with `head` fallback (saving `~4.9 MB` on mobile 4G), while `hero_details.min.json` loads lazily only on Hero Explorer detail open.

### Primary User Journeys
| Persona | Context | <= 2-Tap Flow |
| :--- | :--- | :--- |
| **Live Ranked Mobile Player** | In MLBB lobby ban/pick countdown on phone | Open `#/draft` (or tap **Add to Draft** from `#/tier-list`) → Tap Enemy slot → Tap/search hero → Instant **Counter-Pick** & **Ban Advisor** updates below (state persisted in `localStorage`) |
| **Meta Climber** | Pre-queue check on mobile/desktop | Lands on `#/tier-list` (defaults: `glory`, `7d`) → Tap lane chip (`Gold` / `Jungle` / etc.) → Optionally toggle **Rank Delta** (`vs Epic`) to spot high-elo risers |
| **Hero Learner / Analyst** | Studying matchups, combos, or model trust | Open `#/heroes` → Tap hero icon (`squarehead`→`head` in grid, `head`/`portrait` in detail) → Inspect lazy-loaded kit, Top 10 Counters/Countered-By/Synergies, & conditional combos; check `#/status` for CV trust |

---

## 2. Information Architecture & Hash-Routed Navigation

### Persistent Top Context Bar (Sticky, Single-Row `height: 52px` at `360px` mobile / `56px` desktop)
Visible across all 4 tabs on a single compact row (`flex-nowrap items-center gap-1.5 px-3`) so rank/window context never resets and never wraps onto multiple lines at `360px` width:
- **Brand Mark**: Compact `"DraftLab"` title/badge (`"MLBB"` prefix hidden below `420px`, `hidden min-[420px]:inline`).
- **Rank Tier Selector**: Compact native `<select>` (`max-w-[116px] sm:max-w-none min-h-[44px] truncate`) populated from `manifest.min.json` (`ranks` + `rank_labels`).
  - **Short Labels (`< 480px`)**: `Glory+`, `Honor`, `Mythic`, `Legend`, `Epic`, `ALL` (full labels `Mythical Glory+`, etc. on `>= 480px`).
  - **Default**: `glory` (*Mythical Glory+*).
- **Timeframe Selector**: Compact native `<select>` (`min-h-[44px]`, `1d`, `3d`, `7d`, `15d`, `30d` from `manifest.timeframes`).
  - **Default**: `7` (*7d*).
- **Data Freshness Badge**: Tappable status pill (`min-h-[44px]` hit area, compact `● 2d` `< 400px` / `● 2d ago` `>= 400px` from `manifest.last_updated_utc`) linking directly to `#/status` (green if `< 8d`, amber if `8–14d`, rose if `> 14d`).
- **Desktop GitHub Icon Button (`>= 768px` only)**: Compact `44×44px` (`hidden md:inline-flex`) repository icon link (`https://github.com/lnsdeep/MrOffscreenMVP`) positioned after the freshness badge; strictly hidden on `< 768px` mobile viewports so the `360px` single-row top bar stays uncrowded.

### 4 Hash-Routed Views (`window.location.hash`)
| Route | Label | Mobile Bottom Nav (`<= 767px`) | Desktop Top Nav (`>= 768px`) |
| :--- | :--- | :--- | :--- |
| `#/tier-list` *(default)* | **Meta** | Fixed bottom bar (4 equal tabs, `60px` + `env(safe-area-inset-bottom)`) | Inline top header tabs next to context selectors |
| `#/draft` | **Draft** | Fixed bottom bar | Inline top header tabs |
| `#/heroes` | **Heroes** | Fixed bottom bar | Inline top header tabs |
| `#/status` | **Trust** | Fixed bottom bar | Inline top header tabs |

> **Routing & Clearance Rules**:
> - All routes use hash URLs (`#/tier-list`, etc.) and `./`-relative asset paths so deployment works identically at `/` and `https://<user>.github.io/<repo>/`.
> - A subtle persistent `<footer>` (`aria-label="Site footer"`, rendering `GitHub` -> `https://github.com/lnsdeep/MrOffscreenMVP` and `llms.txt` -> `./llms.txt`, linking to auto-generated `/llms.txt` index + `17` split `/llm/*.txt` rank & counter files, with `min-h-[44px]` touch targets) sits below `<main>` and applies `pb-[calc(72px+env(safe-area-inset-bottom))] md:pb-8` so the fixed mobile bottom nav never obscures bottom-most cards, draft advisor rows, status cards, or footer links.

---

## 3. Screen-by-Screen Wireframes & Interaction States

### Tab 1: Meta Tier List (`#/tier-list`)
**Data Sources**: `tier_lists.min.json` (compact columnar `slices["<rank>:<days>"]`), `heroes.min.json` (`lanes`, `roles`), `manifest.min.json` (`lanes` keyed by numeric CMS ID `"1"`–`"5"`).

```text
+-------------------------------------------------------+
| [DraftLab]   [Glory+ v] [7d v]        [● 2d]          |  <- Only Sticky Bar (52px single-row)
+-------------------------------------------------------+
| [🔍 Search hero... (flex-1)]        [Δ vs: Off v]     |  <- Scrollable Filter Row 1 (<640px)
| [Role: All Roles v]                 [Sort: Score v]   |  <- Scrollable Filter Row 2 (2-col <640px)
| [All][EXP][Mid][Roam][Jgl][Gold]  ->                  |  <- Horizontal-scroll Lane Chips
+-------------------------------------------------------+
| [40px] [S+] Belerick           92.6 +Δ4.1   [+Draft]  |  <- Row 1: squarehead->head + truncate + 44×44
|        Roam · Tank                                    |
|   WR 51.7%  |  Pres 16.0%  |  Ban 56.4%  |  Cst 72.4% |  <- Row 2: grid-cols-4 gap-1.5
|-------------------------------------------------------|
| [40px] [S+] Obsidia            94.7 -Δ1.2   [+Draft]  |
|        Gold · Marksman                                |
|   WR 52.2%  |  Pres 20.0%  |  Ban 56.3%  |  Cst 76.3% |
+-------------------------------------------------------+
```
**Behavior & Interaction States**:
- **Sticky & Fold Budget (`360×800`)**: Keep **only** the `52px` Context Bar sticky; filter and sort controls scroll normally with the page so `4–5` hero cards fit cleanly above the fold on `360×800`.
- **Responsive Filter Layout**:
  - `< 640px`: Row 1 = `[Search flex-1]` + `[Δ vs: Off v]`; Row 2 = 2-column grid `[Role v]` + `[Sort v]`; Row 3 = horizontal-scroll Lane chips (`overflow-x-auto flex-nowrap`).
  - `>= 640px`: Inline toolbar above the TanStack Table (`max-width: 1200px`).
- **2-Row Mobile Card (`< 768px`) vs Desktop Table (`>= 768px`)**:
  - Mobile renders 2-row cards sized for `336px` inner width: **Row 1** = `[40px squarehead→head] [Tier pill] [min-w-0 truncate Name / Role·Lane] [Score + Δ] [+Draft 44×44px]`; **Row 2** = `grid-cols-4 gap-1.5` (`WR%`, `Pres%`, `Ban%`, `Cst%`) with `tabular-nums`, eliminating 5-item pipe-line overflow for long names like `"Popol and Kupa"`.
  - Desktop (`>= 768px`) renders a sortable dense **TanStack Table**.
- **View Modes**:
  - `All` lane: uses global slice rankings (`tier_lists.min.json` `slices["<rank>:<days>"]`).
  - Specific lane (`exp`, `mid`, `roam`, `jungle`, `gold`): filters active `tier_lists.slices["<rank>:<days>"]` by `heroes[id].lanes` and computes lane-normalized scores/tiers client-side in `< 0.5 ms` using exact `tier_list.py` `_score_group` Empirical Bayes + Z-score parity (pre-exploded lane/role tables are omitted from `tier_lists.min.json` to save `~30 KB gz`). Because `manifest.lanes` is keyed by numeric CMS ID strings (`"1"`: EXP Lane, `"2"`: Mid Lane, `"3"`: Roam, `"4"`: Jungle, `"5"`: Gold Lane), lane chips map lane slug (`exp`/`mid`/`roam`/`jungle`/`gold`) ↔ CMS numeric ID when rendering `manifest.lanes[cmsId].icon`, with crisp inline `<svg>` fallbacks if offline/blocked (no `assets/lanes/` sync needed).
  - Role filter (`Tank`, `Fighter`, `Assassin`, `Mage`, `Marksman`, `Support`): filters rows by `heroes[id].roles`; optional "Score by Role" toggle computes role-normalized scores/tiers client-side in `< 0.5 ms` from `slices` + `heroes` via the same `_score_group` formula (pre-exploded lane/role tables omitted from `tier_lists.min.json`).
- **Pick Share vs Match Presence Display**: Raw `pick_rate` in `tier_lists.min.json` stays normalized hero share (`sum ≈ 1.0` across 133 heroes) for exact `tier_lists.csv` parity; the UI displays **Match Presence (`Pres%`)** = `pick_rate * 10` (summing to `~10.0`, i.e., 10 picks per match) alongside `Ban%` (`ban_rate`) and **Contest (`Cst%`)** = `clip(pick_rate * 10 + ban_rate, 0, 1)` (with raw `Share` shown in Radix `Tooltip`/`Popover`).
- **Visual Tiers**: `S+`, `S`, `A`, `B`, `C`, `D` rendered as high-contrast pill badges.
- **Rank-Delta Comparison Toggle**: Native `<select>` (`Off`, `vs Epic`, `vs Legend`, `vs Mythic`, `vs 30d`). When active, displays `Δ Score` (e.g., `+6.4` Emerald / `-4.2` Rose) and `Δ WR` (`+1.8%`) comparing active slice minus baseline slice.
- **Quick "Add to Draft" Action**: `[+ Draft]` button (`>= 44×44px`) on each row/card opens a Radix `Popover` (`Blue Pick` / `Red Pick` / `Ban`) or 1-tap adds to next open Ally/Enemy slot and navigates/badges `#/draft`.
- **Empty State**: Search/filter returning 0 heroes shows `"No heroes match '<query>' in <Lane/Role>"` + `Reset Filters` button.

---

### Tab 2: 5v5 Draft Room & Counter/Ban Advisor (`#/draft`)
**Data Sources**: `heroes.min.json`, `tier_lists.min.json`, `matrices.min.json` (base Int16 + active `slice_overrides`), client-side `DraftEngine` (`web/src/engine/draftEngine.ts`).

```text
+-------------------------------------------------------+
| DRAFT   [6 | 8 | 10*]                 [⇄]  [↺]        |  <- Compact header (44×44px icon btns)
+-------------------------------------------------------+
| BLUE BANS: [x] [x] [x] [ ] [ ]        <- Row 1 (44×44)|  <- Stacked 2-row Ban Tray (<640px)
| RED BANS:  [x] [x] [ ] [ ] [ ]        <- Row 2 (44×44)|     (Side-by-side on >=640px)
+-------------------------------------------------------+
| BLUE (ALLY) 54.8%  [=========|========]  45.2% RED   |  <- Win Probability Bar
| [Meta +0.18]  [Counter +0.24]                         |  <- grid-cols-2 sm:grid-cols-4
| [Syn +0.09]   [Comp -0.14]                            |
| Warnings: [⚠ Double Gold Lane] [⚠ No CC]             |  <- Comp Warning Pills
+-------------------------------------------------------+
| BLUE (ALLY)    | Lane | RED (ENEMY)                   |  <- 10-slot board: single min-h-[48px]
| [+ Pick EXP]   | EXP  | [28px Terizla…]               |     button per slot on <640px -> Popover
| [28px Valent…] | Mid  | [+ Pick Mid]                  |     (Replace Hero / Clear Slot);
| [28px Tigreal] | Roam | [28px Estes]                  |     inline [Change]+[×] on >=640px
| [+ Pick Jgl]   | Jgl  | [28px Fanny]                  |
| [28px Melissa] | Gold | [+ Pick Gold]                 |
+-------------------------------------------------------+
| ADVISOR: [Counter-Picks (Ally)] [Ban Threats]         |  <- Advisor Mode Tabs
| Lane: [All][EXP][Mid][Roam][Jgl][Gold] ->             |  <- Horizontal-scroll chips
| 1. [sq] Phoveus [S]        +3.4% ΔWin   [+] (44×44)   |  <- 2-line Advisor Card
|    Ctr +0.028 · Syn +0.012 · [Official GMS]           |
| 2. [sq] Khufra  [A]        +2.9% ΔWin   [+] (44×44)   |
|    Ctr +0.024 · Syn +0.008 · [Kit Model Est.]         |
+-------------------------------------------------------+
```
**Behavior & Interaction States**:
- **Compact Draft Header**: Left: `DRAFT` + `[6 | 8 | 10]` segmented control; Right: `[⇄]` (Swap Sides) & `[↺]` (Reset) `44×44px` icon-buttons with accessible `aria-label`s.
- **Rank-Aware Stacked Ban Tray**:
  - `< 640px`: Stacked 2-row tray (`BLUE BANS` row + `RED BANS` row), each ban slot enforcing `min-w-[44px] min-h-[44px]` (`squarehead`→`head` portrait inside).
  - `>= 640px`: Side-by-side Blue/Red ban tray.
  - `6 Bans` (`3` Blue + `3` Red — `epic` standard), `8 Bans` (`4` Blue + `4` Red — `legend` standard), vs `10 Bans` (`5` Blue + `5` Red — `mythic`/`honor`/`glory`/`all` standard). Rank changes auto-default to `6 Bans` (`epic`), `8 Bans` (`legend`), or `10 Bans` (`mythic`/`honor`/`glory`/`all`) unless manually overridden; only active `banLimit` (`3`, `4`, or `5` per side) slots count toward excluded heroes.
- **10-Slot Lane Board (Flex-Pick Slot Parity & Zero-Overlap Mobile Slots)**:
  - Fixed 5-row lane grid (`EXP`, `Mid`, `Roam`, `Jungle`, `Gold`) side-by-side (`Ally | Lane | Enemy`) so all 10 slots fit cleanly within `~553px` on `360×800` without horizontal overflow.
  - **Mobile (`< 640px`)**: Each filled slot (`~142px` width at `360px`) is a **single** `min-h-[48px]` `<button>` (`[28px squarehead/head avatar + min-w-0 truncate hero name]`) opening a 2-action Radix `Popover` (`Replace Hero` / `Clear Slot`). This guarantees `~96px` name visibility, `>= 44×44px` touch area, and zero overlapping bounding rects.
  - **Desktop (`>= 640px`)**: Shows inline `[Change]` + `[×]` buttons (`>= 44×44px`).
  - Flex picks are allowed in any slot; assigned slot lanes (`ally_lanes` / `enemy_lanes`) are passed into `predictDraft` / Python `DraftEngine` (`primary_lane` fallback when omitted/unassigned), preventing false `Double Lane` penalties on legitimate flex picks while preserving `±0.0005` (`5e-4`) parity vs unquantized Python Parquet `DraftEngine` (and exact parity on quantized `data/web/` inputs). Clicking an empty lane slot pre-filters the Hero Picker modal/drawer *and* Advisor to that lane (with a `Show All Heroes` toggle).
- **Hero Picker Drawer / Modal (`Radix Dialog`)**:
  - **Keyboard-safe top-anchored sheet on mobile (`< 640px`)**: Anchored at `top-0` (`inset-x-0 top-0 rounded-b-2xl max-h-[92dvh]`) and dynamically bounded to `window.visualViewport` (`top`, `height`) alongside `interactive-widget=resizes-content` in `index.html`, so narrowing search results shrink upward toward the top of the screen and stay visible **above** the open virtual keyboard (never collapsing to `bottom-0` behind the keyboard); centered `560px` modal (`max-h-[82dvh]`) on desktop (`>= 640px`).
  - Auto-focuses search input on desktop (tappable on mobile to avoid unwanted keyboard pop), places `[Search]` + `[Role <select>]` on a single compact row above horizontal `Lane` chips (`sr-only` `Dialog.Description`, scrolling results back to top on filter change), and **disables/dims** heroes already picked or banned across Blue, Red, and active Ban trays (with tooltip/label `Picked` / `Banned`).
- **Live Win Probability Bar & 4-Part Edge Breakdown**:
  - `ally_win_prob` vs `enemy_win_prob` animated bar (`50.0% / 50.0%` neutral baseline when empty).
  - 4 semantic edge pills in `grid-cols-2 sm:grid-cols-4 gap-1.5` matching Python `DraftEngine.predict_draft`: `Meta` (`meta_edge`), `Counter` (`counter_edge`), `Synergy` (`synergy_edge`), `Comp` (`comp_edge`), formatted with signed values (`+0.24` / `-0.14`).
- **Comp Warning Pills**: Live rule checks mirroring `DraftEngine._composition_score` (`F2-S3`):
  - `Double Gold Lane` / `Double Jungle` / `Double Mid` (evaluated against slot-assigned `ally_lanes`/`enemy_lanes` or `primary_lane` fallback)
  - `No Tank/Support Frontline` (when `>= 3` picks)
  - `No Crowd Control (CC)` (when `>= 3` picks)
  - `Heavy Physical` / `Heavy Magic` damage skew warning (when `>= 4` picks)
- **Ranked Next-Pick & Ban Recommendations (2-Line Advisor Cards)**:
  - **Line 1**: `[squarehead/head avatar] + Name + Tier + ΔWin% + [+]/[Ban] (44×44px)`; **Line 2**: `Ctr`/`Syn` details + `Official GMS` / `Kit Model Est.` provenance badge.
  - **Counter-Picks Tab**: Ranks available heroes by `draft_win_prob` / `win_prob_delta`, showing `tier`, `ΔWin%`, `avg_counter_vs_enemies`, `avg_synergy_with_allies`, and 1-tap `[+]` insert into the active/matching lane slot.
  - **Ban Threats Tab**: Pure client-side `O(133)` threat scorer combining active slice `contest_rate` + normalized `meta_score`, positive counter lift against locked Ally picks (`max(0, net_counter(h, ally))`), and open Enemy lane relevance (`lanes` intersecting unfilled Enemy slots), with 1-tap `[Ban]` insert.
  - **Provenance Badge**: Displays `Official GMS` (`observed` — active `slice_overrides` entry or `counter_observed_bits`/`synergy_observed_bits` bit = 1) vs `Kit Model Est.` (`model_predicted` — bit = 0 and no slice override).
- **`localStorage` Draft & Context Persistence**:
  - Persist active draft (`allyIds`, `enemyIds`, `allyLanes`, `enemyLanes`, `bans`, `banLimit`) and active `rank`/`timeframe` in `localStorage` wrapped in `try/catch` (for private-browsing/storage-disabled resilience) so mobile players switching between MLBB and the browser never lose their live draft.

---

### Tab 3: Hero & Matchup Explorer (`#/heroes`)
**Data Sources**: Eager `heroes.min.json`, `tier_lists.min.json`, `matrices.min.json`; **lazy** `hero_details.min.json` (fetched once on first hero selection, cached in memory).

```text
+-------------------------------------------------------+
| [🔍 Search 133 heroes...]                             |
| Role: [All][Tank][Fighter][Assn][Mage][MM][Sup] ->    |  <- Horizontal-scroll / <select> (<640px)
| Lane: [All][EXP][Mid][Roam][Jungle][Gold] ->          |  <- Horizontal-scroll (<640px)
+-------------------------------------------------------+
| [Sq]    [Sq]    [Sq]    [Sq]     <- 4 cols mobile     |  <- squarehead -> head (4.7 KB avg)
| Miya S  Balm C  Saber B Alice A     7-8 cols desktop  |
+-------------------------------------------------------+
         | (Tap hero -> Detail Sheet h-[100dvh]/92dvh)
         v
+-------------------------------------------------------+
| [Portrait/Head]  Valentina  [S+]  Mid · Mage          |  <- Detail header uses head/portrait
| Meta Score: 86.4 | WR: 51.8% | Pres: 19.0% | Ban: 22% |
| [+ Add to Draft]                                      |
|-------------------------------------------------------|
| Kit Ratings (grid-cols-2 sm:grid-cols-4):             |
|   Dur [██░░░]   Off [████░]                           |
|   Ctrl [███░░]  Diff [████░]                          |
| Skills (flex-wrap Tabs): [Passive][S1 6s][S2][Ult]    |
|   -> S1 Shadow Strike · CD 6.0s · Cost 60 · [CC][Burst]|
|-------------------------------------------------------|
| Matchups (Glory+ · 7d): [Counters] [Countered By] [Synergies] |
|  1. [sq] Estes      +0.041 (+4.1% lift)               |  <- 2-line Matchup row (<400px)
|     [Official GMS]                                    |
|  2. [sq] Faramis    +0.036 (+3.6% lift)               |
|     [Kit Model Est.]                                  |
|-------------------------------------------------------|
| Official Relations: Strong vs / Weak vs / Assist with |
| Official Combos: *(Rendered ONLY when combos.length > 0)* |
+-------------------------------------------------------+
```
**Behavior & Interaction States**:
- **Filter Controls (`< 640px`)**: `Role` and `Lane` filter chips use horizontal scroll (`overflow-x-auto flex-nowrap`) or compact native `<select>` controls so chips never stack into 3 rows above the grid.
- **133-Hero Grid**: Uses `getHeroImage(hero, "squarehead")` (`squarehead` → `head` → `head_url` → SVG monogram) with `loading="lazy"`, `decoding="async"`, `tier` corner badge, and `truncate` hero name (`4` cols on mobile, `7–8` cols on desktop).
- **Detail View (`100dvh` / `92dvh`)**: Desktop shows master-detail split pane or slide-over (`480px`); mobile opens full-height detail sheet (`h-[100dvh]` / `max-h-[92dvh]`) with sticky back button (`Escape` or `← Back`) and uses `getHeroImage(hero, "head")` / `portrait` in the Hero Detail header.
- **Responsive Detail Widgets**: `Kit Ratings` uses `grid-cols-2 sm:grid-cols-4 gap-2`; `Skill` Radix `Tabs` wrap cleanly (`flex-wrap`); `Matchup` rows use `min-w-0 truncate` + compact 2-line layout on `< 400px`.
- **Lazy Loading State**: On first hero detail open, if `hero_details.min.json` is not cached, show skeleton shimmer for `Skills / Lore / Relations / Combos` while `Ability` ratings and `Matrices` matchups render immediately from eager data! If lazy fetch fails, show retry banner without crashing eager sections.
- **Top 10 Lists**: `Counters` (`counter_score > 0` descending), `Countered By` (`counter_score < 0` ascending), `Best Synergies` (`synergy_score > 0` descending) for active `(rank_tier, days_window)`, each tagged `Official GMS` vs `Kit Model Est.` (from `slice_overrides` + `counter_observed_bits`/`synergy_observed_bits`). Tapping any target hero opens their detail sheet.
- **Conditional `hero_combos`**: Render the `Skill Combos` section **only** if `details.combos && details.combos.length > 0`. Omit the section entirely when empty (avoid showing an empty placeholder when `hero_combos` has 0 rows).
- **Hero Builds & Loadouts (`F7`, Lazy `hero_builds.min.json`)**: Rendered between `Matchups` and `Lore / Skills` via `HeroBuildsSection.tsx` with `MLBB Core (3rd-Party)` provenance pill, snapshot date, attribution link (`https://mlbbcore.com/`), multi-lane switcher (when `lanes.length > 1`), rank fallback note, official equipment/emblem/spell icons (`assets/reference/`) with Radix `Popover` stat/gold/passive/CD details, `Hero-exclusive` tag for Floryn's passive item (`10001`), and graceful empty state for unreleased/unmapped heroes. Data credits appear in `StatusView.tsx` (`Data Sources & Attribution`) and the persistent `App.tsx` footer.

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
| Counter Model (4,398 observed edges)                  |
|   Val RMSE: 0.0395 (vs Baseline 0.0356) | MAE: 0.0304 |
|   Sign Accuracy: 77.6%                                |
| Synergy Model (1,330 observed edges)                  |
|   Val RMSE: 0.0386 (vs Baseline 0.0559) | MAE: 0.0316 |
|   Sign Accuracy: 65.0%                                |
+-------------------------------------------------------+
| REFRESH CADENCE & MANUAL TRIGGER                      |
| • Weekly Auto Refresh: Sundays 01:30 UTC (Ranks+Model)|
| • Diff-Only Images: Sundays 03:00 UTC                 |
| • Seasonal Static/Combos: Manual patch trigger        |
| [Open GitHub Actions Manual Refresh ↗] [View on GitHub ↗] |
+-------------------------------------------------------+
| BUNDLE INTEGRITY (data/web/*.min.json)                |
| [manifest]            [heroes]      <- grid-cols-1    |
| [tier_lists]          [matrices]       sm:grid-cols-2 |
| [hero_details (lazy)]                                 |
+-------------------------------------------------------+
```
**Behavior & Interaction States**:
- Displays human-friendly relative time + exact UTC ISO tooltip for `last_updated_utc` and `season_start_iso`.
- Explains RMSE vs baseline RMSE and Sign Accuracy in plain language so non-ML players understand why `Observed` edges are empirical and `Model-Predicted` edges come from Kit-Ridge + ALS imputation.
- **Bundle Integrity Cards**: Renders `manifest`, `heroes`, `tier_lists`, `matrices`, and `hero_details (lazy)` as a responsive `grid-cols-1 sm:grid-cols-2 gap-2` card list (showing raw/gzipped bytes, row counts, and SHA-256 prefix) instead of a 5-column horizontal strip.
- Manual refresh link points to the repository's GitHub Actions `weekly_refresh.yml` dispatch page (`https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/weekly_refresh.yml`, configurable via `VITE_GITHUB_ACTIONS_URL`), paired side-by-side (`flex-wrap`) with a **View on GitHub** repository button (`https://github.com/lnsdeep/MrOffscreenMVP`).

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
- Arrow-key navigation inside tab bars and radio pill groups (`6/8/10 bans`, advisor mode); `Escape` closes Hero Picker modal and Hero Detail sheet, returning focus to trigger button.
- Visible `:focus-visible` outline (`2px solid #38BDF8`, `offset: 2px`) across all interactive controls.
- Screen-reader `aria-live="polite"` region announces updated Draft Win Probability (`"Blue win probability 54.8%"`) and filtered result counts.

### Loading, Empty & Mixed-Extension Image Fallbacks
- **Mixed Image Extensions (`.png` / `.jpg` / `.webp`)**:
  - Never construct `./assets/heroes/${id}/head.png` manually.
  - Resolve via helper `getHeroImage(hero, kind = "squarehead")`:
    1. `./${hero.images[kind]}` (exact verified `local_path`, defaulting to `"squarehead"` `~4.7 KB` avg for dense Tier List rows, Draft Board/Ban Tray slots, Advisor cards, and 133-Hero Explorer grid; pass `kind = "head"` or `"portrait"` explicitly for Hero Detail headers)
    2. Fallback to `./${hero.images.head}` if requested `kind` is missing (e.g. newest heroes `126`–`133` without `squarehead`)
    3. Fallback to `hero.head_url` (CDN) if no local path exists
  - Attach `onError` handler rendering a styled SVG circular monogram (`hero.name.slice(0, 2).toUpperCase()`) so broken images never show ugly browser broken-file icons or trigger layout shift (`aspect-ratio: 1 / 1` fixed container).
- **App Boot Loading**: Skeleton placeholders matching Tier List rows during `< 200 KB` boot JSON fetch; friendly error card with `Retry` button if network fetch fails.

---

## 5. Feasibility Review Sign-Off & Mobile-First Alignment (`Technical Architect` + Team)

**Verdict**: **APPROVED WITH CONTRACT UPDATES** (2026-11-28) & **MOBILE-FIRST (`360px`–`390px`) ALIGNED** (2026-11-29) — Static GitHub Pages architecture, `< 200 KB` gzipped boot budget, mobile-first layout density, and `DraftEngine` client-side parity are aligned across `ARCHITECTURE.md` and `BACKLOG.md`:

1. **Payload Budget (`< 200 KB` gz boot)**:
   - `manifest.min.json`, `heroes.min.json` (with `head_url` and slim `images`: `head`, `squarehead?`, `head_big?`, `portrait?`), `tier_lists.min.json` (compact columnar integer-scaled `slices` only — omitting pre-exploded lane/role tables saves `~30 KB gz` while `web/` computes lane/role tiers client-side in `< 0.5 ms` via `tier_list.py` `_score_group` parity), and `matrices.min.json` (Int16 base + base64 observed bitsets + diff-only columnar `slice_overrides`) load on boot (`< 200 KB` gz, verified `~168–195 KB gz` even with 6-slice `hero_matchups`); `hero_details.min.json` is strictly deferred until Tab 3 hero detail click.
2. **Provenance Bitsets in `matrices.min.json` (`F3-S1`)**:
   - **Approved**: `export-web` emits `counter_observed_bits` and `synergy_observed_bits` as base64-encoded bitsets (`ceil(N² / 8) = 2,212` bytes raw / ~1.5 KB gz each for `N = 133`, row-major `idx = a_idx * N + b_idx`, LSB-first bit `idx & 7` in byte `idx >> 3`).
   - UI renders **`Official GMS`** when the pair is in active `slice_overrides` OR its base bitset bit equals `1`, and **`Kit Model Est.`** otherwise.
3. **Pick Share vs Match Presence Display (`F2-S1` Alignment)**:
   - `tier_lists.min.json` preserves raw `pick_rate` (normalized hero share summing to `~1.0` across 133 heroes) for strict schema parity with `tier_lists.csv`.
   - `#/tier-list` and `#/heroes` display **Match Presence** (`pick_rate * 10`, summing to `~10.0`) alongside `ban_rate` and `contest_rate` (`clip(pick_rate * 10 + ban_rate, 0, 1)`), eliminating visual arithmetic confusion.
4. **Flex-Pick Lane Slots & `DraftEngine` Parity (`F2-S3` / `F4-S3`)**:
   - **Approved**: Both Python `DraftEngine.predict_draft` (`_composition_score`) and TS `draftEngine.ts` (`predictDraft`) accept optional `ally_lanes` / `enemy_lanes` slot overrides (`allyLanes` / `enemyLanes` in TS), falling back to `hero.primary_lane` when omitted/unassigned. This preserves `±0.0005` (`5e-4`) parity against unquantized Python Parquet `DraftEngine` (accounting for `scale=10000` `±5e-5` Int16 rounding across 35 matrix lookups) and exact parity on quantized `data/web/` inputs, while supporting legitimate flex picks without false `Double Lane` warnings.
5. **Lane Icons & Offline Fallback**:
   - **Approved**: `manifest.min.json` `lanes` is keyed by numeric CMS ID strings (`"1"`–`"5"`, e.g., `"1": "EXP Lane"`, `"2": "Mid Lane"`, `"3": "Roam"`, `"4": "Jungle"`, `"5": "Gold Lane"`). `web/` maps lane slug (`exp`/`mid`/`roam`/`jungle`/`gold`) ↔ CMS numeric ID to render `manifest.lanes[cmsId].icon` CDN URLs with 5 inline `<svg>` lane fallbacks bundled directly in `web/` (zero `assets/lanes/` scraper or staging complexity).
6. **Rank-Aware 6/8/10 Bans & Client-Side Ban Advisor (`F4-S3`)**:
   - **Approved**: Auto-default `6` bans (3/side) for `epic`, `8` bans (4/side) for `legend`, and `10` bans (5/side) for `mythic`/`honor`/`glory`/`all` (manual override supported; only active `banLimit` slots exclude heroes). Ban Advisor runs synchronously in `O(133)` (< 1 ms) using `contest_rate`, `meta_score`, counter lift against locked allies, and open enemy lane relevance.
7. **Static Subpath Compatibility**:
   - Vite `base: "./"`, hash routing `#/...`, and pre-build staging of `data/web/` + `assets/heroes/` into `web/public/` guarantee zero path breakage on GitHub Pages.

### Mobile-First Alignment Review Addendum (2026-11-29)
- **Scope Reviewed**: `360×800` (`336px` inner width) and `390×844` primary phone viewports + `>= 768px` / `1280px+` desktop progressive enhancement across all 4 tabs and `data/web/*.min.json`.
- **Key Decisions**:
  - Single-row `52px` sticky Context Bar (`DraftLab`, `max-w-[116px]` Rank `<select>` with short labels `< 480px`, compact Timeframe `<select>`, compact Freshness pill, `min-h-[44px]`) + `<main>` bottom clearance `pb-[calc(72px+env(safe-area-inset-bottom))]` on `< 768px`.
  - `#/tier-list`: non-sticky split filters on `< 640px` + horizontal-scroll lane chips + 2-row mobile card (`grid-cols-4` stat strip).
  - `#/draft`: compact Draft header (`[6 | 8 | 10]`), stacked 2-row `44×44px` Ban Tray on `< 640px`, `grid-cols-2 sm:grid-cols-4` Edge pills, single `min-h-[48px]` slot button opening Radix `Popover` (`Replace Hero` / `Clear Slot`) on `< 640px`, 2-line Advisor cards, top-anchored `visualViewport`-aware mobile Hero Picker sheet, and `localStorage` draft + context persistence (`try/catch`).
  - `#/heroes` & `#/status`: horizontal-scroll/`<select>` filters on `< 640px`, `squarehead`→`head` dense thumbnails (`~4.9 MB` 4G savings), `grid-cols-2 sm:grid-cols-4` Kit Ratings, wrapping Skill Tabs, 2-line Matchup rows, `100dvh`/`92dvh` detail sheet, and `grid-cols-1 sm:grid-cols-2` Bundle Integrity cards.

### Repository Links & `llms.txt` Placement Addendum (2026-12-02)
- **Designer Decision (`ui-ux-designer`) + Architect Approval (`technical-architect`)**:
  - **Repository URL (`https://github.com/lnsdeep/MrOffscreenMVP`)** is surfaced in three zero-clutter locations: (1) a desktop-only (`hidden md:inline-flex`, `>= 768px`) `44×44px` GitHub icon button in `ContextBar`, preserving the `360px` single-row mobile top bar; (2) a **View on GitHub** secondary button (`min-h-[44px]`) beside **Open GitHub Actions Manual Refresh** in Tab 4 (`#/status`); and (3) a subtle `GitHub` link alongside `llms.txt` in the persistent `<footer>` across every route.
  - **`web/public/llms.txt`** (plus `<link rel="alternate" type="text/plain" href="./llms.txt">` in `web/index.html`) is emitted at `/llms.txt` in `web/dist/` to document routes, `data/web/*.min.json`, `data/analytics/*.csv`, and the GitHub repository without inflating JS boot size.

| Reviewer Role | Review Scope | Status | Date / Notes |
| :--- | :--- | :--- | :--- |
| **Domain Expert** | MLBB draft workflows, defaults (`glory` 7d), 6/8/10 bans, comp warnings, sign conventions, `360px` draft usability | `Verified` | **2026-12-02**: Co-designed mobile-first draft/ban tray (`6/8/10` bans) & `localStorage` persistence; Match Presence (`pick_rate * 10`), provenance badges, & Beatrix/Draft domain values verified in `F5-S1-T5`/`F5-S2` |
| **Technical Architect** | Static GitHub Pages feasibility, `< 200 KB` columnar/diff-delta budget, `matrices.min.json` bitsets, `DraftEngine` slot parity (`±0.0005`) | `Approved` | **2026-11-29**: Feasibility & mobile-first payload/parity contracts synced into `ARCHITECTURE.md` §5; `164,859 B` gz boot & `DraftEngine` parity verified in `F5-S2` |
| **UI/UX Designer** | `360px`–`390px` zero-overflow layout, `>= 44×44px` touch targets, `dvh` sheets, `squarehead`→`head` priority, WCAG AA | `Approved` | **2026-12-02 (`F5-S1-T5`)**: Pre-QA Playwright audit across `360×800`, `390×844`, `1280×800`, subpath `/MrOffscreenMVP/`, lazy `hero_details`, offline SVG fallbacks, `Escape` focus restore, and WCAG AA tokens (`18.3:1`) approved |
| **Front-End Developer** | Tailwind/Radix implementation feasibility (`Popover` slot actions, `grid-cols-4`, `dvh`, `localStorage` `try/catch`) | `Done` | **2026-12-02**: All 4 tabs (`F4-S1`–`F4-S4`) built, `48/48` Vitest tests & `tsc --noEmit` passing |
| **Business Analyst & QA** | Alignment with `BACKLOG.md` `F2-S3`, `F3-S1`, `F4-S0`..`F4-S4`, `F5-S1..S2` Acceptance Criteria & 5-layer release gate | `Approved` | **2026-12-02 (`F5-S2`)**: `56/56` Playwright cells + deep E2E + docs continuity verified; `F4-S0`..`F5-S2` `Done` and `APPROVED` in `QA_GATE.md` |


## Organic Search UX & Accessibility Updates (`2026-12-25`, Implemented & QA Approved)
- Added compact single-line semantic `<h1>` in `TierListView.tsx` matching the active rank/lane intent without pushing cards below the fold on `360×800`.
- Converted hero grid cards and Top 10 matchup rows in `HeroesView.tsx` and nav items in `ContextBar.tsx` / `BottomNav.tsx` to real `<a href>` links with `preventDefault()` SPA interception for crawlability and instant client transitions.
- Split **Countered By** in `HeroesView.tsx` into **Direct Lane Counters** vs **Teamwide Threats (Cross-Lane)** to match pre-rendered HTML and `/llm/*.txt`.
- Added collapsible below-the-fold methodology `<details>` above `<footer>` in `App.tsx`, and wrapped pre-rendered fallback tables in `overflow-x:auto` for zero horizontal overflow on `360×800`.

## Feature `F8` UX Additions (`2026-12-25`)
- **5-Tab Primary Navigation**: `Meta` | `Draft` | `Heroes` | `Armory` | `Trust` (`grid-cols-5` on mobile, `72px` per tab at `360px`, all `>= 44×44px`).
- **Cross-Lane Fuzzy Search**: Search bypasses active lane filter across Draft Picker, Tier List, and Hero Explorer (ranking in-lane first, subtle `Off-lane` / `Showing matches across all lanes` & `Closest matches` hints).
- **Draft Slot Quick-Build Popover & Merged Fight Plan**: Mobile & desktop filled draft slots expose lazy `DraftSlotBuildPreview` (**Full Builds →** & **Customize →**). The former `Counter-Items` tab is superseded by the merged **`Fight Plan`** 3rd Advisor tab (`F14`, `2026-12-26`).

## Feature `F14` UX Additions — Merged Draft `Fight Plan` (`2026-12-26`)
- **Advisor Tabs**: `Counter-Picks` | `Ban Threats` | **`Fight Plan`** (shows `5v5` badge when all 10 heroes are locked, or checklist item count while drafting).
- **No Auto-Switch / No "Me" Mode / No Red-Plan Toggle**: Always respects the user's active tab. When all 10 heroes (`5` Blue + `5` Red) are selected and `Fight Plan` is not open, a compact emerald hint line appears below the 10-slot Draft Board (*"All 10 heroes selected — click **Fight Plan** below to see who each hero should focus, avoid, and build against."*). Clicking the inline `Fight Plan` button scrolls smoothly and opens the tab manually.
- **Per-Ally Cards (`grid-cols-1 lg:grid-cols-2`)**: Each Blue hero gets a dedicated card with:
  - Clickable header (`<a href="${appBasePath}heroes/${slug}/">`) with `40px` `squarehead`→`head` avatar, lane badge, roles, and **`Builds →`**.
  - **Focus (Top 2–3)**: Strictly disjoint positive/even matchups (`> -0.3%`), labeled honestly (`Strong` `>= +1.5%`, `Edge` `>= +0.3%`, `Even`), with `Official GMS` / `Kit Model Est.` badge + concise `Rule-Based Fit` tag (e.g., *Max-HP shred vs high HP*).
  - **Avoid / Watch Out (Top 1–2)**: Negative matchups (`<= -0.3%`), labeled `Watch Out` / `Hard Threat` (`<= -1.5%`), with provenance + caution tag (or *"No major bad matchups"* when empty).
  - **Counter-Items for `<Hero>`**: Tailored `suggestBuildSwapsForAlly()` swaps/covered pills showing exact `Swap X → Y`, enemy names, and `Build Lab →` deep link — eliminating ambiguity over which hero should buy which counter-item.
- **All Heroes Clickable**: Every Blue ally header and every Red Focus/Avoid enemy target navigates to that hero's full page (`/heroes/<slug>/`) with SPA interception and valid SEO/new-tab `href`.
- **Collapsible Team Counter-Item Checklist**: Secondary `<button aria-expanded>` checklist below the 5 ally cards preserves official passive summaries + gold costs + Armory link, and explicitly adds **`Buy on: [Ally Hero Names]`** tags.
- **Armory (`/armory/{items,spells,emblems}/`) & Custom Build Lab (`/build/`)**: Browsable official catalog with clickable recipe trees + interactive 6-item/spell/emblem builder showing deterministic **Total Bonus Stats** (`40%`/`45%` CDR & `100%` Crit cap alerts) and shareable `?h&l&s&e&t&i` URLs.

## Features `F15`–`F16` UX Additions — `Completed` + `Popular` Armory, 6-Tab Nav & Visual Build Lab (`2026-12-26`)
- **6-Tab Primary Navigation**: `Meta` | `Draft` | `Heroes` | **`Build`** | `Armory` | `Trust` (`grid-cols-6` at `360px` = `60×60px` touch targets; compact `md` `768px` top bar hides `"MLBB"` prefix + nav icons and uses short rank labels for `118px` clearance; `lg+` shows full brand + icons). `Build` highlights independently of `Armory`.
- **Equipment Catalog (`/armory/items/`)**: Defaults to **`Completed`** tier (`Completed | Mid | Basic | All Tiers`) + **`Popular`** sort (`Popular | Gold: High → Low | Gold: Low → High | Name A–Z`), sinking potions & `0g` hero toggles to the bottom. Mobile `< 640px`: Row 1 Search, Row 2 2-col `Tier + Sort`, Row 3 horizontal Category chips. Cards display compact `#1` / `#1 · 94h` green popularity pills.
- **Custom Build Lab (`/build/`)**: All 5 Spell/Emblem/T1–T3 Talent selectors use visual Radix `Dialog` icon pickers (`12/12` spells, `7/7` emblems, `26/26` talents) with inline clear (`×`) buttons. Equipment slot picker shares `equipmentFilter.ts` (`Completed` + `Popular` defaults, single-line `shrink-0 whitespace-nowrap` `#1 · 94h` badges). Shareable URL `replaceState` waits for catalog load, with selectable manual copy fallback if Clipboard API is unavailable.
