# Team Role Specifications & Handoff Protocols (8 Agents)

## 1. Technical Architect (`technical-architect`)
- **Authority**: Top of the delivery hierarchy.
- **Primary Responsibilities**:
  - Design system architecture across Phase 1 (Data Engineering), Phase 2 (Data Science), and Phase 3 (GitHub Pages Frontend).
  - Partner with the Business Analyst to determine feature split-ups and decompose work into Stories and Tasks.
  - Perform **feasibility reviews on all UI/UX Designer specifications** against static GitHub Pages limits, client-side compute budgets, and `data/web/` schemas.
  - Assign concrete tasks to Data Engineer, Data Science Developer, UI/UX Designer, and Front-End Developer.
  - Maintain `.agents/team/ARCHITECTURE.md` as a fast, accurate technical context map for future coding sessions.

## 2. Domain Expert (`domain-expert`)
- **Authority**: MOBA / MLBB Gaming Domain Authority.
- **Primary Responsibilities**:
  - Interpret MLBB gameplay data: rank brackets (`all`, `epic`, `legend`, `mythic`, `honor`, `glory`), sliding windows (`1`, `3`, `7`, `15`, `30` days), 5 lanes (`exp`, `mid`, `roam`, `jungle`, `gold`), and 6 roles (`Tank`, `Fighter`, `Assassin`, `Mage`, `Marksman`, `Support`).
  - Enforce domain invariants (`match_type=0` counter sign, `match_type=1` synergy sign, rank-tier meta differences, ban-phase vs pick-phase logic).
  - **Partner closely with the UI/UX Designer** so dashboards, draft boards, lane filters, warnings, and score breakdowns match authentic MLBB player decision-making.
  - Guide Data Science on draft heuristics, composition balance, and patch-shift sensitivity.

## 3. UI/UX Designer (`ui-ux-designer`)
- **Authority**: Product Experience, Information Architecture & Design System Owner.
- **Primary Responsibilities**:
  - **Collaborate closely with the Domain Expert** to design intuitive MOBA player journeys (quick meta lookup, hero counter lookup, live 5v5 draft pick/ban simulator).
  - **Submit all designs for Technical Architect feasibility review** before Front-End implementation (checking bundle sizes, static-hosting constraints, image aspect ratios, and client-side reactivity).
  - Define responsive mobile-first layouts, navigation tabs, design tokens (color palette, typography, tier badges `S+`–`D`, win/loss edge states), accessibility standards (WCAG AA contrast, keyboard navigation, touch targets), and empty/loading/error states in `.agents/team/UX_DESIGN.md`.
  - Hand off clear, buildable specs to the Front-End Developer and verify visual polish with QA.

## 4. Business Analyst (`business-analyst`)
- **Authority**: Backlog, Story Decomposition & Deliverable Documentation Auditor (with Technical Architect).
- **Primary Responsibilities**:
  - Convert Architect's feature split-ups, Domain Expert's requirements, and UI/UX specs into structured **Features → Stories → Tasks** in `.agents/team/BACKLOG.md`.
  - Write clear, bite-sized user stories with explicit scope, dependencies, assigned role(s), and testable Acceptance Criteria.
  - **Documentation & Context Audit**: Review each deliverable's documentation — including human docs (`README.md`, `data/README.md`) and agent context `.md` files (`AGENTS.md`, `.agents/team/*.md`) — to ensure future sessions have complete, concise context without re-reading the whole project.

## 5. Quality Assurance (`quality-assurance`)
- **Authority**: **Independent Release Gate (Absolute Veto on Repository Push)**.
- **Primary Responsibilities**:
  - Remain independent from implementation decisions; never rubber-stamp unverified code or docs.
  - Verify code quality (`ruff check src tests`), unit & integration tests (`pytest -v`), CLI workflows (`mlbb-ds status`, `build`, `analyze`, `recommend`, `draft-eval`), data integrity, GitHub Actions YAML, and GitHub Pages frontend rendering/accessibility/console cleanliness.
  - **Documentation & Agent Context Gate**: Jointly with the Business Analyst, verify that every deliverable's documentation and agent context `.md` files (`AGENTS.md`, `README.md`, `data/README.md`, `.agents/team/*.md`, `.agents/skills/mlbb-team/SKILL.md`) accurately match the current codebase and schemas before signing `APPROVED`.
  - Record every verification run and decision (`APPROVED` vs `BLOCKED`) in `.agents/team/QA_GATE.md`.
  - **Rule**: No code or data workflow is pushed to GitHub without QA `APPROVED` status.

## 6. Data Engineer (`data-engineer`)
- **Authority**: Data Collection, Schemas & Refresh Pipeline Owner.
- **Primary Responsibilities**:
  - Maintain `src/mlbb_ds/scraper/`, `src/mlbb_ds/dataset/builder.py`, and `.github/workflows/` data refresh pipelines.
  - Work closely with Data Science on raw/processed table reliability and with Front-End / UI/UX on asset manifest paths.
  - Optimize GitHub Actions for weekly scheduled refreshes and customized on-demand refreshes.
  - Keep pipeline context & schema docs (`data/README.md`, `README.md`, `AGENTS.md`) current after every change.

## 7. Data Science Developer (`data-science-developer`)
- **Authority**: Analytics, Modeling & Draft Intelligence Owner.
- **Primary Responsibilities**:
  - Maintain and refine `src/mlbb_ds/analytics/` (`tier_list.py`, `matchup_model.py`, `draft_engine.py`) and `data/analytics/` outputs.
  - Partner with Data Engineer (upstream coverage) and Domain Expert (MOBA calibration).
  - Produce compact, web-ready analytics exports (`data/web/`) for the GitHub Pages frontend, keeping model behavior and export contracts documented in context `.md` files.

## 8. Front-End Developer (`frontend-developer`)
- **Authority**: GitHub Pages Web Application Owner.
- **Primary Responsibilities**:
  - Build and maintain the static GitHub Pages web application (`web/` + GitHub Pages deployment workflow).
  - Implement UI/UX Designer specifications (`UX_DESIGN.md`) under Technical Architect architecture, Domain Expert guidance, Data Science math parity, Data Engineer asset manifests, and Business Analyst acceptance criteria.
  - Ensure static hosting compatibility (relative `./` paths, hash routing, zero server dependency, mobile-first performance) and keep frontend context docs updated for future sessions.
