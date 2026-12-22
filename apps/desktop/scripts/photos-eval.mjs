#!/usr/bin/env node
/**
 * Measures local photo search on a labelled folder, in English and Russian.
 *
 * Usage: node scripts/photos-eval.mjs <photos-folder> <labels.json> [model-cache-folder]
 *
 * labels.json: { "queries": [{ "group": "solar", "en": "...", "ru": "...", "expect": ["file.jpg"] }] }
 * An empty "expect" checks that nothing is returned. Photos are copied to neutral names first,
 * so file names cannot help the search.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalPhotoModels, PhotoEngine } from "../dist/main/photos/index.js";

const [photosDir, labelsPath, cacheDir] = process.argv.slice(2);
if (!photosDir || !labelsPath) {
  console.error("Usage: node scripts/photos-eval.mjs <photos-folder> <labels.json> [model-cache-folder]");
  process.exit(2);
}

const { queries } = JSON.parse(fs.readFileSync(labelsPath, "utf8"));
const work = fs.mkdtempSync(path.join(os.tmpdir(), "saydone-photos-eval-"));
const neutral = path.join(work, "photos");
fs.mkdirSync(neutral);

const original = new Map();
fs.readdirSync(photosDir)
  .filter((f) => /\.(?:jpe?g|png|webp|heic)$/i.test(f))
  .sort()
  .forEach((f, i) => {
    const name = `p${String(i + 1).padStart(4, "0")}${path.extname(f)}`;
    fs.copyFileSync(path.join(photosDir, f), path.join(neutral, name));
    fs.utimesSync(path.join(neutral, name), new Date(), fs.statSync(path.join(photosDir, f)).mtime);
    original.set(name, f);
  });
const known = new Set(original.values());
for (const q of queries) {
  for (const f of q.expect) if (!known.has(f)) throw new Error(`Label names a missing photo: ${f}`);
}

const models = new LocalPhotoModels(cacheDir);
const engine = new PhotoEngine({ dataDir: path.join(work, "data"), models });
try {
  const progress = await engine.indexFolders(neutral);
  console.log(`Photos: ${original.size}, failed: ${progress.failed}, ${progress.avgMsPerPhoto} ms per photo`);
  if (process.env.SHOW_TEXT) {
    for (const r of engine.getRecords()) {
      console.log(`  ${original.get(r.fileName)} [${r.tags[0]}] ${JSON.stringify(r.visibleText.slice(0, 160))}`);
    }
  }
  const totals = new Map();
  for (const lang of ["en", "ru"]) {
    for (const q of queries) {
      const res = await engine.search({ query: q[lang], limit: 100 });
      const found = res.hits.map((h) => original.get(h.fileName));
      const missed = q.expect.filter((f) => !found.includes(f));
      const extra = found.filter((f) => !q.expect.includes(f));
      const key = `${q.group} ${lang}`;
      const t = totals.get(key) ?? { queries: 0, expected: 0, hit: 0, missed: 0, extra: 0 };
      t.queries++;
      t.expected += q.expect.length;
      t.hit += q.expect.length - missed.length;
      t.missed += missed.length;
      t.extra += extra.length;
      totals.set(key, t);
      if (missed.length + extra.length > 0) {
        console.log(`  [${lang}] "${q[lang]}" missed: ${missed.join(", ") || "-"} | extra: ${extra.map((f) => `${f} (${res.hits[found.indexOf(f)].score})`).join(", ") || "-"}`);
      }
    }
  }
  console.table(Object.fromEntries(totals));
} finally {
  await engine.dispose();
  fs.rmSync(work, { recursive: true, force: true });
}
process.exit(0);
