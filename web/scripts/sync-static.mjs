import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateSeoAndLlmsFiles } from "./generate-seo-llms.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(webRoot, "..");

const dataWebSrc = path.join(repoRoot, "data", "web");
const publicDir = path.join(webRoot, "public");
const dataWebDest = path.join(publicDir, "data", "web");
const assetsSrc = path.join(repoRoot, "assets", "heroes");
const assetsDest = path.join(publicDir, "assets", "heroes");

async function assertDir(dirPath, label) {
  try {
    const info = await stat(dirPath);
    if (!info.isDirectory()) {
      throw new Error(`${label} is not a directory: ${dirPath}`);
    }
  } catch (err) {
    throw new Error(`Missing required ${label} directory (${dirPath}): ${err.message}`);
  }
}

async function countFiles(dirPath) {
  let count = 0;
  const entries = await readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      count += await countFiles(full);
    } else if (entry.isFile()) {
      count += 1;
    }
  }
  return count;
}

async function syncStatic() {
  await assertDir(dataWebSrc, "data/web");
  await assertDir(assetsSrc, "assets/heroes");

  await rm(dataWebDest, { recursive: true, force: true });
  await mkdir(dataWebDest, { recursive: true });

  const dataEntries = await readdir(dataWebSrc, { withFileTypes: true });
  const jsonFiles = dataEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".min.json"))
    .map((entry) => entry.name);

  for (const filename of jsonFiles) {
    await cp(path.join(dataWebSrc, filename), path.join(dataWebDest, filename), {
      force: true,
    });
  }

  await rm(assetsDest, { recursive: true, force: true });
  await mkdir(assetsDest, { recursive: true });
  await cp(assetsSrc, assetsDest, { recursive: true, force: true });

  const seoStats = await generateSeoAndLlmsFiles(dataWebSrc, publicDir);
  const assetCount = await countFiles(assetsDest);
  console.log(
    `[sync-static] Staged ${jsonFiles.length} *.min.json files -> public/data/web/, ${assetCount} hero assets -> public/assets/heroes/, and generated llms.txt (${(seoStats.llmsBytes / 1024).toFixed(1)} KiB) + ${seoStats.splitCount} split llm/*.txt files (${(seoStats.totalSplitBytes / 1024).toFixed(1)} KiB total) + sitemap.xml for ${seoStats.heroCount} heroes`,
  );
}

syncStatic().catch((err) => {
  console.error("[sync-static] Failed:", err);
  process.exit(1);
});
