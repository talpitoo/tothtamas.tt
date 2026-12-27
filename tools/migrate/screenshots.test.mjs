import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { cacheKey, comparePng, pagePaths, placeholderFor, slugFor, tileOffsets } from "./screenshots.mjs";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

function png(width, height, paint = () => [0, 0, 0]) {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      image.data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return PNG.sync.write(image);
}

test("a page is cut into viewport-high tiles, the last one shorter", () => {
  assert.deepEqual(tileOffsets(2000, 900), [0, 900, 1800]);
  assert.deepEqual(tileOffsets(900, 900), [0]);
  assert.deepEqual(tileOffsets(901, 900), [0, 900]);
});

test("a photo is cached once whatever its ver or protocol; other addresses keep their query", () => {
  assert.equal(cacheKey("https://images.tothtamas.tt/a/b.jpg?ver=1"), cacheKey("http://images.tothtamas.tt/a/b.jpg?ver=27122026"));
  assert.notEqual(cacheKey("https://images.tothtamas.tt/a/b.jpg"), cacheKey("https://images.tothtamas.tt/a/c.jpg"));
  assert.notEqual(cacheKey("https://fonts.googleapis.com/css?family=Open+Sans"), cacheKey("https://fonts.googleapis.com/css?family=Roboto"));
});

test("identical pictures compare clean", () => {
  const a = png(4, 3, (x) => [x * 50, 0, 0]);
  assert.deepEqual(comparePng(a, a), { different: 0, total: 12, diff: null });
});

test("a changed pixel is counted and a picture of the difference comes back", () => {
  const a = png(4, 3);
  const b = png(4, 3, (x, y) => (x === 2 && y === 1 ? [255, 255, 255] : [0, 0, 0]));
  const result = comparePng(a, b);
  assert.equal(result.different, 1);
  assert.equal(result.total, 12);
  assert.equal(PNG.sync.read(result.diff).width, 4);
});

test("pictures of different sizes count as wholly different", () => {
  const result = comparePng(png(4, 3), png(4, 5));
  assert.equal(result.different, 20);
  assert.equal(result.total, 20);
  assert.equal(result.diff, null);
});

test("file names for a page address", () => {
  assert.equal(slugFor("/"), "home");
  assert.equal(slugFor("/weblog/bivouac/"), "weblog-bivouac");
  assert.equal(slugFor("/404.html"), "404");
});

test("the pages to photograph are the site's own, not the archive's", () => {
  const dir = mkdtempSync(join(tmpdir(), "shots-"));
  for (const path of ["weblog/a", "archive/x"]) mkdirSync(join(dir, path), { recursive: true });
  for (const file of ["index.html", "404.html", "weblog/index.html", "weblog/a/index.html", "archive/x/index.html", "robots.txt"]) writeFileSync(join(dir, file), "");
  try {
    assert.deepEqual(pagePaths(dir), ["/", "/404.html", "/weblog/", "/weblog/a/"]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a photo's stand-in has the photo's size and a colour of its own, whatever the ver or protocol", () => {
  const a = placeholderFor("https://images.tothtamas.tt/a/b.jpg?ver=1", [1600, 1067]);
  assert.equal(a, placeholderFor("http://images.tothtamas.tt/a/b.jpg?ver=27122026", [1600, 1067]));
  assert.match(a, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1600" height="1067" viewBox="0 0 1600 1067">/);
  const fill = (svg) => svg.match(/fill="(hsl\([^"]+\))"/)[1];
  assert.notEqual(fill(a), fill(placeholderFor("https://images.tothtamas.tt/a/c.jpg", [1600, 1067])));
  assert.match(placeholderFor("https://images.tothtamas.tt/a/b.jpg", [1067, 1600]), /width="1067" height="1600"/);
});
