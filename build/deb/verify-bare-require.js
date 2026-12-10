#!/usr/bin/env node
/**
 * Copyright (c) OpenLens Maintainers. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 *
 * Verifies that every bare require("X") emitted by the app's own webpack
 * bundles resolves to a package actually present in the asar.
 *
 * The core library output is built with webpack nodeExternals, so third-party
 * packages stay as plain requires: an over-eager "files" exclusion in
 * open-lens/package.json would otherwise crash the packaged app at startup
 * with MODULE_NOT_FOUND (this actually happened with @sentry in 7.0.0-beta.2).
 *
 * Only the app-owned bundles are scanned (open-lens static/build and the
 * @openlens package outputs); files under third-party node_modules are
 * compiled artifacts of packages electron-builder collects via the
 * production dependency tree and are not evaluated from the asar.
 *
 * Usage: node verify-bare-require.js <asar-path> [asar-module-dir]
 */
const fs = require("fs");
const path = require("path");
const { builtinModules } = require("module");

const asarPath = process.argv[2];

if (!asarPath) {
  console.error("usage: node verify-bare-require.js <asar-path> [asar-module-dir]");
  process.exit(1);
}

const asarModuleDir = process.argv[3] ?? "/repo/node_modules";
const { listPackage, extractAll } = require(path.join(asarModuleDir, "asar"));

const staged = "/tmp/asar-verify";
fs.rmSync(staged, { recursive: true, force: true });
extractAll(asarPath, staged);

// asar paths are absolute ("/node_modules/foo/..."), so take the segment
// right after "node_modules"
const bundled = new Set(
  listPackage(asarPath)
    .map((entry) => entry.replace(/^\//, ""))
    .filter((entry) => entry.startsWith("node_modules/"))
    .map((entry) => {
      const segments = entry.split("/");

      // scoped package names are two segments ("node_modules/@scope/name")
      return segments[1].startsWith("@")
        ? `${segments[1]}/${segments[2]}`
        : segments[1];
    })
    .filter(Boolean),
);

const nodeBuiltins = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => name.replace(/^node:/, "")),
  ...builtinModules.map((name) => `node:${name.replace(/^node:/, "")}`),
]);

/**
 * - monaco-editor: has no CJS main at all, so `require("monaco-editor")`
 *   would throw even if the package were included; the editor is bundled
 *   into static/build by MonacoWebpackPlugin and the bare external require
 *   is never evaluated (verified: bundled builds with the package present).
 * - node:sqlite: a Node builtin of the *runtime* (Electron 45 embeds Node
 *   24, which has it). This build container runs Node 20, whose
 *   module.builtinModules list predates sqlite, so it must be whitelisted
 *   explicitly.
 */
const whitelist = new Set(["monaco-editor", "node:sqlite"]);

const jsFiles = [];

const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (entry.name === "app.asar.unpacked") continue;
      walk(full);
    } else if (/\.(js|mjs|cjs)$/.test(entry.name)) {
      jsFiles.push(full);
    }
  }
};

// app-owned bundles only: the open-lens app build and the runtime outputs of
// the @openlens packages (dist + core library). Build-time scripts
// (webpack/jest configs) are skipped: they are never evaluated at runtime.
walk(path.join(staged, "static", "build"));
const openlensDir = path.join(staged, "node_modules", "@openlens");

if (fs.existsSync(openlensDir)) {
  for (const entry of fs.readdirSync(openlensDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;

    for (const out of ["dist", "static/build/library"]) {
      const outDir = path.join(openlensDir, entry.name, out);

      if (fs.existsSync(outDir)) {
        walk(outDir);
      }
    }
  }
}

/**
 * Matches only double-quoted requires: webpack emits externals exactly in
 * this shape (`require("pkg")`), while single-quoted occurrences in bundled
 * third-party code are comments/documentation and must not be reported.
 */
const requirePattern = /(?:^|[^.\w"'])require\(\s*"([^"]+)"\s*\)/g;
const missing = new Map();

for (const file of jsFiles) {
  const text = fs.readFileSync(file, "utf8");
  let match;

  while ((match = requirePattern.exec(text))) {
    const spec = match[1];

    if (spec.startsWith(".") || spec.startsWith("/")) continue;

    const name = spec.startsWith("@")
      ? spec.split("/").slice(0, 2).join("/")
      : spec.split("/")[0];

    if (nodeBuiltins.has(name) || name === "electron" || bundled.has(name) || whitelist.has(name)) {
      continue;
    }

    if (!missing.has(name)) {
      missing.set(name, path.relative(staged, file));
    }
  }
}

if (missing.size) {
  console.error("packaged code requires packages missing from the asar:");

  for (const [name, file] of [...missing.entries()].sort()) {
    console.error(`  ${name}  (first reference: ${file})`);
  }

  process.exit(1);
}

console.log("bare-require check passed");
