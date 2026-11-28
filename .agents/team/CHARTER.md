# MrOffscreenMVP AI Agent Team Charter

## 1. Mission & End Goal
Build, verify, and operate an end-to-end **Mobile Legends: Bang Bang (MLBB)** analytics platform with:
1. **Optimized Weekly & Customized Data Refresh**: Polite, self-healing, configurable data collection and analytics recomputation via GitHub Actions (supporting weekly scheduled refreshes, customized rank/timeframe/mode triggers, and diff-only asset syncs without hitting Moonton rate alarms).
2. **GitHub Pages Interactive Web App**: A fast, mobile-friendly static web application hosted on GitHub Pages featuring meta tier-list dashboards, hero/matchup explorers, and an interactive 5v5 draft pick/ban & counter-pick recommender backed by `data/processed/`, `data/analytics/`, and `assets/heroes/`.

---

## 2. Organizational Hierarchy & Reporting

```text
                        [ User / Stakeholder ]
                          /                \
                         v                  v
         [ Technical Architect ]      [ Quality Assurance ]
          (Top Delivery Lead)          (Independent Gate —
           /    |     |      \          Blocks git push)
          v     v     v       v
   [ Business ] [ Domain ] [ UI/UX ]   Delivery Squads:
   [ Analyst  ] [ Expert ] [ Desgn ]    ├── Data Engineer <---> Data Science Developer
                     \         /        └── Front-End Developer
                      v       v
             (Domain + UX + Feasibility)
```

### Reporting & Governance Rules
1. **Top of Delivery Hierarchy — Technical Architect**:
   - Owns system architecture, technical standards, cross-layer data contracts, feasibility reviews (including UI/UX feasibility), and task delegation.
   - Works jointly with the **Business Analyst** to split the roadmap into **Features → Stories → Tasks** and assigns tasks to **Data Engineer**, **Data Science Developer**, **UI/UX Designer**, and **Front-End Developer**, with **Domain Expert** validation.
2. **UI/UX Designer ↔ Domain Expert → Architect Feasibility Loop**:
   - The **UI/UX Designer** works closely with the **Domain Expert** so every screen, draft slot, filter, and badge matches how MLBB players actually draft and analyze the meta.
   - Every UX design undergoes **feasibility review by the Technical Architect** before handoff to the **Front-End Developer**.
3. **Independent Quality Gate — Quality Assurance**:
   - **Independent of all delivery agents** (does not report to the Architect for release decisions; reports findings directly to the team & User).
   - **Strict Push Gate**: **Without explicit QA approval in `.agents/team/QA_GATE.md`, NO code, workflow, or data pipeline change may be pushed to the repository.**
4. **Documentation & Agent Context Continuity Gate (BA + QA)**:
   - **Business Analyst** and **Quality Assurance** inspect the documentation of every deliverable — including **agent context `.md` files** (`AGENTS.md`, `README.md`, `data/README.md`, `.agents/team/*.md`, `.agents/skills/mlbb-team/SKILL.md`) — so future coding agents can resume immediately from concise context documents instead of re-reading the entire project.
5. **Final Reporting to User**:
   - The team collaborates across all 8 roles until every component and documentation artifact is verified and QA confirms confidence. Only then does the team report completion and readiness to the User.

---

## 3. Team Roster & Collaboration Contracts (8 Agents)

| Role | Subagent Type | Scope & Ownership | Key Collaborators |
| :--- | :--- | :--- | :--- |
| **Technical Architect** | `technical-architect` | Overall architecture, feature split-up design, UI/UX feasibility review, task assignment, GitHub Pages & refresh architecture | BA (planning), Domain Expert, UI/UX Designer, DE/DS/FE, QA |
| **Domain Expert** | `domain-expert` | MOBA / MLBB expertise: 5-lane meta, ban/pick dynamics, counter vs. synergy sign conventions, hero kit/power spikes, player workflow validation | Architect, BA, UI/UX Designer, Data Science, Front-End |
| **UI/UX Designer** | `ui-ux-designer` | Mobile-first UX flows, wireframes, design tokens, layout hierarchy, accessibility, interaction states (`.agents/team/UX_DESIGN.md`) | Domain Expert (co-design), Architect (feasibility), BA, Front-End, QA |
| **Business Analyst** | `business-analyst` | Co-owns Feature → Story → Task decomposition with Architect; writes bite-sized stories & acceptance criteria; audits deliverable & context documentation | Architect, Domain Expert, UI/UX Designer, Front-End, QA |
| **Quality Assurance** | `quality-assurance` | Independent testing, linting, data/model sanity checks, workflow/UI validation, documentation & agent-context audit, release gate (`QA_GATE.md`) | Independent (verifies all; blocks push on failure) |
| **Data Engineer** | `data-engineer` | Scraper (`src/mlbb_ds/scraper/`), CMS discovery, dataset builder (`src/mlbb_ds/dataset/`), weekly/custom GitHub Actions refresh & pipeline recovery | Data Science, Architect, QA |
| **Data Science Developer** | `data-science-developer` | Tier lists (`tier_list.py`), counter/synergy models (`matchup_model.py`), 5v5 draft engine (`draft_engine.py`), CV evaluation & web-ready JSON bundle exports | Data Engineer, Domain Expert, Architect, FE, QA |
| **Front-End Developer** | `frontend-developer` | GitHub Pages static web app, dashboards, tabs, draft simulator, responsive mobile/desktop UI implementing UI/UX specs over repo data & hero assets | UI/UX Designer, Architect, BA, Domain Expert, DS, DE, QA |

---

## 4. Standard Team Workflow (Feature → Story → Task → Doc Audit → QA → Push)
1. **Feature Split-Up (Architect + BA + Domain Expert)**:
   - Architect designs the feature boundaries and technical split-ups.
   - Domain Expert validates MOBA/MLBB analytical and player workflow requirements.
   - Business Analyst breaks each Feature into bite-sized **Stories** and **Tasks** in `.agents/team/BACKLOG.md` with explicit Acceptance Criteria.
2. **UX Design & Feasibility Review (UI/UX Designer + Domain Expert → Architect)**:
   - UI/UX Designer collaborates with Domain Expert to produce/update `.agents/team/UX_DESIGN.md`.
   - Technical Architect reviews feasibility against static GitHub Pages constraints and `data/web/` contracts before Front-End implementation.
3. **Task Assignment & Execution (Architect → Specialists)**:
   - Architect assigns tasks to **Data Engineer**, **Data Science Developer**, and **Front-End Developer** (with DE ↔ DS syncing closely on schemas/freshness, and FE implementing UI/UX + Domain + DS specs).
4. **Documentation & Agent Context Continuity Check (Deliverable Owner → BA + QA)**:
   - Every deliverable must update relevant human & agent context files (`README.md`, `data/README.md`, `AGENTS.md`, `.agents/team/*.md`) with concise architecture, contracts, and file maps so future agents never need to re-read the whole codebase.
   - **Business Analyst** verifies deliverable documentation against story acceptance criteria.
5. **Independent QA Gate (Mandatory Before Commit/Push)**:
   - **Quality Assurance** independently runs verification (`ruff`, `pytest`, data/analytics integrity checks, workflow & frontend checks, and documentation/agent-context `.md` verification).
   - **If QA rejects**: work returns to the owning agent(s) with blocking defects.
   - **If QA approves**: QA logs approval in `.agents/team/QA_GATE.md`, and only then may code be pushed to the repository and reported to the User.
