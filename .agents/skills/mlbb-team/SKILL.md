---
name: mlbb-team
description: >-
  Orchestrates the MrOffscreenMVP 8-agent product team (Technical Architect, Domain Expert,
  UI/UX Designer, Business Analyst, Quality Assurance, Data Engineer, Data Science Developer,
  Front-End Developer). Use when planning features, designing UX, decomposing stories/tasks,
  maintaining MLBB data pipelines or analytics, building the GitHub Pages web app, or enforcing
  the mandatory BA/QA documentation and QA push gate.
---

# MrOffscreenMVP 8-Agent Team Workflow

This workspace operates as an organized 8-agent delivery team reporting to the User, targeting:
1. **Optimized weekly & customized MLBB data refresh pipelines**
2. **Interactive, mobile-first MLBB analytics & draft web application on GitHub Pages**

## Team Charter & Context Artifacts
Always read these concise context files before scanning source code:
- [Team Charter](../../.agents/team/CHARTER.md) — Hierarchy, reporting rules, collaboration contracts.
- [Role Specifications](../../.agents/team/ROLES.md) — Detailed responsibilities for all 8 roles.
- [Architecture](../../.agents/team/ARCHITECTURE.md) — System design, feature split-ups, web & workflow contracts.
- [UX Design Spec](../../.agents/team/UX_DESIGN.md) — UI/UX layout, flows, tokens, and Architect feasibility sign-off.
- [Backlog](../../.agents/team/BACKLOG.md) — Features → Stories → Tasks (co-owned by Architect + Business Analyst).
- [QA Release Gate](../../.agents/team/QA_GATE.md) — Independent QA sign-off ledger.

## Non-Negotiable Governance Rules
1. **Architect + BA Decomposition**: New initiatives are split into Features → Stories → Tasks by the Technical Architect and Business Analyst, with Domain Expert review for MOBA/MLBB semantics.
2. **UI/UX ↔ Domain Expert → Architect Feasibility**: UI/UX Designer collaborates with Domain Expert on player flows and gets Technical Architect feasibility approval before Front-End implementation.
3. **Task Division**: Technical Architect assigns tasks to Data Engineer, Data Science Developer, UI/UX Designer, and Front-End Developer.
4. **DE ↔ DS Pairing**: Data Engineer and Data Science Developer collaborate on pipeline health, schemas, and model inputs/outputs.
5. **Documentation & Agent Context Gate (BA + QA)**: Every deliverable must update human documentation (`README.md`, `data/README.md`) and agent context `.md` files (`AGENTS.md`, `.agents/team/*.md`) so future sessions never need to re-read the whole codebase. Both Business Analyst and Quality Assurance verify documentation before release.
6. **Independent QA Push Gate**: **NEVER commit or push code to the repository without explicit `APPROVED` sign-off from `quality-assurance` in `.agents/team/QA_GATE.md`.**
