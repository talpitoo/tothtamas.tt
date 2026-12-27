// Temporary migration tool: photographs every page of the old and the new site
// and compares the pictures.
//   node tools/migrate/screenshots.mjs <old site folder> <built site folder> [address filter, e.g. /bio/,/404]
//     --out <folder>    where pictures of differences go   (default: <tmp>/tothtamas-screenshots)
//     --cache <folder>  where downloaded photos are kept   (default: <tmp>/tothtamas-photo-cache)
// Both sites are served from this machine. Photos, fonts and scripts from other hosts
// are downloaded once and kept in the cache, so both sides get the same answer.
//
// What is left out on purpose, so that only the pages themselves are compared:
// - A photo is drawn as a stand-in: a coloured, patterned rectangle with the photo's real
//   pixel size and a colour worked out from its address. A browser scales a real photo
//   a little differently from one run to the next (a few dozen pixels in a tile), which
//   would be reported as a difference. The stand-in scales the same every time and still
//   shows where a photo sits, how big it is, how it is cropped, and which photo it is.
// - Analytics is blocked, an embedded video is a grey box, and every commenter picture
//   is the local fallback.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { readImageSize } from "../photo-sizes.mjs";
import { PNG } from "pngjs";

const WIDTHS = [
  { width: 375, height: 812 },
  { width: 1280, height: 900 },
];
const MENU_PAGES = ["/", "/weblog/", "/weblog/bivouac/"];
const CONCURRENCY = 4;
const ATTEMPTS = 3;
const ANALYTICS = /(^|\.)(google-analytics\.com|googletagmanager\.com|doubleclick\.net)$/;
const PHOTO = /\.(jpe?g|png|gif|webp|svg|ico)$/i;

// Differences that are meant to be there. Each is one of the changes listed in the pull
// request, and each picture of a difference was looked at before it was listed here.
// A capture counts as listed only if exactly this many pictures and pixels differ.
const POPULAR = "fix 9: the sidebar's Popular list is the weblog's (Metallica fourth, Oath of citizenship fifth)";
const NO_ZERO = "fix 10: \u201c0 comments\u201d, which linked to nothing, is no longer shown";
const ONE_COMMENT = "fix 10: \u201c1 comments\u201d reads \u201c1 comment\u201d";
const APOSTROPHE = "the related link shows the post's own title, \u201cChildren\u2019s photography\u201d, with its curly apostrophe";
export const EXPECTED = new Map([
  ["404-1280", { pictures: 2, pixels: 30768, why: `fix 11: the 404 page gains the site's web font; ${POPULAR}` }],
  ["404-375", { pictures: 3, pixels: 28804, why: `fix 11: the 404 page gains the site's web font; ${POPULAR}` }],
  ["bio-1280", { pictures: 1, pixels: 15169, why: POPULAR }],
  ["bio-375", { pictures: 1, pixels: 15499, why: POPULAR }],
  ["bio-i-love-su-1280", { pictures: 1, pixels: 202, why: NO_ZERO }],
  ["bio-i-love-su-375", { pictures: 1, pixels: 202, why: NO_ZERO }],
  ["weblog-bye-bye-1280", { pictures: 1, pixels: 202, why: NO_ZERO }],
  ["weblog-bye-bye-375", { pictures: 1, pixels: 202, why: NO_ZERO }],
  ["weblog-corporate-1280", { pictures: 1, pixels: 202, why: NO_ZERO }],
  ["weblog-corporate-375", { pictures: 1, pixels: 202, why: NO_ZERO }],
  ["portfolio-alterego-untitled-1280", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["portfolio-alterego-untitled-375", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["weblog-my-mom-in-the-mountains-1280", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["weblog-my-mom-in-the-mountains-375", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["weblog-synergy-1280", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["weblog-synergy-375", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["weblog-this-is-what-i-do-1280", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["weblog-this-is-what-i-do-375", { pictures: 1, pixels: 13, why: ONE_COMMENT }],
  ["weblog-1280", { pictures: 20, pixels: 9735, why: "fix 10 on the list: \u201c0 comments\u201d gone from 47 entries, \u201c1 comments\u201d corrected on 3" }],
  ["weblog-375", { pictures: 38, pixels: 9735, why: "fix 10 on the list: \u201c0 comments\u201d gone from 47 entries, \u201c1 comments\u201d corrected on 3" }],
  ["weblog-375-menu-open", { pictures: 1, pixels: 13, why: "fix 10: the top edge of a \u201c0 comments\u201d that is gone, at the bottom of the picture" }],
  ["weblog-children-1280", { pictures: 1, pixels: 1, why: APOSTROPHE }],
  ["weblog-children-375", { pictures: 1, pixels: 1, why: APOSTROPHE }],
  ["weblog-giraffe-1280", { pictures: 1, pixels: 1, why: APOSTROPHE }],
  ["weblog-giraffe-375", { pictures: 1, pixels: 1, why: APOSTROPHE }],
  ["weblog-d7000-a-new-era-1280", { pictures: 1, pixels: 977920, height: "page is 1654px high before, 1664px now", why: "the reply now nests like the replies in the other 14 threads: it sits 10px lower and the page is 10px taller" }],
]);

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".eot": "application/vnd.ms-fontobject",
};

/** Top offsets of the viewport-high tiles a page of this height is cut into. */
export function tileOffsets(pageHeight, viewportHeight) {
  const offsets = [];
  for (let y = 0; y < pageHeight; y += viewportHeight) offsets.push(y);
  return offsets;
}

/** Name of the cache entry for an address: photos ignore ?ver= and the protocol. */
export function cacheKey(address) {
  const url = new URL(address);
  const query = PHOTO.test(url.pathname) ? "" : url.search;
  return createHash("sha1").update(`${url.hostname}${url.pathname}${query}`).digest("hex");
}

/** The stand-in drawn in place of a photo: its size, a colour from its address, and a pattern that shows cropping. */
export function placeholderFor(address, [width, height]) {
  const hue = parseInt(cacheKey(address).slice(0, 6), 16) % 360;
  const stroke = Math.max(2, Math.round(Math.min(width, height) / 100));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" fill="hsl(${hue} 45% 38%)"/>` +
    `<g fill="none" stroke="hsl(${(hue + 180) % 360} 60% 78%)" stroke-width="${stroke}">` +
    `<rect x="${width / 8}" y="${height / 8}" width="${(width * 3) / 4}" height="${(height * 3) / 4}"/>` +
    `<path d="M0 0L${width} ${height}M${width} 0L0 ${height}"/>` +
    `<circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 4}"/>` +
    `</g></svg>`
  );
}

/** Compares two PNG files. Returns how many pixels differ and, when some do, a picture of where. */
export function comparePng(a, b) {
  const one = PNG.sync.read(a);
  const two = PNG.sync.read(b);
  if (one.width !== two.width || one.height !== two.height) {
    const total = Math.max(one.width, two.width) * Math.max(one.height, two.height);
    return { different: total, total, diff: null };
  }
  const total = one.width * one.height;
  const diff = new PNG({ width: one.width, height: one.height });
  const different = pixelmatch(one.data, two.data, diff.data, one.width, one.height, { threshold: 0.1 });
  return { different, total, diff: different > 0 ? PNG.sync.write(diff) : null };
}

export function slugFor(path) {
  return path.replace(/\.html$/, "").replace(/^\/|\/$/g, "").replaceAll("/", "-") || "home";
}

/** Addresses of the site's own pages (the archive is copied as it is and is not photographed). */
export function pagePaths(dir, prefix = "") {
  const paths = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const path = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      if (path !== "/archive") paths.push(...pagePaths(dir, path));
    } else if (entry.name === "index.html") {
      paths.push(`${prefix}/`);
    } else if (entry.name.endsWith(".html")) {
      paths.push(path);
    }
  }
  return paths.sort();
}

function serve(dir) {
  const server = createServer((request, response) => {
    let path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    if (path.endsWith("/")) path += "index.html";
    let file = join(dir, path);
    let status = 200;
    if (!existsSync(file) || !statSync(file).isFile()) {
      file = join(dir, "404.html");
      status = 404;
    }
    response.writeHead(status, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    response.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// Downloads an address once and keeps it on disk; the same answer goes to both sites.
function diskCache(dir) {
  mkdirSync(dir, { recursive: true });
  const pending = new Map();
  const failed = new Set();
  const sizes = new Map();
  async function download(address, key) {
    const url = new URL(address);
    url.protocol = "https:";
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/153 site-comparison" } });
        const body = Buffer.from(await response.arrayBuffer());
        writeFileSync(join(dir, `${key}.bin`), body);
        writeFileSync(join(dir, `${key}.json`), JSON.stringify({ address: url.href, status: response.status, type: response.headers.get("content-type") ?? "application/octet-stream" }));
        return;
      } catch (error) {
        if (attempt === 3) writeFileSync(join(dir, `${key}.json`), JSON.stringify({ address: url.href, status: 0, error: String(error) }));
      }
    }
  }
  return {
    failed,
    async get(address) {
      const key = cacheKey(address);
      if (!existsSync(join(dir, `${key}.json`))) {
        if (!pending.has(key)) pending.set(key, download(address, key));
        await pending.get(key);
      }
      const meta = JSON.parse(readFileSync(join(dir, `${key}.json`), "utf8"));
      if (meta.status === 0 || meta.status >= 400) failed.add(`${meta.address} (${meta.status || meta.error})`);
      const file = join(dir, `${key}.bin`);
      if (meta.status === 200 && !sizes.has(key)) {
        let size = null;
        try {
          if (/^image\/(jpeg|gif)/.test(meta.type)) size = readImageSize(readFileSync(file));
        } catch {
          // not a photo this tool can measure: it is served as it is
        }
        sizes.set(key, size);
      }
      return { ...meta, file, size: sizes.get(key) ?? null };
    },
  };
}

async function settle(page) {
  await page.evaluate(async () => {
    const within = (promise, ms) => Promise.race([promise, new Promise((done) => setTimeout(done, ms))]);
    for (const image of document.images) image.loading = "eager";
    // An embedded player paints at its own pace; a plain grey page in the same frame is steady.
    await Promise.all([...document.querySelectorAll("iframe")].map((frame) => within(new Promise((done) => {
      frame.addEventListener("load", done, { once: true });
      frame.srcdoc = "<body style='margin:0;background:#555'></body>";
    }), 5000)));
    await document.fonts.ready;
    const loaded = (image) => image.complete || new Promise((done) => {
      image.addEventListener("load", done, { once: true });
      image.addEventListener("error", done, { once: true });
    });
    await Promise.all([...document.images].map(loaded));
  });
  await page.waitForLoadState("networkidle");
  // the full stylesheet arrives through a small loader script
  await page.waitForFunction(() => [...document.styleSheets].some((sheet) => sheet.href?.includes("minify.css") && sheet.media.mediaText !== "only x"), null, { timeout: 15_000 }).catch(() => {});
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}

// Every capture starts in a browser context of its own, so that nothing an earlier
// page left behind can change how this one is drawn.
async function openPage(browser, route, origin, path, size) {
  const context = await browser.newContext({ deviceScaleFactor: 1, viewport: size });
  await context.route("**/*", route);
  const page = await context.newPage();
  // the home slider must not move on by itself while it is being photographed
  await page.addInitScript(() => {
    const original = window.setInterval;
    window.setInterval = (handler, delay, ...rest) => (delay >= 1000 ? 0 : original(handler, delay, ...rest));
  });
  await page.goto(origin + path, { waitUntil: "load" });
  await settle(page);
  return page;
}

// A picture can catch a page that is still being painted. So it is taken again until
// two in a row are the same.
async function steadyShot(page, options) {
  let previous = await page.screenshot(options);
  for (let again = 0; again < 5; again++) {
    const next = await page.screenshot(options);
    if (next.equals(previous)) return next;
    previous = next;
  }
  return previous;
}

// Pictures of one page: the whole page in tiles, or one picture per step of a scenario.
async function photograph(browser, route, origin, job) {
  const page = await openPage(browser, route, origin, job.path, job.size);
  try {
    if (job.kind === "page") {
      const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      const pictures = [];
      for (const y of tileOffsets(pageHeight, job.size.height)) {
        pictures.push(await steadyShot(page, { fullPage: true, clip: { x: 0, y, width: job.size.width, height: Math.min(job.size.height, pageHeight - y) } }));
      }
      return { pageHeight, pictures };
    }
    if (job.kind === "menu") {
      await page.click(".navbar-toggle");
      await page.waitForSelector(".navbar-collapse.in", { timeout: 5000 });
      await page.waitForTimeout(600);
      return { pageHeight: 0, pictures: [await steadyShot(page)] };
    }
    if (job.kind === "slides") {
      const count = await page.evaluate(() => document.querySelectorAll("#home-carousel .item").length);
      const pictures = [];
      for (let slide = 0; slide < count; slide++) {
        await page.evaluate((index) => window.jQuery("#home-carousel").carousel(index), slide);
        await page.waitForFunction((index) => {
          const items = [...document.querySelectorAll("#home-carousel .item")];
          return items[index].classList.contains("active") && items.every((item) => !/\b(next|prev|left|right)\b/.test(item.className));
        }, slide, { timeout: 10_000 });
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(150);
        pictures.push(await steadyShot(page));
      }
      return { pageHeight: count, pictures };
    }
    throw new Error(`unknown kind ${job.kind}`);
  } finally {
    await page.context().close();
  }
}

async function run({ baselineDir, siteDir, filter, outDir, cacheDir }) {
  const { chromium } = await import("playwright-core");
  const cache = diskCache(cacheDir);
  const fallbackAvatar = readFileSync(join(siteDir, "images/avatar-fallback.svg"));
  const [oldServer, newServer] = await Promise.all([serve(baselineDir), serve(siteDir)]);
  const origins = { old: `http://127.0.0.1:${oldServer.address().port}`, new: `http://127.0.0.1:${newServer.address().port}` };
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const route = async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    try {
      if (url.hostname === "127.0.0.1") return await route.continue();
      if (!/^https?:$/.test(url.protocol)) return await route.continue();
      if (ANALYTICS.test(url.hostname)) return await route.abort();
      if (request.resourceType() === "document") return await route.fulfill({ contentType: "text/html", body: "<html><body style='margin:0;background:#555'></body></html>" });
      if (/(^|\.)gravatar\.com$/.test(url.hostname)) return await route.fulfill({ contentType: "image/svg+xml", body: fallbackAvatar });
      const cached = await cache.get(request.url());
      if (cached.status === 0 || cached.status >= 400) return await route.abort();
      if (cached.size) return await route.fulfill({ contentType: "image/svg+xml", body: placeholderFor(request.url(), cached.size) });
      return await route.fulfill({ status: 200, contentType: cached.type, path: cached.file, headers: { "access-control-allow-origin": "*" } });
    } catch {
      // the page was closed while the request was under way
    }
  };

  // the filter is one or more parts of an address, separated by commas; "/" alone is the home page
  const wanted = (path) => !filter || filter.split(",").some((part) => (part === "/" ? path === "/" : path.includes(part)));
  const jobs = [];
  for (const path of pagePaths(siteDir)) {
    if (!wanted(path)) continue;
    for (const size of WIDTHS) jobs.push({ kind: "page", path, size, name: `${slugFor(path)}-${size.width}` });
  }
  for (const path of MENU_PAGES) {
    if (!wanted(path)) continue;
    jobs.push({ kind: "menu", path, size: WIDTHS[0], name: `${slugFor(path)}-${WIDTHS[0].width}-menu-open` });
  }
  if (wanted("/")) {
    for (const size of WIDTHS) jobs.push({ kind: "slides", path: "/", size, name: `home-${size.width}-slides` });
  }

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const signature = (result) => `${result.differing} pictures, ${result.pixels} pixels`;
  const listed = (result) => EXPECTED.get(result.name);
  const asListed = (result) => listed(result) && signature(result) === `${listed(result).pictures} pictures, ${listed(result).pixels} pixels` && !result.problems.some((problem) => !problem.startsWith("picture ") && problem !== listed(result).height);
  const results = [];
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++];
      // A capture can catch a page mid-paint. A real difference is there every time, so a
      // capture that differs is taken again, twice at most, and for each picture the attempt
      // with the fewest differing pixels counts.
      const best = new Map();
      let result;
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        result = { name: job.name, path: job.path, attempt, problems: [], pixels: 0, differing: 0 };
        try {
          const before = await photograph(browser, route, origins.old, job);
          const after = await photograph(browser, route, origins.new, job);
          result.pictures = Math.max(before.pictures.length, after.pictures.length);
          if (before.pageHeight !== after.pageHeight) {
            result.problems.push(job.kind === "slides" ? `${before.pageHeight} slides before, ${after.pageHeight} now` : `page is ${before.pageHeight}px high before, ${after.pageHeight}px now`);
          }
          for (let i = 0; i < result.pictures; i++) {
            const label = String(i + 1).padStart(2, "0");
            const one = before.pictures[i];
            const two = after.pictures[i];
            const compared = one && two ? comparePng(one, two) : { different: Infinity, total: 0, diff: null };
            if (!best.has(label) || compared.different < best.get(label).different) best.set(label, { ...compared, one, two });
          }
          for (const [label, picture] of [...best].slice(0, result.pictures)) {
            if (picture.different === 0) continue;
            result.differing++;
            if (picture.different === Infinity) {
              result.problems.push(`picture ${label} exists on one side only`);
            } else {
              result.problems.push(`picture ${label}: ${picture.different} of ${picture.total} pixels differ`);
              result.pixels += picture.different;
            }
          }
        } catch (error) {
          result.problems.push(`could not be photographed: ${String(error).split("\n")[0]}`);
        }
        if (result.problems.length === 0 || asListed(result)) break;
      }
      if (result.problems.length > 0) {
        for (const [label, picture] of best) {
          if (picture.different === 0) continue;
          if (picture.one) writeFileSync(join(outDir, `${job.name}-${label}-old.png`), picture.one);
          if (picture.two) writeFileSync(join(outDir, `${job.name}-${label}-new.png`), picture.two);
          if (picture.diff) writeFileSync(join(outDir, `${job.name}-${label}-diff.png`), picture.diff);
        }
      }
      results.push(result);
      if (results.length % 20 === 0) console.error(`… ${results.length} of ${jobs.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await browser.close();
  oldServer.close();
  newServer.close();

  results.sort((a, b) => a.name.localeCompare(b.name));
  const pictures = results.reduce((sum, result) => sum + (result.pictures ?? 0), 0);
  const differing = results.filter((result) => result.problems.length > 0);
  const expected = differing.filter(asListed);
  const failures = differing.filter((result) => !asListed(result));
  const stale = results.filter((result) => result.problems.length === 0 && listed(result));
  const retried = results.filter((result) => result.problems.length === 0 && result.attempt > 1);
  for (const result of expected) console.log(`differs as listed  ${result.name} (${signature(result)}): ${listed(result).why}`);
  for (const result of failures) {
    console.log(`DIFFERS  ${result.name}${listed(result) ? ` (listed with ${listed(result).pictures} pictures, ${listed(result).pixels} pixels; found ${signature(result)})` : ""}\n    ${result.problems.join("\n    ")}`);
  }
  for (const result of stale) console.log(`listed as different but identical: ${result.name}`);
  if (retried.length > 0) console.log(`Identical on a second or third attempt (first one caught the page mid-paint): ${retried.map((result) => result.name).join(", ")}`);
  if (cache.failed.size > 0) console.log(`Not downloadable (missing on both sides): ${cache.failed.size}\n  ${[...cache.failed].sort().join("\n  ")}`);
  console.log(`${results.length} captures (${pictures} pictures on each side): ${results.length - differing.length} identical, ${expected.length} differ as listed, ${failures.length} differ.`);
  if (failures.length + expected.length > 0) console.log(`Pictures of the differences: ${outDir}`);
  return failures.length === 0 && stale.length === 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const at = args.indexOf(name);
    return at === -1 ? fallback : args.splice(at, 2)[1];
  };
  const outDir = option("--out", join(tmpdir(), "tothtamas-screenshots"));
  const cacheDir = option("--cache", join(tmpdir(), "tothtamas-photo-cache"));
  const [baselineDir, siteDir, filter] = args;
  if (!baselineDir || !siteDir) {
    console.error("usage: node tools/migrate/screenshots.mjs <old site folder> <built site folder> [address filter] [--out folder] [--cache folder]");
    process.exit(2);
  }
  process.exit((await run({ baselineDir, siteDir, filter, outDir, cacheDir })) ? 0 : 1);
}
