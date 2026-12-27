import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPosts } from "../lib/validate.js";

const post = (stem, data = {}) => ({
  inputPath: `./src${stem}.md`,
  filePathStem: stem,
  data: {
    title: "A post",
    date: new Date("2025-10-11"),
    hero: "https://images.tothtamas.tt/weblog/a/a-01.jpg",
    excerpt: "Words.",
    ...data,
  },
});

const without = (stem, field) => {
  const p = post(stem);
  delete p.data[field];
  return p;
};

test("complete posts pass", () => {
  assert.doesNotThrow(() =>
    checkPosts([
      post("/weblog/a", { related: ["weblog/b", "portfolio/alterego/c"], order: 2, heroCaption: "© x", plainTitle: "A" }),
      post("/weblog/b"),
      post("/portfolio/alterego/c", { excerpt: "" }),
    ]),
  );
});

for (const field of ["title", "date", "hero", "excerpt"]) {
  test(`a post without ${field} stops the build, naming the file and the field`, () => {
    assert.throws(
      () => checkPosts([post("/weblog/a"), without("/weblog/new-post", field)]),
      (err) => err.message.includes("./src/weblog/new-post.md") && err.message.includes(field) && !err.message.includes("/weblog/a.md"),
    );
  });
}

test("an empty title or hero counts as missing; an empty excerpt is allowed", () => {
  assert.throws(() => checkPosts([post("/weblog/a", { title: "  " })]), /title/);
  assert.throws(() => checkPosts([post("/weblog/a", { hero: "" })]), /hero/);
  assert.doesNotThrow(() => checkPosts([post("/weblog/a", { excerpt: "" })]));
});

test("a date that is not a date is named", () => {
  assert.throws(() => checkPosts([post("/weblog/a", { date: "October 11" })]), /a\.md[\s\S]*date/);
  assert.throws(() => checkPosts([post("/weblog/a", { date: new Date("nope") })]), /date/);
});

test("a hero that is not a full address is named", () => {
  assert.throws(() => checkPosts([post("/weblog/a", { hero: "weblog/a/a-01.jpg" })]), /hero[\s\S]*https:\/\//);
});

test("a related entry that names no post stops the build, naming the file and the entry", () => {
  assert.throws(
    () => checkPosts([post("/weblog/a", { related: ["weblog/b", "weblog/bee"] }), post("/weblog/b")]),
    (err) => err.message.includes("./src/weblog/a.md") && err.message.includes("weblog/bee") && !err.message.includes('"weblog/b"'),
  );
});

test("related written as a single value, or with slashes around it, is explained", () => {
  assert.throws(() => checkPosts([post("/weblog/a", { related: "weblog/b" }), post("/weblog/b")]), /related[\s\S]*list/);
  assert.throws(() => checkPosts([post("/weblog/a", { related: ["/weblog/b/"] }), post("/weblog/b")]), /weblog\/b/);
});

test("every problem is reported at once", () => {
  assert.throws(
    () => checkPosts([without("/weblog/a", "title"), without("/weblog/b", "hero")]),
    (err) => err.message.includes("a.md") && err.message.includes("title") && err.message.includes("b.md") && err.message.includes("hero"),
  );
});
