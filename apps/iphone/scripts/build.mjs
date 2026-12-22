#!/usr/bin/env node
/**
 * Builds both iPhone packages from ONE shared page script:
 *  1. dist/orion-extension/ + dist/saydone-orion-extension.zip + dist/saydone-orion-extension.xpi
 *  2. dist/saydone.user.js
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "src");
const distDir = path.join(rootDir, "dist");
const extDir = path.join(distDir, "orion-extension");

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
const VERSION = pkg.version || "0.1.0-test.1";
const MANIFEST_VERSION = "0.1.0";

const MODULE_ORDER = [
  "safety.js",
  "parser.js",
  "dom.js",
  "orbit.js",
  "ui.js",
  "main.js",
];

function stripModuleSyntax(code) {
  return code
    // Remove multi-line or single-line import statements
    .replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
    // Remove export keywords on declarations
    .replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, "");
}

function buildSharedBundle() {
  const parts = MODULE_ORDER.map((file) => {
    const raw = fs.readFileSync(path.join(srcDir, file), "utf8");
    return `// --- ${file} ---\n${stripModuleSyntax(raw).trim()}\n`;
  });

  return [
    `/* SayDone iPhone Test v${VERSION} — MIT License — Viacheslav */`,
    "(function () {",
    '  "use strict";',
    parts.join("\n"),
    "})();",
    "",
  ].join("\n");
}

// Pure-Node PNG generator for monochrome Orbit Core icon (no external deps)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateOrbitIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.44;

  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 4 + 1);
    raw[rowOff] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      const off = rowOff + 1 + x * 4;
      if (dist > r) {
        raw[off] = 0;
        raw[off + 1] = 0;
        raw[off + 2] = 0;
        raw[off + 3] = 0;
        continue;
      }
      const nx = dx / r;
      const ny = dy / r;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      // Obsidian base + metallic bloom + micro-dot grid
      const wave = 0.5 + 0.5 * Math.sin((nx * 3.8 + ny * 3.2) * 1.45 + Math.sin(ny * 3) * 1.1);
      const grid = (Math.abs(Math.sin(nx * 22)) > 0.78 && Math.abs(Math.sin(ny * 22)) > 0.78) ? 1 : 0;
      const bloom = Math.max(0, 1 - Math.hypot(nx + 0.25, ny + 0.25) * 0.95);
      let cr = 14 + bloom * 56 + grid * wave * nz * 190;
      let cg = 15 + bloom * 48 + grid * wave * nz * 182;
      let cb = 20 + bloom * 68 + grid * wave * nz * 204;
      const edgeAlpha = dist > r - 1.2 ? Math.max(0, (r - dist) / 1.2) : 1;
      raw[off] = Math.min(255, cr | 0);
      raw[off + 1] = Math.min(255, cg | 0);
      raw[off + 2] = Math.min(255, cb | 0);
      raw[off + 3] = Math.round(edgeAlpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(extDir, { recursive: true });

const sharedBundle = buildSharedBundle();

// 1. Userscript for Safari Userscripts app
const userscriptHeader = [
  "// ==UserScript==",
  "// @name         SayDone (iPhone Test)",
  "// @namespace    https://github.com/SayDone-run/saydone",
  `// @version      ${VERSION}`,
  "// @description  Local Russian & English page control for iPhone browsers (test version, zero network)",
  "// @author       Viacheslav",
  "// @match        https://*/*",
  "// @match        http://*/*",
  "// @grant        none",
  "// @run-at       document-idle",
  "// ==/UserScript==",
  "",
].join("\n");

fs.writeFileSync(path.join(distDir, "saydone.user.js"), userscriptHeader + sharedBundle, "utf8");

// 2. WebExtension for Orion iOS (and desktop Chromium/Firefox)
fs.writeFileSync(path.join(extDir, "content.js"), sharedBundle, "utf8");
fs.writeFileSync(path.join(extDir, "icon-48.png"), generateOrbitIconPng(48));
fs.writeFileSync(path.join(extDir, "icon-128.png"), generateOrbitIconPng(128));

const manifest = {
  manifest_version: 3,
  name: "SayDone (iPhone Test)",
  version: MANIFEST_VERSION,
  description: "Local Russian & English page control for iPhone browsers (test version, no network or telemetry).",
  icons: {
    "48": "icon-48.png",
    "128": "icon-128.png",
  },
  content_scripts: [
    {
      matches: ["http://*/*", "https://*/*"],
      js: ["content.js"],
      run_at: "document_idle",
    },
  ],
  browser_specific_settings: {
    gecko: {
      id: "saydone-iphone-test@saydone.run",
      strict_min_version: "109.0",
    },
  },
};

fs.writeFileSync(path.join(extDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

// 3. Zip archives (.zip and .xpi with manifest.json at archive root)
const zipPath = path.join(distDir, "saydone-orion-extension.zip");
const xpiPath = path.join(distDir, "saydone-orion-extension.xpi");

execFileSync(
  "python3",
  [
    "-c",
    `
import os, sys, zipfile
src_dir, zip_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
    for fname in sorted(os.listdir(src_dir)):
        full = os.path.join(src_dir, fname)
        if os.path.isfile(full):
            zf.write(full, arcname=fname)
`,
    extDir,
    zipPath,
  ],
  { stdio: "inherit" },
);

fs.copyFileSync(zipPath, xpiPath);

console.log(`Built SayDone iPhone v${VERSION}:`);
console.log("  -", path.relative(rootDir, path.join(distDir, "saydone.user.js")));
console.log("  -", path.relative(rootDir, extDir) + "/");
console.log("  -", path.relative(rootDir, zipPath));
console.log("  -", path.relative(rootDir, xpiPath));
