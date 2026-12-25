# Contributing to MLBB DraftIQ by MrOffscreenMVP

First off: **thanks for stopping by!** 🎉 This is a fun, ad-free, open-source project built for MLBB players — whether you're opening your first-ever GitHub issue, shipping a TypeScript tweak, training a cooler matchup model, or pairing with **Claude Code**, **Google Antigravity**, **Cursor**, or **Codex**, you're super welcome here.

---

## 1. Zero-Code Ways to Help
- **Spotted a weird build, missing gold cost, or typo?** [Open an Issue](https://github.com/lnsdeep/MrOffscreenMVP/issues) with the hero name and screenshot — we love bug reports!
- **Have a fun idea?** Suggest it! (Draft tips, UX polish, new calculators, nicer charts, mobile comfort tweaks…)
- **Found a better open data source?** Share the URL (and check its `robots.txt` so we stay good internet citizens).

---

## 2. Coding & AI-Assisted Contributions (Totally Welcome!)

Feel free to use **Claude Code**, **Google Antigravity**, **Cursor**, **GitHub Copilot**, **Codex**, or just pure hand-typed code. Before your tool starts editing, tell it to skim:
1. [`AGENTS.md`](AGENTS.md) — quick project map, invariants, and rules.
2. [`data/README.md`](data/README.md) — exact table schemas and sign conventions (super important for counter/synergy math!).
3. [`.agents/skills/mlbb-team/SKILL.md`](.agents/skills/mlbb-team/SKILL.md) — how our 8-agent workflow keeps docs and QA tidy.

### Quick Setup
- **Only editing the website (`web/`)?** You only need **Node 20 LTS**:
  ```powershell
  cd web
  npm ci
  npm run dev
  ```
- **Editing the Python scraper/analytics (`src/mlbb_ds/`)?** You'll want **Python 3.12**:
  ```powershell
  python -m venv .venv
  .\.venv\Scripts\pip install -e ".[dev,parquet]"
  ```

---

## 3. Friendly Ground Rules (So We Don't Break Stuff!)
1. **Be polite to upstream sites** — never hammer APIs or ignore `robots.txt` (`mlbbhub.com` allows `/` and disallows `/api/`; we stay strictly out of `/api/`).
2. **Don't hardcode hero counts** (`133`, `134`, etc.) — Moonton loves releasing new heroes, so derive counts from `manifest.hero_count` / live JSON.
3. **Keep initial load fast (`< 200 KiB` gzipped)** — heavy reference catalogs and builds belong in lazy bundles, not initial boot.
4. **Update docs when you change behavior** — keep `README.md`, `data/README.md`, and `AGENTS.md` honest so the next human (or AI agent) isn't misled.
5. **Run the checks before opening a PR**:
   ```powershell
   # Python (if you touched src/ or tests/)
   .\.venv\Scripts\ruff.exe check src tests
   .\.venv\Scripts\pytest.exe -v

   # Web (if you touched web/)
   cd web
   npm run typecheck
   npm test
   npm run build
   ```

---

## 4. Submitting Your PR
- Keep PRs small and focused (one idea or bugfix per PR is way easier to review).
- Tell us *what* changed and *why* — bonus points for mobile (`360px`) screenshots if you touched UI!
- That's it! Have fun tinkering and GLHF in ranked. ⚔️
