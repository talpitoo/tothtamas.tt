// Temporary migration tool: checks the built site against the old one.
//   node tools/migrate/check-site.mjs <old site folder> <built site folder>
// 1. every page address of the old site still exists;
// 2. every other file is byte for byte the same, apart from the few listed below;
// 3. every internal link, script, stylesheet and image address leads to a file.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";

const HOSTS = new Set(["tothtamas.tt", "www.tothtamas.tt"]);

// Files that are meant to differ from, or be missing in, the new site.
const ALLOWED = new Set([
  "css/minify.css", // dead selectors removed, checked by clean-css.mjs
  "js/jquery-v1.9.1.min.js", // unused, jQuery comes from the CDN
  "images/loading-framed.gif", // unused
  "images/progress.gif", // unused
  "README.md", // not part of the site
]);

function listFiles(dir, prefix = "") {
  const files = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...listFiles(dir, path));
    else files.push(path);
  }
  return files.sort();
}

const isPage = (path) => path.endsWith(".html") && !path.startsWith("archive/");

function isFile(path) {
  return existsSync(path) && statSync(path).isFile();
}

// Addresses a page or stylesheet refers to.
function references(path, text) {
  const cssUrls = (css) => [...css.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/g)].map((match) => match[2]);
  if (path.endsWith(".css")) return cssUrls(text);
  const $ = load(text);
  const found = [];
  $("[href]").each((_, el) => found.push($(el).attr("href")));
  $("[src]").each((_, el) => found.push($(el).attr("src")));
  $("[poster]").each((_, el) => found.push($(el).attr("poster")));
  $("[srcset]").each((_, el) => {
    for (const part of $(el).attr("srcset").split(",")) found.push(part.trim().split(/\s+/)[0]);
  });
  $("[style]").each((_, el) => found.push(...cssUrls($(el).attr("style"))));
  $("style").each((_, el) => found.push(...cssUrls($(el).text())));
  return found;
}

// "page → address" for every internal reference in the folder that leads to no file.
function deadLinks(dir) {
  const dead = new Set();
  for (const path of listFiles(dir)) {
    if (!path.endsWith(".html") && !path.endsWith(".css")) continue;
    const base = `https://tothtamas.tt/${path.replace(/(^|\/)index\.html$/, "$1")}`;
    for (const reference of references(path, readFileSync(join(dir, path), "utf8"))) {
      let url;
      try {
        url = new URL(reference.trim(), base);
      } catch {
        continue;
      }
      if (!/^https?:$/.test(url.protocol) || !HOSTS.has(url.hostname)) continue;
      let target = url.pathname;
      try {
        target = decodeURIComponent(target);
      } catch {
        // keep the address as written
      }
      const found = target.endsWith("/")
        ? isFile(join(dir, target, "index.html"))
        : isFile(join(dir, target)) || isFile(join(dir, target, "index.html")); // the server adds the slash
      if (!found) dead.add(`${path} → ${target}`);
    }
  }
  return dead;
}

export function checkSite(baselineDir, siteDir) {
  const missingPages = [];
  const changedFiles = [];
  for (const path of listFiles(baselineDir)) {
    if (ALLOWED.has(path)) continue;
    const built = join(siteDir, path);
    if (isPage(path)) {
      if (!isFile(built)) missingPages.push(path);
    } else if (!isFile(built)) {
      changedFiles.push(`${path} (missing)`);
    } else if (!readFileSync(join(baselineDir, path)).equals(readFileSync(built))) {
      changedFiles.push(`${path} (changed)`);
    }
  }
  const before = deadLinks(baselineDir);
  const now = [...deadLinks(siteDir)].sort();
  return {
    missingPages,
    changedFiles,
    brokenLinks: now.filter((link) => !before.has(link)),
    alreadyBroken: now.filter((link) => before.has(link)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [baselineDir, siteDir] = process.argv.slice(2);
  if (!baselineDir || !siteDir) {
    console.error("usage: node tools/migrate/check-site.mjs <old site folder> <built site folder>");
    process.exit(2);
  }
  const result = checkSite(baselineDir, siteDir);
  const report = (title, items) => {
    console.log(`${title}: ${items.length}`);
    for (const item of items) console.log(`  ${item}`);
  };
  report("Page addresses missing from the new site", result.missingPages);
  report("Static files changed or missing", result.changedFiles);
  report("Internal links that lead nowhere (new)", result.brokenLinks);
  report("Internal links that lead nowhere today as well (not counted)", result.alreadyBroken);
  const failures = result.missingPages.length + result.changedFiles.length + result.brokenLinks.length;
  console.log(failures === 0 ? "Site check passed." : `Site check FAILED: ${failures} problem(s).`);
  process.exit(failures === 0 ? 0 : 1);
}
