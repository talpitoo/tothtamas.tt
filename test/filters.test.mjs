import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { postDate, thumb, withVer, commentCount, commentLabel, postByPath } from "../lib/filters.js";

function postDateIn(tz, iso) {
  const code = `import("./lib/filters.js").then((m) => console.log(m.postDate(new Date("${iso}"))))`;
  return execFileSync(process.execPath, ["-e", code], { env: { ...process.env, TZ: tz }, encoding: "utf8" }).trim();
}

test("postDate shows the date as Month, D, YYYY", () => {
  assert.equal(postDate(new Date("2025-10-11")), "October, 11, 2025");
  assert.equal(postDate(new Date("2011-10-23")), "October, 23, 2011");
  assert.equal(postDate(new Date("2024-09-07")), "September, 7, 2024");
});

test("postDate does not shift a day west of UTC", () => {
  assert.equal(postDateIn("America/Los_Angeles", "2025-10-11"), "October, 11, 2025");
});

test("postDate does not shift a day east of UTC", () => {
  assert.equal(postDateIn("Pacific/Auckland", "2025-10-11"), "October, 11, 2025");
});

test("thumb inserts -large-square before the extension", () => {
  assert.equal(thumb("https://x/a/b-01.jpg"), "https://x/a/b-01-large-square.jpg");
  assert.equal(thumb("https://x/a/b.v2.png"), "https://x/a/b.v2-large-square.png");
});

test("thumb ignores a ?ver= or #fragment typed after the address", () => {
  assert.equal(thumb("https://x/a/b-01.jpg?ver=27122026"), "https://x/a/b-01-large-square.jpg");
  assert.equal(thumb("https://x/a/b-01.jpg#top"), "https://x/a/b-01-large-square.jpg");
});

test("withVer appends the cache-buster", () => {
  assert.equal(withVer("https://x/a.jpg", "9"), "https://x/a.jpg?ver=9");
});

test("withVer replaces an existing cache-buster", () => {
  assert.equal(withVer("https://x/a.jpg?ver=1", "9"), "https://x/a.jpg?ver=9");
});

test("commentCount counts replies as comments", () => {
  const comments = [{ id: 1, replies: [{ id: 2 }] }, { id: 3 }];
  assert.equal(commentCount(comments), 3);
});

test("commentCount is zero for a post without comments", () => {
  assert.equal(commentCount(undefined), 0);
  assert.equal(commentCount([]), 0);
});

test("commentLabel uses the singular for one comment", () => {
  assert.equal(commentLabel(1), "1 comment");
  assert.equal(commentLabel(7), "7 comments");
});

test("postByPath finds a post by its path without a leading slash", () => {
  const posts = [{ page: { filePathStem: "/weblog/bivouac" } }, { page: { filePathStem: "/bio/i-love-su" } }];
  assert.equal(postByPath(posts, "weblog/bivouac"), posts[0]);
  assert.equal(postByPath(posts, "weblog/nope"), undefined);
});
