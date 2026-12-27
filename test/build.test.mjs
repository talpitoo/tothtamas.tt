// Builds a small fixture through the real eleventy.config.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import Eleventy from "@11ty/eleventy";

async function build(input) {
  const realFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(String(url));
    throw new Error("the build must not use the network in this test");
  };
  try {
    // source "cli" makes the input folder given here win over the one in the config, as --input does.
    const eleventy = new Eleventy(input, "_site-test", {
      configPath: "eleventy.config.js",
      quietMode: true,
      source: "cli",
    });
    const pages = await eleventy.toJSON();
    return { pages, requests };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("a post's custom markup reaches the page byte for byte, and photo lines follow the photo rule", async () => {
  const { pages, requests } = await build("test/fixtures/site");
  const page = pages.find((p) => p.inputPath.endsWith("custom.md"));
  assert.ok(page, "the fixture was built");

  const kept = [
    "<p>A paragraph with {{ curly }} braces, a {% tag %} and a {# comment #}.</p>",
    `<style>\n  .post h1 { color: #f0f; }\n  .post p::before { content: "{{ still not a template }}"; }\n</style>`,
    `<div class="embed-responsive embed-responsive-16by9">\n    <iframe class="embed-responsive-item" src="https://www.youtube.com/embed/abc?rel=0&amp;showinfo=0" allowfullscreen></iframe>\n</div>`,
    `<p><img class="img-responsive my-own" src="https://images.tothtamas.tt/weblog/a/by-hand.jpg?ver=1" alt='By hand' title="Mine" width="10" height="20" /></p>`,
    "<p>Four spaces of indent do not make a code block.</p>",
  ];
  for (const piece of kept) assert.ok(page.content.includes(piece), `missing:\n${piece}\n\nin:\n${page.content}`);

  assert.match(
    page.content,
    /<p><img class="img-responsive" src="https:\/\/images\.tothtamas\.tt\/weblog\/bivouac\/toth-tamas-bivouac-10\.jpg\?ver=\d{8}" alt="Bivouac" width="1600" height="1200"><\/p>/,
  );
  assert.deepEqual(requests, [], "a build whose photos are all in photo-sizes.json makes no request");
});

test("a build stops, naming the photo, when a new photo cannot be read", async () => {
  await assert.rejects(build("test/fixtures/missing-photo"), (err) => {
    const text = `${err.message}\n${err.originalError?.message ?? ""}\n${err.cause?.message ?? ""}`;
    return text.includes("https://images.tothtamas.tt/does-not-exist/never-uploaded.jpg");
  });
  // Eleventy marks the process as failed, which is what makes `npm run build` exit non-zero.
  assert.equal(process.exitCode, 1);
  process.exitCode = undefined; // expected here; do not fail the test run over it
});
