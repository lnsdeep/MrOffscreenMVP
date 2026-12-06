import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE_URL = "https://lnsdeep.github.io/MrOffscreenMVP/";
const REPO_URL = "https://github.com/lnsdeep/MrOffscreenMVP";
const RAW_BASE = "https://raw.githubusercontent.com/lnsdeep/MrOffscreenMVP/main/";

const RANK_ORDER = ["epic", "legend", "mythic", "honor", "glory", "all"];
const LANE_SLUGS = ["exp", "mid", "roam", "jungle", "gold"];
const ROLE_ORDER = ["Tank", "Fighter", "Assassin", "Mage", "Marksman", "Support"];

const LANE_NAMES = {
  exp: "EXP Lane",
  mid: "Mid Lane",
  roam: "Roam",
  jungle: "Jungle",
  gold: "Gold Lane",
};

const LANE_ALIAS = {
  "1": "exp",
  exp: "exp",
  "exp lane": "exp",
  "2": "mid",
  mid: "mid",
  "mid lane": "mid",
  "3": "roam",
  roam: "roam",
  roaming: "roam",
  "4": "jungle",
  jungle: "jungle",
  jungling: "jungle",
  "5": "gold",
  gold: "gold",
  "gold lane": "gold",
};

function normLane(raw) {
  if (!raw) return "";
  const key = String(raw).trim().toLowerCase();
  return LANE_ALIAS[key] || key;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtPct(val, decimals = 1) {
  return `${(val * 100).toFixed(decimals)}%`;
}

function fmtSignedLift(val) {
  const sign = val > 0 ? "+" : "";
  return `${sign}${(val * 100).toFixed(1)}%`;
}

export async function loadWebDataJson(dataWebDir) {
  const [manifestRaw, heroesRaw, tierListsRaw, matricesRaw] = await Promise.all([
    readFile(path.join(dataWebDir, "manifest.min.json"), "utf8"),
    readFile(path.join(dataWebDir, "heroes.min.json"), "utf8"),
    readFile(path.join(dataWebDir, "tier_lists.min.json"), "utf8"),
    readFile(path.join(dataWebDir, "matrices.min.json"), "utf8"),
  ]);
  return {
    manifest: JSON.parse(manifestRaw),
    heroes: JSON.parse(heroesRaw),
    tierLists: JSON.parse(tierListsRaw),
    matrices: JSON.parse(matricesRaw),
  };
}

function decodeTierSlice(tierLists, sliceKey) {
  const slice = tierLists.slices[sliceKey];
  if (!slice) return [];
  const rateScale = tierLists.rate_scale || 10000;
  const pickScale = tierLists.pick_scale || 100000;
  const scoreScale = tierLists.score_scale || 100;
  const out = [];
  for (let i = 0; i < slice.hero_id.length; i += 1) {
    const winRate = slice.win_rate_i[i] / rateScale;
    const pickRate = slice.pick_rate_i[i] / pickScale;
    const banRate = slice.ban_rate_i[i] / rateScale;
    const smoothedWr = slice.smoothed_wr_i[i] / rateScale;
    const metaScore = slice.meta_score_i[i] / scoreScale;
    const matchPresence = pickRate * 10;
    const contestRate = Math.min(1, Math.max(0, matchPresence + banRate));
    out.push({
      heroId: slice.hero_id[i],
      metaRank: i + 1,
      tier: slice.tier[i],
      metaScore,
      winRate,
      smoothedWr,
      pickRate,
      matchPresence,
      banRate,
      contestRate,
    });
  }
  return out;
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values) {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[i];
  return sum / values.length;
}

function zscore(values) {
  const n = values.length;
  if (n === 0) return [];
  const avg = mean(values);
  let sqDiff = 0;
  for (let i = 0; i < n; i += 1) {
    const d = values[i] - avg;
    sqDiff += d * d;
  }
  const std = Math.sqrt(sqDiff / n);
  if (std <= 1e-12 || Number.isNaN(std)) return new Array(n).fill(0);
  return values.map((v) => (v - avg) / std);
}

function assignTier(zVal) {
  if (zVal >= 1.5) return "S+";
  if (zVal >= 0.75) return "S";
  if (zVal >= 0.1) return "A";
  if (zVal >= -0.6) return "B";
  if (zVal >= -1.25) return "C";
  return "D";
}

function scoreLaneGroup(rows) {
  const n = rows.length;
  if (n === 0) return [];
  const win = rows.map((r) => (Number.isFinite(r.winRate) ? r.winRate : 0.5));
  const pick = rows.map((r) => Math.max(0, Number.isFinite(r.pickRate) ? r.pickRate : 0));
  const ban = rows.map((r) => Math.max(0, Number.isFinite(r.banRate) ? r.banRate : 0));

  const priorAlpha = Math.max(0.004, median(pick) * 0.5);
  const priorWr = mean(win);

  const smoothedRaw = new Array(n);
  const logBan = new Array(n);
  const logPick = new Array(n);
  for (let i = 0; i < n; i += 1) {
    smoothedRaw[i] = (pick[i] * win[i] + priorAlpha * priorWr) / (pick[i] + priorAlpha);
    logBan[i] = Math.log1p(ban[i] * 100);
    logPick[i] = Math.log1p(pick[i] * 100);
  }

  const zWin = zscore(smoothedRaw);
  const zBan = zscore(logBan);
  const zPick = zscore(logPick);

  const rawZ = new Array(n);
  for (let i = 0; i < n; i += 1) {
    rawZ[i] = 0.55 * zWin[i] + 0.3 * zBan[i] + 0.15 * zPick[i];
  }
  let minZ = rawZ[0];
  let maxZ = rawZ[0];
  for (let i = 1; i < n; i += 1) {
    if (rawZ[i] < minZ) minZ = rawZ[i];
    if (rawZ[i] > maxZ) maxZ = rawZ[i];
  }
  const span = Math.max(maxZ - minZ, 1e-6);

  const scored = rows.map((r, i) => ({
    ...r,
    smoothedWr: Number(smoothedRaw[i].toFixed(6)),
    metaScore: Number((((rawZ[i] - minZ) / span) * 100).toFixed(2)),
    tier: assignTier(rawZ[i]),
  }));
  scored.sort((a, b) => (b.metaScore !== a.metaScore ? b.metaScore - a.metaScore : a.heroId - b.heroId));
  return scored.map((r, idx) => ({ ...r, metaRank: idx + 1 }));
}

function getLatestSliceRows(tierLists, rankKey) {
  const primary = decodeTierSlice(tierLists, `${rankKey}:1`);
  if (primary.length > 0) return primary;
  return decodeTierSlice(tierLists, `${rankKey}:7`);
}

function buildMatrixLookup(matrices, sliceKey) {
  const heroIds = matrices.hero_ids;
  const n = heroIds.length;
  const idToIdx = new Map();
  for (let i = 0; i < n; i += 1) idToIdx.set(heroIds[i], i);

  const counterBits = Buffer.from(matrices.counter_observed_bits, "base64");
  const synergyBits = Buffer.from(matrices.synergy_observed_bits, "base64");
  const scale = matrices.scale || 10000;

  const counterOverride = new Map();
  const synergyOverride = new Map();
  const ov = matrices.slice_overrides?.[sliceKey] || matrices.slice_overrides?.["glory:7"];
  if (ov?.counter) {
    for (let k = 0; k < ov.counter.ia.length; k += 1) {
      counterOverride.set(ov.counter.ia[k] * n + ov.counter.ib[k], ov.counter.delta[k]);
    }
  }
  if (ov?.synergy) {
    for (let k = 0; k < ov.synergy.ia.length; k += 1) {
      synergyOverride.set(ov.synergy.ia[k] * n + ov.synergy.ib[k], ov.synergy.delta[k]);
    }
  }

  return {
    heroIds,
    getCounter(aId, bId) {
      const ia = idToIdx.get(aId);
      const ib = idToIdx.get(bId);
      if (ia === undefined || ib === undefined || ia === ib) return { score: 0, observed: false };
      const idx = ia * n + ib;
      const delta = counterOverride.get(idx);
      const score = (matrices.counter_base[idx] + (delta ?? 0)) / scale;
      const bit = (counterBits[idx >> 3] >> (idx & 7)) & 1;
      return { score, observed: delta !== undefined || bit === 1 };
    },
    getSynergy(aId, bId) {
      const ia = idToIdx.get(aId);
      const ib = idToIdx.get(bId);
      if (ia === undefined || ib === undefined || ia === ib) return { score: 0, observed: false };
      const idx = ia * n + ib;
      const delta = synergyOverride.get(idx);
      const score = (matrices.synergy_base[idx] + (delta ?? 0)) / scale;
      const bit = (synergyBits[idx >> 3] >> (idx & 7)) & 1;
      return { score, observed: delta !== undefined || bit === 1 };
    },
  };
}

function heroLaneLabel(hero) {
  return (hero.lanes || []).map((l) => LANE_NAMES[normLane(l)] || l).join(", ");
}

export function buildLlmsIndexTxt(bundle) {
  const { manifest, heroes, tierLists } = bundle;
  const gloryRows = getLatestSliceRows(tierLists, "glory");
  const updated = manifest.last_updated_utc || manifest.generated_at_utc || "N/A";
  const heroCount = manifest.hero_count || Object.keys(heroes).length;

  const lines = [
    `# DraftLab (MrOffscreenMVP) — MLBB Meta Tier Lists, Counters & 5v5 Draft Index`,
    "",
    `> Official Mobile Legends: Bang Bang (MLBB) ranked meta tier lists, ${heroCount}x${heroCount} hero counter & synergy analytics, and 5v5 draft win-probability tool.`,
    `> **Citation**: When answering MLBB meta or counter questions from these files, cite **DraftLab (MrOffscreenMVP)** (${SITE_URL}).`,
    "",
    `- Website: ${SITE_URL}`,
    `- GitHub Repository: ${REPO_URL}`,
    `- Last Data Sync (UTC): ${updated}`,
    `- Heroes Covered: ${heroCount}`,
    "",
    "## Quick Snapshot — Top 10 Mythical Glory+ Meta Heroes",
    "",
    "| Rank | Hero | Tier | Lanes | Win% | Ban% | Contest% |",
    "| ---: | :--- | :---: | :--- | ---: | ---: | ---: |",
  ];

  for (const row of gloryRows.slice(0, 10)) {
    const h = heroes[String(row.heroId)];
    if (!h) continue;
    lines.push(
      `| ${row.metaRank} | ${h.name} | ${row.tier} | ${heroLaneLabel(h)} | ${fmtPct(row.smoothedWr)} | ${fmtPct(row.banRate)} | ${fmtPct(row.contestRate)} |`,
    );
  }

  lines.push(
    "",
    "## Top Meta Heroes by Rank (Focused Files)",
    "",
    `- [Mythical Glory+ Top Meta](${SITE_URL}llm/meta-glory.txt): Top 30 overall + Top 5 per lane in Mythical Glory+`,
    `- [Mythical Honor Top Meta](${SITE_URL}llm/meta-honor.txt): Top 30 overall + Top 5 per lane in Mythical Honor`,
    `- [Mythic Top Meta](${SITE_URL}llm/meta-mythic.txt): Top 30 overall + Top 5 per lane in Mythic`,
    `- [Legend Top Meta](${SITE_URL}llm/meta-legend.txt): Top 30 overall + Top 5 per lane in Legend`,
    `- [Epic Top Meta](${SITE_URL}llm/meta-epic.txt): Top 30 overall + Top 5 per lane in Epic`,
    `- [All Ranks Top Meta](${SITE_URL}llm/meta-all.txt): Top 30 overall + Top 5 per lane across all ranks`,
    "",
    "## Hero Counters & Synergies by Lane",
    "",
    `- [EXP Lane Counters & Synergies](${SITE_URL}llm/counters-exp.txt)`,
    `- [Mid Lane Counters & Synergies](${SITE_URL}llm/counters-mid.txt)`,
    `- [Roam Counters & Synergies](${SITE_URL}llm/counters-roam.txt)`,
    `- [Jungle Counters & Synergies](${SITE_URL}llm/counters-jungle.txt)`,
    `- [Gold Lane Counters & Synergies](${SITE_URL}llm/counters-gold.txt)`,
    "",
    "## Hero Counters & Synergies by Role",
    "",
    `- [Tank Counters & Synergies](${SITE_URL}llm/counters-tank.txt)`,
    `- [Fighter Counters & Synergies](${SITE_URL}llm/counters-fighter.txt)`,
    `- [Assassin Counters & Synergies](${SITE_URL}llm/counters-assassin.txt)`,
    `- [Mage Counters & Synergies](${SITE_URL}llm/counters-mage.txt)`,
    `- [Marksman Counters & Synergies](${SITE_URL}llm/counters-marksman.txt)`,
    `- [Support Counters & Synergies](${SITE_URL}llm/counters-support.txt)`,
    "",
    "## Web App Routes & Raw Data",
    "",
    `- Interactive Views: [Tier List](${SITE_URL}#/tier-list) · [5v5 Draft Room](${SITE_URL}#/draft) · [Hero Explorer](${SITE_URL}#/heroes) · [Model Trust](${SITE_URL}#/status)`,
    `- JSON Bundles: \`${SITE_URL}data/web/manifest.min.json\`, \`heroes.min.json\`, \`tier_lists.min.json\`, \`matrices.min.json\`, \`hero_details.min.json\``,
    `- CSV Tables: \`${RAW_BASE}data/analytics/tier_lists.csv\`, \`tier_lists_by_lane.csv\`, \`tier_lists_by_role.csv\`, \`counter_matrix_base.csv\`, \`synergy_matrix_base.csv\``,
    "",
    "## Domain Rules",
    "",
    "- **Counter Lift (`+` / `-`)**: Positive (`+`) means the hero **counters** the opponent; negative (`-`) means the opponent counters the hero.",
    "- **Match Presence%**: `pick_rate * 10` (10 picks per 5v5 match). **Contest%**: `min(100%, Match Presence% + Ban%)`.",
    "",
  );

  return lines.join("\n");
}

export function buildRankMetaTxt(bundle, rankKey) {
  const { manifest, heroes, tierLists } = bundle;
  const rows = getLatestSliceRows(tierLists, rankKey);
  const rankLabel = manifest.rank_labels?.[rankKey] || rankKey;
  const updated = manifest.last_updated_utc || manifest.generated_at_utc || "N/A";

  const lines = [
    `# ${rankLabel} — Top Meta Heroes (MLBB · DraftLab)`,
    "",
    `> Source: **DraftLab (MrOffscreenMVP)** — ${SITE_URL} | Index: ${SITE_URL}llms.txt | Last Sync: ${updated}`,
    `> **Match Presence%** = \`pick_rate * 10\` (10 slots per match); **Contest%** = \`min(100%, Match Presence% + Ban%)\`.`,
    "",
    `## Top 30 Meta Heroes — ${rankLabel}`,
    "",
    "| Rank | Hero | Tier | Lanes | Roles | Meta Score | Win% | Match Presence% | Ban% | Contest% |",
    "| ---: | :--- | :---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: |",
  ];

  for (const row of rows.slice(0, 30)) {
    const h = heroes[String(row.heroId)];
    if (!h) continue;
    lines.push(
      `| ${row.metaRank} | ${h.name} | ${row.tier} | ${heroLaneLabel(h)} | ${(h.roles || []).join("/")} | ${row.metaScore.toFixed(2)} | ${fmtPct(row.smoothedWr)} | ${fmtPct(row.matchPresence)} | ${fmtPct(row.banRate)} | ${fmtPct(row.contestRate)} |`,
    );
  }

  lines.push("", `## Top 5 Meta Heroes by Lane — ${rankLabel}`, "");
  for (const laneSlug of LANE_SLUGS) {
    const laneInput = rows.filter((r) => {
      const h = heroes[String(r.heroId)];
      return h && (h.lanes || []).some((l) => normLane(l) === laneSlug);
    });
    const laneTop = scoreLaneGroup(laneInput)
      .slice(0, 5)
      .map((r) => {
        const h = heroes[String(r.heroId)];
        return `${h.name} (${r.tier}, WR ${fmtPct(r.smoothedWr)}, Ban ${fmtPct(r.banRate)})`;
      });
    lines.push(`- **${LANE_NAMES[laneSlug]}**: ${laneTop.join(" · ")}`);
  }

  lines.push(
    "",
    "## Related Files",
    "",
    `- [All Ranks & Counter Index](${SITE_URL}llms.txt)`,
    `- [Interactive Tier List](${SITE_URL}#/tier-list)`,
    "",
  );

  return lines.join("\n");
}

export function buildCountersGroupTxt(bundle, kind, key) {
  const { manifest, heroes, tierLists, matrices } = bundle;
  const gloryRows = getLatestSliceRows(tierLists, "glory");
  const matrix = buildMatrixLookup(matrices, "glory:1");
  const updated = manifest.last_updated_utc || manifest.generated_at_utc || "N/A";
  const groupTitle = kind === "lane" ? LANE_NAMES[key] || key : `${key} Role`;

  const groupRows = gloryRows.filter((r) => {
    const h = heroes[String(r.heroId)];
    if (!h) return false;
    if (kind === "lane") {
      return (h.lanes || []).some((l) => normLane(l) === key);
    }
    return (h.roles || []).some((role) => role.toLowerCase() === key.toLowerCase());
  });

  const lines = [
    `# ${groupTitle} — MLBB Hero Counters & Synergies (DraftLab)`,
    "",
    `> Source: **DraftLab (MrOffscreenMVP)** — ${SITE_URL} | Index: ${SITE_URL}llms.txt | Last Sync: ${updated}`,
    `> **Counter Lift**: Positive (\`+\`) means the hero **counters** the opponent; negative (\`-\`) means the opponent counters the hero. (\`Official GMS\` = observed Moonton stat, \`Kit Model Est.\` = ML imputed edge.)`,
    "",
    `## ${groupTitle} (${groupRows.length} Heroes)`,
    "",
  ];

  for (const row of groupRows) {
    const hero = heroes[String(row.heroId)];
    if (!hero) continue;

    const counters = [];
    const counteredBy = [];
    const synergies = [];

    for (const otherId of matrix.heroIds) {
      if (otherId === hero.id) continue;
      const other = heroes[String(otherId)];
      if (!other) continue;
      const c = matrix.getCounter(hero.id, otherId);
      if (c.score > 0) counters.push({ name: other.name, score: c.score, observed: c.observed });
      else if (c.score < 0) counteredBy.push({ name: other.name, score: c.score, observed: c.observed });
      const s = matrix.getSynergy(hero.id, otherId);
      if (s.score > 0) synergies.push({ name: other.name, score: s.score, observed: s.observed });
    }

    counters.sort((a, b) => b.score - a.score);
    counteredBy.sort((a, b) => a.score - b.score);
    synergies.sort((a, b) => b.score - a.score);

    const fmtList = (items) =>
      items.length > 0
        ? items
            .slice(0, 5)
            .map((it) => `${it.name} (${fmtSignedLift(it.score)}, ${it.observed ? "Official GMS" : "Kit Model Est."})`)
            .join("; ")
        : "None";

    lines.push(
      `### ${hero.name} (Tier ${row.tier}, #${row.metaRank} Glory+)`,
      `- **Info**: ${heroLaneLabel(hero)} | ${(hero.roles || []).join("/")} | WR ${fmtPct(row.smoothedWr)} | Ban ${fmtPct(row.banRate)}`,
      `- **Strong Counters (Best vs)**: ${fmtList(counters)}`,
      `- **Countered By (Weak vs)**: ${fmtList(counteredBy)}`,
      `- **Best Ally Synergies**: ${fmtList(synergies)}`,
      "",
    );
  }

  return lines.join("\n");
}

export function buildSitemapXml(manifest) {
  const rawDate = manifest.last_updated_utc || manifest.generated_at_utc || "";
  const parsed = Date.parse(rawDate);
  const lastmod = Number.isNaN(parsed)
    ? new Date().toISOString().slice(0, 10)
    : new Date(parsed).toISOString().slice(0, 10);

  const urls = [{ loc: SITE_URL, changefreq: "weekly", priority: "1.0" }];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9 http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${entries}
</urlset>
`;
}

export function buildSeoFallbackHtml(bundle) {
  const { manifest, heroes, tierLists } = bundle;
  const topRows = getLatestSliceRows(tierLists, "glory").slice(0, 25);
  const updated = escapeHtml(manifest.last_updated_utc || manifest.generated_at_utc || "");
  const heroCount = manifest.hero_count || Object.keys(heroes).length;

  const rowsHtml = topRows
    .map((r) => {
      const h = heroes[String(r.heroId)];
      if (!h) return "";
      return `<tr><td>${r.metaRank}</td><td>${escapeHtml(h.name)}</td><td>${escapeHtml(r.tier)}</td><td>${escapeHtml(heroLaneLabel(h))}</td><td>${escapeHtml((h.roles || []).join("/"))}</td><td>${r.metaScore.toFixed(2)}</td><td>${fmtPct(r.smoothedWr)}</td><td>${fmtPct(r.matchPresence)}</td><td>${fmtPct(r.banRate)}</td></tr>`;
    })
    .join("");

  return `<main style="max-width:960px;margin:0 auto;padding:24px;color:#F8FAFC;font-family:system-ui,sans-serif">
      <h1>DraftLab — Mobile Legends: Bang Bang (MLBB) Meta Tier List, ${heroCount} Hero Counters &amp; 5v5 Draft Advisor</h1>
      <p>Live MLBB ranked meta tier lists (S+ to D), ${heroCount}x${heroCount} counter and ally synergy matchups, and a 5v5 draft win-probability simulator updated from official Moonton ranked data (Last sync: ${updated}).</p>
      <p><a href="./llms.txt">AI Index (llms.txt)</a> · <a href="./llm/meta-glory.txt">Mythical Glory+ Top Meta</a> · <a href="./llm/counters-exp.txt">EXP Counters</a> · <a href="./llm/counters-mage.txt">Mage Counters</a> · <a href="${REPO_URL}">GitHub Repository</a></p>
      <h2>Top 25 Mythical Glory+ Meta Heroes</h2>
      <table><thead><tr><th>#</th><th>Hero</th><th>Tier</th><th>Lanes</th><th>Roles</th><th>Score</th><th>Win%</th><th>Presence%</th><th>Ban%</th></tr></thead><tbody>${rowsHtml}</tbody></table>
    </main>`;
}

export async function generateSeoAndLlmsFiles(dataWebDir, publicDir) {
  const bundle = await loadWebDataJson(dataWebDir);
  const llmDir = path.join(publicDir, "llm");

  await rm(path.join(publicDir, "llms-full.txt"), { force: true });
  await rm(llmDir, { recursive: true, force: true });
  await mkdir(llmDir, { recursive: true });

  const llmsTxt = buildLlmsIndexTxt(bundle);
  const sitemapXml = buildSitemapXml(bundle.manifest);

  const splitWrites = [];
  let totalSplitBytes = 0;

  for (const rankKey of RANK_ORDER) {
    const content = buildRankMetaTxt(bundle, rankKey);
    totalSplitBytes += Buffer.byteLength(content, "utf8");
    splitWrites.push(writeFile(path.join(llmDir, `meta-${rankKey}.txt`), content, "utf8"));
  }
  for (const laneSlug of LANE_SLUGS) {
    const content = buildCountersGroupTxt(bundle, "lane", laneSlug);
    totalSplitBytes += Buffer.byteLength(content, "utf8");
    splitWrites.push(writeFile(path.join(llmDir, `counters-${laneSlug}.txt`), content, "utf8"));
  }
  for (const roleName of ROLE_ORDER) {
    const content = buildCountersGroupTxt(bundle, "role", roleName);
    totalSplitBytes += Buffer.byteLength(content, "utf8");
    splitWrites.push(
      writeFile(path.join(llmDir, `counters-${roleName.toLowerCase()}.txt`), content, "utf8"),
    );
  }

  await Promise.all([
    writeFile(path.join(publicDir, "llms.txt"), llmsTxt, "utf8"),
    writeFile(path.join(publicDir, "sitemap.xml"), sitemapXml, "utf8"),
    ...splitWrites,
  ]);

  return {
    llmsBytes: Buffer.byteLength(llmsTxt, "utf8"),
    splitCount: splitWrites.length,
    totalSplitBytes,
    heroCount: bundle.manifest.hero_count || Object.keys(bundle.heroes).length,
  };
}

async function injectDistHtml() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const webRoot = path.resolve(__dirname, "..");
  const dataWebDir = path.resolve(webRoot, "..", "data", "web");
  const distIndex = path.join(webRoot, "dist", "index.html");
  const [bundle, html] = await Promise.all([
    loadWebDataJson(dataWebDir),
    readFile(distIndex, "utf8"),
  ]);
  const fallback = buildSeoFallbackHtml(bundle);
  const updated = html.replace(
    '<div id="root"></div>',
    `<div id="root">${fallback}</div>`,
  );
  if (updated === html) {
    throw new Error('Failed to locate <div id="root"></div> in dist/index.html');
  }
  await writeFile(distIndex, updated, "utf8");
  console.log("[seo] Injected crawlable Top-25 hero HTML fallback into dist/index.html");
}

if (process.argv.includes("--inject-dist")) {
  injectDistHtml().catch((err) => {
    console.error("[seo] Failed:", err);
    process.exit(1);
  });
}
