import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { checkSite } from "./check-site.mjs";

function tree(files) {
  const dir = mkdtempSync(join(tmpdir(), "check-site-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

function check(baseline, site) {
  const a = tree(baseline);
  const b = tree(site);
  try {
    return checkSite(a, b);
  } finally {
    rmSync(a, { recursive: true });
    rmSync(b, { recursive: true });
  }
}

const page = (body) => `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`;

test("a clean site has nothing to report", () => {
  const files = { "index.html": page(`<a href="/weblog/">w</a>`), "weblog/index.html": page(`<a href="/">home</a>`), "robots.txt": "x" };
  assert.deepEqual(check(files, files), { missingPages: [], changedFiles: [], brokenLinks: [], alreadyBroken: [] });
});

test("a page address that is gone from the new site is named", () => {
  const result = check(
    { "index.html": page(""), "weblog/bivouac/index.html": page(""), "404.html": page("") },
    { "index.html": page("") },
  );
  assert.deepEqual(result.missingPages, ["404.html", "weblog/bivouac/index.html"]);
});

test("a static file that changed or went missing is named; pages may change", () => {
  const result = check(
    { "index.html": page("old"), "js/minify.js": "a", "images/logo.png": "png", "archive/x/index.html": "<p>old</p>", "archive/x/a.css": "c" },
    { "index.html": page("new"), "js/minify.js": "b", "archive/x/index.html": "<p>new</p>", "archive/x/a.css": "c" },
  );
  assert.deepEqual(result.changedFiles, ["archive/x/index.html (changed)", "images/logo.png (missing)", "js/minify.js (changed)"]);
});

test("the cleaned stylesheet, the three removed files and the readme are allowed to differ", () => {
  const result = check(
    { "index.html": page(""), "css/minify.css": "a", "js/jquery-v1.9.1.min.js": "j", "images/loading-framed.gif": "g", "images/progress.gif": "g", "README.md": "r" },
    { "index.html": page(""), "css/minify.css": "b" },
  );
  assert.deepEqual(result.changedFiles, []);
});

test("an internal link or file reference that leads nowhere is named with its page", () => {
  const site = {
    "index.html": page(`
      <a href="/weblog/">ok</a> <a href="/weblog">ok, the server adds the slash</a> <a href="/weblog/?p=2#top">ok</a>
      <a href="#here">ok</a> <a href="">ok</a> <a href="mailto:a@b.c">ok</a> <a href="https://example.com/nothing/">ok</a>
      <a href="https://tothtamas.tt/weblog/">ok</a> <img src="https://images.tothtamas.tt/a.jpg">
      <a href="/weblog/gone/">dead</a> <img src="/images/gone.png"> <a href="https://tothtamas.tt/nope/">dead</a>
      <script src="/js/gone.js?ver=1"></script> <div style="background:url('/images/gone-too.png')"></div>`),
    "weblog/index.html": page(`<a href="../">ok</a> <a href="gone/">dead</a> <link rel="stylesheet" href="/css/a.css?ver=1">`),
    "css/a.css": `.a{background:url(../images/gone-three.png)}.b{background:url(data:image/png;base64,AAAA)}`,
  };
  const result = check(site, site);
  assert.deepEqual(result.brokenLinks, []);
  assert.deepEqual(result.alreadyBroken, [
    "css/a.css → /images/gone-three.png",
    "index.html → /images/gone-too.png",
    "index.html → /images/gone.png",
    "index.html → /js/gone.js",
    "index.html → /nope/",
    "index.html → /weblog/gone/",
    "weblog/index.html → /weblog/gone/",
  ]);
});

test("a dead link counts as new unless the old site had the same dead link on the same page", () => {
  const result = check(
    { "index.html": page(`<a href="never/">y</a>`), "images/logo.png": "png", "old/index.html": page(`<a href="/never/">y</a>`) },
    { "index.html": page(`<img src="/images/logo.png"> <a href="/old/">x</a> <a href="/never/">y</a> <a href="/brand-new/">z</a>`) },
  );
  assert.deepEqual(result.brokenLinks, ["index.html → /brand-new/", "index.html → /images/logo.png", "index.html → /old/"]);
  assert.deepEqual(result.alreadyBroken, ["index.html → /never/"]);
});
