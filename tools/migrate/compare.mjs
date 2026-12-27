// Temporary migration tooling. Removed once the result is accepted.
//
//   node tools/migrate/compare.mjs <baseline-dir> <site-dir> [path-filter]
//
// Compares every page of the old site with its rebuilt twin, after canon() has
// applied the allowed differences to the old one. Prints a diff per page that
// differs and exits non-zero when any do.

import fs from "node:fs";
import path from "node:path";
import { createTwoFilesPatch } from "diff";
import { canon } from "./canon.mjs";

const [baseline, site, filter = ""] = process.argv.slice(2);
if (!baseline || !site) {
  console.error("usage: node compare.mjs <baseline-dir> <site-dir> [path-filter]");
  process.exit(2);
}

/** Pages of the old site: every index.html plus 404.html, leaving the archived phoTTo.org site alone. */
export function listPages(dir) {
  return fs
    .readdirSync(dir, { recursive: true })
    .map((name) => name.split(path.sep).join("/"))
    .filter((name) => /(^|\/)index\.html$/.test(name) || name === "404.html")
    .filter((name) => !name.startsWith("archive/") && !name.startsWith("node_modules/") && !name.startsWith("_site/"))
    .sort();
}

const pages = listPages(baseline).filter((name) => name.includes(filter));
const failed = [];
const missing = [];
const context = { weblogHtml: fs.readFileSync(path.join(baseline, "weblog/index.html"), "utf8") };

for (const name of pages) {
  const pageUrl = `https://tothtamas.tt/${name.replace(/index\.html$/, "")}`;
  const newPath = path.join(site, name);
  if (!fs.existsSync(newPath)) {
    missing.push(name);
    continue;
  }
  const oldLines = canon(fs.readFileSync(path.join(baseline, name), "utf8"), { pageUrl, side: "old", ...context });
  const newLines = canon(fs.readFileSync(newPath, "utf8"), { pageUrl, side: "new", ...context });
  if (oldLines.join("\n") !== newLines.join("\n")) {
    failed.push(name);
    const patch = createTwoFilesPatch(`old/${name}`, `new/${name}`, oldLines.join("\n") + "\n", newLines.join("\n") + "\n", "", "", { context: 2 });
    console.log(patch.length > 6000 && !filter ? patch.slice(0, 6000) + "\n… (cut; pass a path filter to see all)\n" : patch);
  }
}

const clean = pages.length - failed.length - missing.length;
if (missing.length) console.log(`Not built yet (${missing.length}):\n  ${missing.join("\n  ")}`);
console.log(`\n${clean} of ${pages.length} pages clean, ${failed.length} differ, ${missing.length} not built.`);
if (failed.length) console.log(`Differ:\n  ${failed.join("\n  ")}`);
process.exit(failed.length || missing.length ? 1 : 0);
