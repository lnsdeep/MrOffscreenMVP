<div align="center">

# ⚔️ MLBB DraftIQ <br><sub>by MrOffscreenMVP</sub>

### Your free, ad-free, open-source buddy for smarter MLBB drafts, full 6-item builds, and zero-BS ranked stats.

![Free Forever](https://img.shields.io/badge/Price-Free_Forever-10B981?style=flat-square)
![Zero Ads](https://img.shields.io/badge/Ads-Zero._Seriously.-F59E0B?style=flat-square)
![Open Source](https://img.shields.io/badge/Open_Source-Clone_&_PR_Welcome-38BDF8?style=flat-square)
![CI](https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/ci.yml/badge.svg)
![Pages](https://github.com/lnsdeep/MrOffscreenMVP/actions/workflows/deploy_pages.yml/badge.svg)
![Built with Antigravity](https://img.shields.io/badge/Built_with-Google_Antigravity_%2B_Gemini_4_Helium-8B5CF6?style=flat-square)

<br>

### 🚀 Open the App Right Now (No Login, No Popups, No Nonsense)

| Tab | What it helps you do in 5 seconds |
| :--- | :--- |
| [🏆 **Meta Tier List**](https://lnsdeep.github.io/MrOffscreenMVP/) | See who's actually running your rank (`Epic` → `Mythical Glory+`) and lane |
| [⚔️ **5v5 Draft Room**](https://lnsdeep.github.io/MrOffscreenMVP/draft/) | Mock a full 5v5 draft, check win odds, get counter-picks, bans & **counter-items** |
| [🔍 **Heroes & Builds**](https://lnsdeep.github.io/MrOffscreenMVP/heroes/) | Read clean hero skills, matchups, **full 6-item builds**, boot blessings & swaps |
| [🧪 **Build Lab**](https://lnsdeep.github.io/MrOffscreenMVP/build/) | Top-level visual builder: icon pickers for spells/emblems/talents, 6 filtered slots & **shareable link** |
| [🛡️ **Armory Catalog**](https://lnsdeep.github.io/MrOffscreenMVP/armory/items/) | Browse items (**`Completed` + `Popular`** default!), recipe trees, spells, emblems & talents |
| [📊 **Trust & Status**](https://lnsdeep.github.io/MrOffscreenMVP/status/) | Check when data last synced and how honest our prediction model actually is |

</div>

---

## 🎮 Wait… Why Does This Exist?

Because checking a counter-pick or build on your phone during a **30-second draft countdown** shouldn't mean closing three pop-up ads, dodging an auto-playing video, and squinting at a 3-item stub.

**MLBB DraftIQ** is a fun passion/timepass project built to be:
- **Fast on phones first** (designed around `360px`–`390px` screens, works smoothly on desktop too!)
- **100% Free & Zero Ads** — no accounts, no paywalls, no creepy popups
- **Honest about numbers** — clearly separates **Official Moonton stats** from **Model Estimates**, **Curated Builds**, and **Wiki gap-fills**
- **Completely Open Source** — zero secret backend, zero hidden database, just clean data and code living right here on GitHub

---

## ✨ Cool Things You Can Do With It

- 🏆 **Real Rank-by-Rank Meta (`S+` to `D`)** — Filter by `Epic`, `Legend`, `Mythic`, `Mythical Honor`, `Mythical Glory+`, or `ALL` (`1d` / `3d` / `7d` / `15d` / `30d`). Sort by **Match Presence** (`pick_rate × 10`), Ban Rate, Win Rate, or **Rank Delta** (*who jumps in Glory vs. Epic!*).
- ⚔️ **5v5 Draft Room + Merged Fight Plan & Counter-Items** — Lock picks, flex heroes across lanes, toggle **`6` / `8` / `10` bans**, watch live win-odds shift, tap any filled slot for a **Quick-Build Preview**, and click **`Fight Plan`** (a subtle hint appears once all 10 heroes are locked — zero auto-switching!) to see **every Blue hero's Focus targets, Avoid threats, and exact Counter-Item swaps**, with clickable hero links straight to full builds and a collapsible Team Counter-Item Checklist showing who buys what!
- 🔎 **Typo-Forgiving, Cross-Lane Hero Search** — Type `akay` while filtered to `Jungle` and we'll still hand you **Akai** (with a neat `Off-lane` badge). Works with acronyms (`yss` → `Yi Sun-shin`), compact names (`xborg`), and late-night thumb typos (`balmnd`, `valntina`, `fany`).
- 🧱 **Full 6-Item Builds + Shoe Blessings + Swaps** — Every hero gets **full 6-item setups** (`mlbbhub.com`), highlighted `CORE` items, **Roam / Jungle blessings right on the boots where they belong** (e.g., `Roam · Conceal`, `Jungle · Ice Retribution`), Lv. 60 emblem + 3 talent icons, **Optional Situational Swaps** (including blessing swaps!) telling you *what to replace* and *when*, plus a collapsible **MLBB Core** ranked WR%/Pick% summary underneath.
- 🛡️ **Complete Armory (`152` Items · `12` Spells · `7` Emblems · `26` Talents)** — Opens directly on **`Completed` + `Popular`** (ranked from real `mlbbhub` + `mlbbcore` builds — potions & `0g` toggles sink to the bottom!), with quick switches to `Mid`, `Basic`, `All Tiers`, and `Gold` sorts. Click any item to trace **`Built From` → `Builds Into`** recipes (`152/152` gold costs!).
- 🧪 **Top-Level Custom Build Lab + Visual Icon Pickers** — Promoted to its own **`Build`** tab in both mobile & desktop nav! Load any hero's full 6-item build in one tap, pick **Spells (`12/12`), Emblems (`7/7`), and Talents (`26/26`) with real icons**, filter each item slot by `Completed`/`Mid`/`Basic`/`All` + `Popular`, watch **CDR (`40%` / `45%` cap)**, **Crit (`100%` cap)**, Attack, Defense, Pen, Lifesteal, Move Speed, and Total Gold recalculate live, then share a `?h&l&s&e&t&i` link. *(Base hero stats are excluded because Moonton CMS doesn't publish them.)*
- 🤖 **LLM-Friendly Knowledge Feeds (`llms.txt` + `158` `/llm/*.txt` Files)** — Every search & AI crawler is explicitly allowed in `robots.txt` with `Past 7 days` (`:7`) patch-versioned plain Markdown feeds: a compact single-fetch **`llm/meta-summary.txt`**, rank meta, lane/role counters, deduplicated equipment catalogs, FAQ, and **all `134` individual hero profiles** (`/llm/heroes/<slug>.txt`) with clear citation links and `&l=` Build Lab URLs.

---

## 🔄 How It Stays Fresh While We Sleep

There is **no server running 24/7**. GitHub Actions wakes up on a polite schedule, pulls only what changed, crunches the math, commits clean files, and redeploys GitHub Pages automatically:

| Workflow | Auto Schedule | Retrains Model? | What It Refreshes | When to Run Manually & What to Set |
| :--- | :--- | :---: | :--- | :--- |
| [`weekly_refresh.yml`](.github/workflows/weekly_refresh.yml) | **Sundays 01:30 UTC** | **Yes** *(5-fold CV)* | Live Moonton rank win/pick/ban rates, embedded subhero counters, tier lists, counter/synergy matrices & web bundles | Right after a **new hero drops** or for mid-week tier updates (defaults work; set `force_refresh: true` to re-run the same UTC day). |
| [`sync_images.yml`](.github/workflows/sync_images.yml) | **Sundays 03:00 UTC** | **No** | Diff-only hero portraits, squareheads & avatars into `assets/heroes/` *(skips `build`/`export-web` if unchanged)* | When a **new hero or revamp icon** is missing or outdated (`force: false` usually enough; `force: true` re-downloads all). |
| [`weekly_reference_sync.yml`](.github/workflows/weekly_reference_sync.yml) | **Wednesdays 02:00 UTC** | **No** | Official items/emblems/spells/patch notes, Fandom gold/CD/talent gap-fills, `mlbbcore.com` WR% cores, **`mlbbhub.com` full 6-item builds** & icons | Right after a **new patch** tweaks items, spells, emblems, or builds (leave defaults `true`; set `force_refresh: true` to bypass cache/revid checks). |
| [`seasonal_static_sync.yml`](.github/workflows/seasonal_static_sync.yml) | **Manual only** | **Only if `sync_matchups: true`** | Full hero details/skills/lore/combos (`force_static` + `sync_combos`) & deep `30d` per-hero counters/synergies (~804 reqs) | **Monthly** or **14 days post-patch** (when Trust shows *Refresh Recommended*): set `force_static: false, sync_matchups: true, matchup_days: "30"`. Use `force_static: true` for a new season or hero rework. |
| [`ci.yml`](.github/workflows/ci.yml) + [`deploy_pages.yml`](.github/workflows/deploy_pages.yml) | **Every push / PR** *(+ auto-chained on data changes)* | **No** | Runs lint + tests + builds **`154` static HTML pages**, **`llms.txt` + `158` `/llm/*.txt` feeds**, and deploys GitHub Pages | Only trigger `deploy_pages.yml` manually if a previous Pages deploy failed without code changes. |

> **Tip**: Check the live **Trust** tab in the app first — it shows exact ages for **Model Trained**, **Deep Matchups**, **Rank Stats**, and the **Latest Patch**, and tells you whether the model is `Fresh`, `Post-Patch Settling`, or `Refresh Recommended`.

---

## 🤝 Built for Tinkerers — Clone It, Remix It, Open a PR!

Whether you write code by hand or jam with **Claude Code**, **Google Antigravity**, **Cursor**, **Codex**, or any other AI coding buddy — **you are 100% welcome here!**

- 💡 Spot a weird build, missing stat, or UI bug? [Open an Issue](https://github.com/lnsdeep/MrOffscreenMVP/issues) — no coding required!
- 🍴 Want to build your own MLBB tool on top of our clean Parquet/CSV datasets? Check [`data/README.md`](data/README.md)!
- 🤖 Using an AI coding agent? Point it at [`AGENTS.md`](AGENTS.md) (our quick-start map & repo rules) and [`.agents/skills/mlbb-team/SKILL.md`](.agents/skills/mlbb-team/SKILL.md) — it'll understand the whole repo in seconds.
- 🛠️ Ready to send a PR? Read the short, friendly [`CONTRIBUTING.md`](CONTRIBUTING.md)!

### Want to Run It Locally? (Copy-Paste Quick Start)

**1. Web App (`web/`, Node 20 LTS)**
```powershell
cd web
npm ci
npm run dev        # live local dev server
npm run typecheck  # TypeScript check
npm test           # Vitest unit & UI tests
npm run build      # stages assets + builds site + generates SEO & LLM files
```

**2. Python Data Pipeline (`mlbb-ds`, Python 3.12)**
```powershell
python -m venv .venv
.\.venv\Scripts\pip install -e ".[dev,parquet]"

# Fetch fresh official + reference + full 6-item build data
.\.venv\Scripts\mlbb-ds.exe discover --force --verify
.\.venv\Scripts\mlbb-ds.exe sync-reference --third-party --builds --full-builds --icons

# Rebuild clean tables, analytics (5-fold CV, 30d Mythic+ matchups), and < 200 KiB web bundles
.\.venv\Scripts\mlbb-ds.exe build
.\.venv\Scripts\mlbb-ds.exe analyze --export-web

# Check everything
.\.venv\Scripts\ruff.exe check src tests
.\.venv\Scripts\pytest.exe -v
```

*(Note: `mlbb-ds analyze` accepts `--matchup-ranks`, `--matchup-days`, `--subhero-ranks`, `--subhero-days`, `--min-appearance`, `--max-abs-lift`, and `--cv-folds` — defaulting to `30d` Mythic/Honor/Glory matchups with `>= 0.2%` pick rate, `>±15%` anomaly rejection, and 5-fold grouped CV. GitHub Actions only retrains the model when rank stats or matchups change — never on reference-only or image-only syncs!)*

*(Just tweaking the UI? Skip Step 2 completely — all fresh `data/web/*.min.json` bundles and icons are already committed in the repo!)*

---

## 🧠 How the Repo Is Organized

| Folder | Plain-English Tour |
| :--- | :--- |
| `web/` | The React + TypeScript + Tailwind + Radix UI + TanStack Table web app |
| `src/mlbb_ds/` | Polite Python collectors, normalizers, tier/matchup analytics & JSON exporter |
| `data/` | Clean `.csv` / `.parquet` tables + compact `data/web/*.min.json` browser bundles |
| `assets/` | Diff-only hero portraits and equipment/emblem/spell icons |
| `tests/` | Offline Python unit tests (fast & polite — no hammering live APIs!) |
| `.github/workflows/` | Automated Sunday/Wednesday syncs, CI checks & GitHub Pages deploys |
| `.agents/` | Our 8-agent team specs, architecture notes, UX spec, backlog & QA release gate |

---

## 💛 Big Thank You & Data Credits

MLBB DraftIQ only exists because awesome communities and sources share clean game info:

- **[Moonton / Mobile Legends: Bang Bang](https://www.mobilelegends.com/)** — Official hero catalog, skills, relations, ranked win/pick/ban stats, matchups, equipment/emblem/spell catalogs, patch notes & artwork (`© Moonton`).
- **[MLBB Wiki (Fandom)](https://mobile-legends.fandom.com/wiki/Mobile_Legends:_Bang_Bang_Wiki)** — Equipment gold costs & recipes (`152/152` matched, incl. `Athena's Shield` ↔ `Valkyrie's Shield`), battle spell cooldowns (`12/12`), and all `26` universal emblem talents.
- **[MLBB Hub (`mlbbhub.com`)](https://mlbbhub.com/)** — Curated **full 6-item hero builds**, core highlights, boot blessings, emblems/talents & hero-specific situational swap advice (`134/134` heroes, fetched politely respecting `robots.txt: Allow: /` and avoiding `/api/`).
- **[MLBB Core (`mlbbcore.com`)](https://mlbbcore.com/)** — Ranked **Win% / Pick% core build stats** (1 polite GET/week).

---

## 🤖 Built With Google Antigravity + Gemini 4 Helium

This project is dreamed up, coded, documented, and QA-checked inside **Google Antigravity** using **Gemini 4 Helium** with a fun 8-agent squad ([`.agents/skills/mlbb-team/SKILL.md`](.agents/skills/mlbb-team/SKILL.md)):

`Technical Architect` · `Domain Expert` · `UI/UX Designer` · `Business Analyst` · `Quality Assurance` *(holds the independent push veto in [`.agents/team/QA_GATE.md`](.agents/team/QA_GATE.md)!)* · `Data Engineer` · `Data Science Developer` · `Front-End Developer`

---

## ❓ Quick FAQ

**Is it really free with no ads?**  
Yep. Hosted on GitHub Pages, powered by static JSON + free GitHub Actions minutes. No ad scripts, no tracking walls, no subscriptions.

**Where do AI/search crawlers look?**  
We pre-render **`154` static HTML pages**, a clean [`sitemap.xml`](https://lnsdeep.github.io/MrOffscreenMVP/sitemap.xml), a compact [`/llms.txt`](https://lnsdeep.github.io/MrOffscreenMVP/llms.txt), and **`158` split `/llm/*.txt` feeds** (single-fetch `meta-summary.txt`, `Past 7 days` rank meta, lane/role counters, equipment, spells, emblems, FAQ, and all `134` hero profiles).

**Can I fork this and turn it into my own project?**  
Please do! Star it if you like it, send a PR if you improve something, or build something totally wild on top of the data. Have fun in the Land of Dawn! ✨
