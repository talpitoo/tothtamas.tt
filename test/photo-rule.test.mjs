import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { installPhotoRule } from "../lib/photo-rule.js";

// The same markdown-it that Eleventy uses, set up the way Eleventy and eleventy.config.js set it up.
const require = createRequire(import.meta.resolve("@11ty/eleventy"));
const markdownIt = require("markdown-it");

const WIDE = "https://images.tothtamas.tt/weblog/a/wide.jpg";
const TALL = "https://images.tothtamas.tt/weblog/a/tall.jpg";
const SQUARE = "https://images.tothtamas.tt/weblog/a/square.jpg";

function render(text, options = {}) {
  const md = markdownIt({ html: true, typographer: false, linkify: false });
  md.disable("code");
  installPhotoRule(md, {
    sizes: { [WIDE]: [1600, 1067], [TALL]: [1067, 1600], [SQUARE]: [1200, 1200] },
    ver: "27122026",
    ...options,
  });
  return md.render(text);
}

test("a landscape photo gets the class, the version and its size", () => {
  assert.equal(
    render(`![Bivouac](${WIDE})`),
    `<p><img class="img-responsive" src="${WIDE}?ver=27122026" alt="Bivouac" width="1600" height="1067"></p>\n`,
  );
});

test("a portrait photo is also marked vertical", () => {
  assert.equal(
    render(`![Bivouac](${TALL})`),
    `<p><img class="img-responsive img-vertical" src="${TALL}?ver=27122026" alt="Bivouac" width="1067" height="1600"></p>\n`,
  );
});

test("a square photo is not vertical", () => {
  assert.match(render(`![x](${SQUARE})`), /class="img-responsive" /);
});

test("a photo whose size is not known yet still renders, without a size", () => {
  assert.equal(
    render("![New](https://images.tothtamas.tt/weblog/a/new.jpg)"),
    `<p><img class="img-responsive" src="https://images.tothtamas.tt/weblog/a/new.jpg?ver=27122026" alt="New"></p>\n`,
  );
});

test("a photo rendered without a size is reported, with the file it is in", () => {
  const seen = [];
  const md = markdownIt({ html: true, typographer: false, linkify: false });
  installPhotoRule(md, { sizes: { [WIDE]: [1600, 1067] }, ver: "1", onUnsized: (url, file) => seen.push([url, file]) });
  md.render(`![Known](${WIDE})\n\n![New](https://images.tothtamas.tt/weblog/a/new.jpg?ver=3)\n\n![Local](/images/logo.png)`, { page: { inputPath: "./src/weblog/a.md" } });
  assert.deepEqual(seen, [["https://images.tothtamas.tt/weblog/a/new.jpg", "./src/weblog/a.md"]]);
});

test("an address with letters outside ASCII finds its size", () => {
  const address = "https://images.tothtamas.tt/weblog/a/tóth tamás.jpg".replace(" ", "-");
  assert.match(
    render(`![Accents](${address})`, { sizes: { [address]: [1067, 1600] } }),
    /^<p><img class="img-responsive img-vertical" src="[^"]+" alt="Accents" width="1067" height="1600"><\/p>\n$/,
  );
});

test("a version typed by the author is replaced, and the size is still found", () => {
  assert.equal(
    render(`![x](${WIDE}?ver=1)`),
    `<p><img class="img-responsive" src="${WIDE}?ver=27122026" alt="x" width="1600" height="1067"></p>\n`,
  );
});

test("alt text with quotes, ampersands and emphasis is escaped once", () => {
  assert.equal(
    render(`![Tom & "Jerry" <3 *really*](${WIDE})`),
    `<p><img class="img-responsive" src="${WIDE}?ver=27122026" alt="Tom &amp; &quot;Jerry&quot; &lt;3 really" width="1600" height="1067"></p>\n`,
  );
});

test("escaped characters and entities in alt text are kept, not dropped", () => {
  assert.equal(
    render(`![SELECT \\* FROM a\\_b; 1 &lt; 2 &amp; \\[x\\] &copy;](${WIDE})`),
    `<p><img class="img-responsive" src="${WIDE}?ver=27122026" alt="SELECT * FROM a_b; 1 &lt; 2 &amp; [x] ©" width="1600" height="1067"></p>\n`,
  );
});

test("a Markdown title becomes a title attribute", () => {
  assert.equal(
    render(`![x](${WIDE} "Tom & Jerry")`),
    `<p><img class="img-responsive" src="${WIDE}?ver=27122026" alt="x" title="Tom &amp; Jerry" width="1600" height="1067"></p>\n`,
  );
});

test("sizes are read when a photo is rendered, so a refreshed index is picked up", () => {
  const sizes = {};
  const md = markdownIt({ html: true });
  installPhotoRule(md, { sizes, ver: "1" });
  assert.doesNotMatch(md.render(`![x](${TALL})`), /width/);
  sizes[TALL] = [1067, 1600];
  assert.match(md.render(`![x](${TALL})`), /class="img-responsive img-vertical".* width="1067" height="1600"/);
});

test("everything that is not a Markdown photo line passes through untouched", () => {
  const custom = [
    `<style>\n  .post h1 { color: #f0f; }\n  .x > .y::before { content: "{{ not a template }}"; }\n</style>`,
    `<div class="embed-responsive embed-responsive-16by9">\n    <iframe class="embed-responsive-item" src="https://www.youtube.com/embed/abc?rel=0&amp;showinfo=0" allowfullscreen></iframe>\n</div>`,
    `<p><img class="img-responsive my-own" src="https://images.tothtamas.tt/weblog/a/by-hand.jpg?ver=1" alt='By hand' title="Mine" width="10" height="20" /></p>`,
    `<p class="caption">A caption with <a href="javascript:" title="tip">a tooltip</a></p>`,
  ];
  for (const block of custom) {
    assert.equal(render(block + "\n"), block + "\n");
    assert.equal(render(`Before.\n\n${block}\n\nAfter.`), `<p>Before.</p>\n${block}\n<p>After.</p>\n`);
  }
});

test("template-looking text in a paragraph is left as typed", () => {
  assert.equal(
    render("Curly {{ x }} and {% y %} and {# z #} stay."),
    "<p>Curly {{ x }} and {% y %} and {# z #} stay.</p>\n",
  );
});

test("an inline hand-written img inside Markdown text is left alone", () => {
  const img = `<img src="https://images.tothtamas.tt/weblog/a/inline.jpg" alt="inline">`;
  assert.equal(render(`Text ${img} more.`), `<p>Text ${img} more.</p>\n`);
});

test("quotes and dashes are not restyled, and bare addresses are not linked", () => {
  assert.equal(
    render(`"Quoted" -- it's fine... see https://tothtamas.tt`),
    `<p>&quot;Quoted&quot; -- it's fine... see https://tothtamas.tt</p>\n`,
  );
});
