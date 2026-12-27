// Builds small throwaway sites, and the real one, through the real eleventy.config.js
// and the real templates. Nothing here uses the network: fetch is replaced while building.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Eleventy from "@11ty/eleventy";
import { collectPhotoUrls, readPhotoSizes } from "../tools/photo-sizes.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const KNOWN_PHOTO = "https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-10.jpg"; // 1600×1200 in photo-sizes.json
const KNOWN_HERO = "https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-01.jpg"; // 1600×1067, and its -large-square thumbnail is there too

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
    return { pages, requests, page: (url) => pages.find((p) => p.url === url)?.content };
  } finally {
    globalThis.fetch = realFetch;
  }
}

/** Build a throwaway site made of the real templates and the given files. */
async function buildSite(files) {
  const dir = fs.mkdtempSync(path.join(ROOT, "test", "tmp-site-"));
  try {
    fs.cpSync(path.join(ROOT, "src/_includes"), path.join(dir, "_includes"), { recursive: true });
    fs.cpSync(path.join(ROOT, "src/_data"), path.join(dir, "_data"), { recursive: true });
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), text);
    }
    return await build(path.relative(ROOT, dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Expect the build to stop; returns the message. Eleventy also marks the process as failed, which we undo. */
async function buildFails(files) {
  let message = "";
  await assert.rejects(buildSite(files), (err) => {
    message = `${err.message}\n${err.originalError?.message ?? ""}\n${err.cause?.message ?? ""}`;
    return true;
  });
  assert.equal(process.exitCode, 1, "a failed build makes `npm run build` exit non-zero");
  process.exitCode = undefined;
  return message;
}

const post = ({ title = "A post", extra = "", body = "Words.\n" } = {}) =>
  `---\ntitle: ${JSON.stringify(title)}\ndate: 2025-10-11\nhero: ${KNOWN_HERO}\nexcerpt: "Words."\n${extra}---\n${body}`;
const POST_LAYOUT = JSON.stringify({ layout: "post.njk" });

// --- custom markup and the photo rule ----------------------------------------

const CUSTOM_BODY = `A paragraph with {{ curly }} braces, a {% tag %} and a {# comment #}.

<style>
  .post h1 { color: #f0f; }
  .post p::before { content: "{{ still not a template }}"; }
</style>

![Bivouac](${KNOWN_PHOTO})

<div class="embed-responsive embed-responsive-16by9">
    <iframe class="embed-responsive-item" src="https://www.youtube.com/embed/abc?rel=0&amp;showinfo=0" allowfullscreen></iframe>
</div>

<p><img class="img-responsive my-own" src="https://images.tothtamas.tt/weblog/a/by-hand.jpg?ver=1" alt='By hand' title="Mine" width="10" height="20" /></p>

    Four spaces of indent do not make a code block.
`;

test("a post's custom markup reaches the page byte for byte, and photo lines follow the photo rule", async () => {
  const { page, requests } = await buildSite({
    "weblog/weblog.11tydata.json": POST_LAYOUT,
    "weblog/custom.md": post({ body: CUSTOM_BODY }),
  });
  const html = page("/weblog/custom/");
  assert.ok(html, "the post was built at /weblog/custom/");

  const kept = [
    "<p>A paragraph with {{ curly }} braces, a {% tag %} and a {# comment #}.</p>",
    `<style>\n  .post h1 { color: #f0f; }\n  .post p::before { content: "{{ still not a template }}"; }\n</style>`,
    `<div class="embed-responsive embed-responsive-16by9">\n    <iframe class="embed-responsive-item" src="https://www.youtube.com/embed/abc?rel=0&amp;showinfo=0" allowfullscreen></iframe>\n</div>`,
    `<p><img class="img-responsive my-own" src="https://images.tothtamas.tt/weblog/a/by-hand.jpg?ver=1" alt='By hand' title="Mine" width="10" height="20" /></p>`,
    "<p>Four spaces of indent do not make a code block.</p>",
  ];
  for (const piece of kept) assert.ok(html.includes(piece), `missing:\n${piece}`);

  assert.match(
    html,
    /<p><img class="img-responsive" src="https:\/\/images\.tothtamas\.tt\/weblog\/bivouac\/toth-tamas-bivouac-10\.jpg\?ver=\d{8}" alt="Bivouac" width="1600" height="1200"><\/p>/,
  );
  assert.deepEqual(requests, [], "a build whose photos are all in photo-sizes.json makes no request");
});

test("a build stops, naming the photo, when a new photo cannot be read", async () => {
  const message = await buildFails({
    "weblog/new.md": post({ body: "![Nope](https://images.tothtamas.tt/does-not-exist/never-uploaded.jpg)\n" }),
  });
  assert.ok(message.includes("https://images.tothtamas.tt/does-not-exist/never-uploaded.jpg"), message);
});

test("a build stops, naming the file and the photo, when a photo is written in a way the size lookup does not read", async () => {
  const message = await buildFails({
    "weblog/odd.md": post({ body: "![By reference][pic]\n\n[pic]: https://images.tothtamas.tt/weblog/bivouac/by-reference.jpg\n" }),
  });
  assert.ok(message.includes("https://images.tothtamas.tt/weblog/bivouac/by-reference.jpg"), message);
  assert.match(message, /weblog\/odd\.md/);
  assert.match(message, /!\[Alt text\]\(address\)/);
});

test("a hero typed with ?ver= still gets its square thumbnail in the list", async () => {
  const { page } = await buildSite({
    "weblog/weblog.11tydata.json": POST_LAYOUT,
    "weblog/versioned.md": post().replace(`hero: ${KNOWN_HERO}`, `hero: ${KNOWN_HERO}?ver=29092014`),
    "weblog/index.njk": `---\nlayout: base.njk\ntitle: Weblog\n---\n{% set posts = collections.weblog %}{% include "post-list.njk" %}`,
  });
  assert.match(page("/weblog/"), /<img src="[^"]+-01-large-square\.jpg\?ver=\d{8}" class="img-responsive"/);
  assert.match(page("/weblog/versioned/"), /<img src="[^"]+-01\.jpg\?ver=\d{8}" class="img-responsive" alt="A post" width="1600" height="1067">/);
});

// --- front matter ------------------------------------------------------------

test("a build stops, naming the file and the field, when a post lacks its date", async () => {
  const message = await buildFails({
    "weblog/fine.md": post(),
    "weblog/forgot.md": post().replace("date: 2025-10-11\n", ""),
  });
  assert.match(message, /weblog\/forgot\.md: date is missing/);
  assert.doesNotMatch(message, /fine\.md/);
});

test("a build stops, naming the file and the entry, when related points at no post", async () => {
  const message = await buildFails({
    "weblog/fine.md": post(),
    "weblog/linker.md": post({ extra: "related:\n  - weblog/fine\n  - weblog/fien\n" }),
  });
  assert.match(message, /weblog\/linker\.md: related: "weblog\/fien" is not a post/);
});

// --- the post page -----------------------------------------------------------

const TRICKY = `Tom & "Jerry" <3`;
const TRICKY_HTML = "Tom &amp; &quot;Jerry&quot; &lt;3";

test("a post page: title, date, hero, share image, and titles with special characters escaped once", async () => {
  const { page } = await buildSite({
    "weblog/weblog.11tydata.json": POST_LAYOUT,
    "weblog/tricky.md": post({ title: TRICKY, extra: 'heroCaption: "© <a href=\\"https://example.com/\\">Jack</a>"\n' }),
    "weblog/tricky.11tydata.json": JSON.stringify({
      comments: [{ id: 7, author: "Ann & Bob", date: "2011/10/23 at 21:24", html: "<p>Hi <b>there</b></p>" }],
    }),
    "weblog/tt.md": post({ title: ".tt", extra: "related:\n  - weblog/tricky\n  - weblog/love\n" }),
    "weblog/love.md": post({ title: "I ♥ SU", extra: 'plainTitle: "I love SU"\n' }),
  });
  const html = page("/weblog/tricky/");

  assert.ok(html.includes(`<title>${TRICKY_HTML} | Tóth Tamás Photography</title>`));
  assert.ok(html.includes(`<h1>${TRICKY_HTML}</h1>`));
  assert.match(html, /<div class="meta-info">\s*October, 11, 2025 \/ <a href="#comments">1 comment<\/a>\s*<\/div>/);
  assert.match(
    html,
    new RegExp(`<img src="${KNOWN_HERO.replaceAll(".", "\\.")}\\?ver=\\d{8}" class="img-responsive" alt="${TRICKY_HTML}" width="1600" height="1067">`),
  );
  assert.ok(html.includes(`<p class="caption">© <a href="https://example.com/">Jack</a></p>`));
  assert.ok(html.includes(`<h3>One Response to &#8220;${TRICKY_HTML}&#8221;</h3>`));
  assert.ok(html.includes(`<cite class="fn">Ann &amp; Bob</cite>`));
  assert.ok(html.includes("<p>Hi <b>there</b></p>"));
  assert.ok(html.includes(`<meta property="og:image" content="${KNOWN_HERO}" />`));
  assert.match(html, new RegExp(`<link rel="preload" href="${KNOWN_HERO.replaceAll(".", "\\.")}\\?ver=\\d{8}" as="image">`));
  assert.doesNotMatch(html, /&amp;(amp|quot|lt);/, "nothing is escaped twice");
  assert.doesNotMatch(html, /You may also like/, "no related block without related posts");

  const tt = page("/weblog/tt/");
  assert.ok(tt.includes("<title>.tt | Tóth Tamás Photography</title>"));
  assert.ok(tt.includes("<h1>.tt</h1>"));
  assert.match(tt, /<div class="meta-info">\s*October, 11, 2025\s*<\/div>/, "no comment count without comments");
  assert.doesNotMatch(tt, /id="comments"/);
  assert.match(
    tt,
    new RegExp(
      `<div class="col-md-4"><a href="/weblog/tricky/"><img src="[^"]+-01-large-square\\.jpg\\?ver=\\d{8}" class="img-responsive" alt="${TRICKY_HTML}"></a><a href="/weblog/tricky/">${TRICKY_HTML}</a></div>`,
    ),
  );
  assert.match(tt, /alt="I love SU"><\/a><a href="\/weblog\/love\/">I ♥ SU<\/a>/, "a decorative title uses its plain form for alt text");
});

// --- search and share previews -----------------------------------------------

const SITE = JSON.parse(fs.readFileSync(path.join(ROOT, "src/_data/site.json"), "utf8"));
const meta = (html, name) => [...html.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)" />`, "g"))].map((m) => m[1]);

test("search and share previews: a post gives its excerpt, plain title and hero", async () => {
  const { page } = await buildSite({
    "weblog/weblog.11tydata.json": POST_LAYOUT,
    "weblog/shared.md": post({ title: "ᑐ O L O", extra: 'plainTitle: "Dolomites & more"\n' }).replace('excerpt: "Words."', `excerpt: 'He said "hi" & left…'`),
    "weblog/silent.md": post({ title: "Silent" }).replace('excerpt: "Words."', 'excerpt: ""'),
    "weblog/own.md": post({ title: "Own", extra: 'description: "Written for search."\n' }),
  });
  const html = page("/weblog/shared/");
  assert.ok(html.includes("<title>ᑐ O L O | Tóth Tamás Photography</title>"), "the browser tab keeps the title as written");
  assert.deepEqual(meta(html, "description"), ["He said &quot;hi&quot; &amp; left…"]);
  assert.deepEqual(meta(html, "og:description"), ["He said &quot;hi&quot; &amp; left…"]);
  assert.deepEqual(meta(html, "og:title"), ["Dolomites &amp; more"], "a decorative title is shared in its plain form");
  assert.deepEqual(meta(html, "og:type"), ["article"]);
  assert.deepEqual(meta(html, "og:url"), ["https://tothtamas.tt/weblog/shared/"]);
  assert.deepEqual(meta(html, "og:site_name"), ["Tóth Tamás Photography"]);
  assert.deepEqual(meta(html, "og:image"), [KNOWN_HERO]);
  assert.deepEqual(meta(html, "og:image:width"), ["1600"]);
  assert.deepEqual(meta(html, "og:image:height"), ["1067"]);
  assert.deepEqual(meta(html, "twitter:card"), ["summary_large_image"]);

  assert.deepEqual(meta(page("/weblog/silent/"), "description"), [SITE.description], "a post without an excerpt falls back to the site's line");
  assert.deepEqual(meta(page("/weblog/own/"), "description"), ["Written for search."], "description, when set, wins over the excerpt");
  assert.deepEqual(meta(page("/weblog/own/"), "og:title"), ["Own"]);
});

test("search and share previews: a page gives its own description and picture, or the site's", async () => {
  assert.equal(typeof SITE.description, "string");
  assert.match(SITE.ogImage, /^https:\/\//);
  const { page } = await buildSite({
    "index.njk": "---\nlayout: base.njk\n---\nHome",
    "about/index.njk": `---\nlayout: base.njk\ntitle: About\ndescription: "About me."\nogImage: https://images.tothtamas.tt/x/about.jpg\n---\nAbout`,
    "plain/index.njk": "---\nlayout: base.njk\ntitle: Plain\n---\nPlain",
    "404.njk": "---\nlayout: base.njk\npermalink: 404.html\ntitle: Page not found\n---\nNothing",
  });

  const about = page("/about/");
  assert.deepEqual(meta(about, "description"), ["About me."]);
  assert.deepEqual(meta(about, "og:description"), ["About me."]);
  assert.deepEqual(meta(about, "og:title"), ["About"]);
  assert.deepEqual(meta(about, "og:type"), ["website"]);
  assert.deepEqual(meta(about, "og:url"), ["https://tothtamas.tt/about/"]);
  assert.deepEqual(meta(about, "og:image"), ["https://images.tothtamas.tt/x/about.jpg"]);
  assert.deepEqual(meta(about, "og:image:width"), [], "no size is claimed for a picture that was never measured");

  const plain = page("/plain/");
  assert.deepEqual(meta(plain, "description"), [SITE.description]);
  assert.deepEqual(meta(plain, "og:image"), [SITE.ogImage]);

  const home = page("/");
  assert.ok(home.includes("<title>Tóth Tamás Photography</title>"));
  assert.deepEqual(meta(home, "og:title"), ["Tóth Tamás Photography"]);
  assert.deepEqual(meta(home, "og:url"), ["https://tothtamas.tt/"]);

  // The 404 page is served at whatever address was asked for, so it names none of its own.
  const notFound = page("/404.html");
  assert.deepEqual(meta(notFound, "og:url"), []);
  assert.deepEqual(meta(notFound, "description"), [SITE.description]);
});

test("comments: replies nest, anchors keep their numbers, avatars fall back to the local image", async () => {
  const { page } = await buildSite({
    "weblog/weblog.11tydata.json": POST_LAYOUT,
    "weblog/talk.md": post({ title: "Talk" }),
    "weblog/talk.11tydata.json": JSON.stringify({
      comments: [
        {
          id: 2,
          author: "Hajna",
          url: "https://example.com/?a=1&b=2",
          date: "2011/10/23 at 21:24",
          gravatar: "428a15e966475fba55193871ec0b4719",
          html: "<p>ezjó!</p>",
          replies: [{ id: 3, author: "joe", date: "2011/10/23 at 21:52", html: "<p>igen</p>" }],
        },
        { id: 5, author: "bubi", date: "2011/11/13 at 23:42", html: "<p>gratulálok</p>" },
      ],
    }),
  });
  const html = page("/weblog/talk/");
  assert.ok(html.includes("<h3>3 Responses to &#8220;Talk&#8221;</h3>"));
  assert.match(html, /October, 11, 2025 \/ <a href="#comments">3 comments<\/a>/);
  assert.match(html, /<li class="parent" id="comment-2">[\s\S]*<ul class="children">\s*<li id="comment-3">[\s\S]*<\/ul>\s*<\/li>\s*<li id="comment-5">/);
  assert.ok(
    html.includes(
      `<img alt="" src="https://www.gravatar.com/avatar/428a15e966475fba55193871ec0b4719?s=90&amp;d=404" height="90" width="90" onerror="this.onerror=null;this.src='/images/avatar-fallback.svg'">`,
    ),
  );
  assert.ok(html.includes(`<cite class="fn"><a href="https://example.com/?a=1&amp;b=2" rel="external nofollow" class="url">Hajna</a></cite>`));
  assert.equal(html.split(`<img alt="" src="/images/avatar-fallback.svg" height="90" width="90">`).length - 1, 2);
  assert.ok(html.includes(`<a href="#comment-5">2011/11/13 at 23:42</a>`));
  assert.doesNotMatch(html, /<form|<textarea/, "there is no comment form");
});

// --- lists -------------------------------------------------------------------

test("a list shows each post from its front matter: newest first, ties by order, counts, excerpts, nofollow", async () => {
  const dated = (date, title, extra = "") => post({ title, extra }).replace("date: 2025-10-11", `date: ${date}`);
  const { page } = await buildSite({
    "weblog/weblog.11tydata.json": POST_LAYOUT,
    "weblog/index.njk": `---\nlayout: base.njk\ntitle: Weblog\n---\n{% set posts = collections.weblog %}{% include "post-list.njk" %}`,
    "weblog/old.md": dated("2011-10-23", "Old"),
    "weblog/tie-b.md": dated("2013-11-16", "Tie B", "order: 2\n"),
    "weblog/tie-a.md": dated("2013-11-16", "Tie A", "order: 1\n"),
    "weblog/newest.md": dated("2025-10-11", TRICKY, 'plainTitle: "Tom and Jerry"\n'),
    "weblog/quiet.md": dated("2012-01-01", "Quiet", "nofollow: true\n").replace('excerpt: "Words."', 'excerpt: ""'),
    "weblog/newest.11tydata.json": JSON.stringify({ comments: [{ id: 1, author: "a", date: "d", html: "<p>x</p>" }] }),
    "weblog/quiet.11tydata.json": JSON.stringify({
      comments: [{ id: 2, author: "a", date: "d", html: "<p>x</p>", replies: [{ id: 3, author: "b", date: "d", html: "<p>y</p>" }] }],
    }),
  });
  const html = page("/weblog/");
  const titles = [...html.matchAll(/<h2>\s*<a href="([^"]+)"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);
  assert.deepEqual(titles, ["/weblog/newest/", "/weblog/tie-a/", "/weblog/tie-b/", "/weblog/quiet/", "/weblog/old/"]);

  assert.ok(html.includes(`<a href="/weblog/newest/">${TRICKY_HTML}</a>`));
  assert.match(html, /<img src="[^"]+-01-large-square\.jpg\?ver=\d{8}" class="img-responsive" alt="Tom and Jerry"><\/a>/);
  assert.match(html, /October, 11, 2025 \/ <a href="\/weblog\/newest\/#comments">1 comment<\/a>/);
  assert.match(html, /<div class="meta-info">\s*October, 23, 2011\s*<\/div>\s*<p>Words\.<\/p>/, "no count without comments");

  const entryStart = (slug) => html.lastIndexOf('<div class="post">', html.indexOf(`href="/weblog/${slug}/"`));
  const quiet = html.slice(entryStart("quiet"), entryStart("old"));
  assert.equal(quiet.split('rel="nofollow"').length - 1, 3, "thumbnail, title and comments links of a nofollow post");
  assert.match(quiet, /<a href="\/weblog\/quiet\/#comments" rel="nofollow">2 comments<\/a>/);
  assert.doesNotMatch(quiet, /<p>/, "an empty excerpt shows no paragraph");
  assert.equal(html.split('rel="nofollow"').length - 1, 3, "only that post");
});

// --- the real site -----------------------------------------------------------

/** The real-site tests build without the network, so every photo size has to be on record first. */
function assertSizesOnRecord(src) {
  const sizes = readPhotoSizes(path.join(ROOT, "photo-sizes.json"));
  const missing = collectPhotoUrls(src).filter((url) => !sizes[url]);
  assert.deepEqual(
    missing,
    [],
    "photo-sizes.json does not have these photos yet. Run `npm run build` (or `npm run dev`) once: " +
      "it looks them up. Then run the tests again, and commit photo-sizes.json with the post.",
  );
}

const markdownFiles = (dir) => fs.readdirSync(dir, { recursive: true }).filter((name) => name.endsWith(".md")).length;

/**
 * What must hold for the real site, however many posts it has: the numbers come from the
 * files in `src`, so that writing a post never means editing a test.
 */
function checkRealSite({ pages, requests, page }, src) {
  assert.deepEqual(requests, []);
  const posts = pages.filter((p) => p.inputPath.endsWith(".md"));
  assert.equal(posts.length, markdownFiles(src), "every Markdown file becomes a page");
  assert.ok(page("/weblog/tt/").includes("<h3>7 Responses to &#8220;.tt&#8221;</h3>"));
  assert.ok(page("/bio/i-love-su/").includes('<body class="category-bio category-3">'));
  assert.ok(fs.existsSync(path.join(ROOT, "public/images/avatar-fallback.svg")));

  const entries = (html) => html.split('<div class="post">').length - 1;
  assert.equal(entries(page("/weblog/")), markdownFiles(path.join(src, "weblog")), "the weblog lists every weblog post");
  assert.equal(entries(page("/bio/")), markdownFiles(path.join(src, "portfolio/alterego")), "the bio page lists every alterego post");
  assert.ok(page("/weblog/").includes('<body class="category-weblog">'));

  // The pink "You are looking at archived content." bar hangs on these two body classes.
  // The bio page, the portfolio page and every post listed on the bio page show it; weblog posts do not.
  const body = (p) => p.content.match(/<body[^>]*>/)[0];
  for (const p of posts) {
    const archived = p.url.startsWith("/portfolio/alterego/") || p.url.startsWith("/bio/");
    assert.equal(body(p), archived ? '<body class="category-bio category-3">' : "<body>", `${p.url}: archived-content bar`);
  }
  assert.ok(page("/bio/").includes('<body class="category-bio category-3">'));
  assert.ok(page("/portfolio/").includes('<body class="category-portfolio category-6">'));

  // Every page says what it is to search engines and share previews: a title, a description, a picture.
  for (const p of pages) {
    assert.match(p.content, /<title>[^<]+<\/title>/, `${p.url}: title`);
    for (const name of ["description", "og:title", "og:description", "og:image", "og:type", "twitter:card"]) {
      const values = meta(p.content, name);
      assert.equal(values.length, 1, `${p.url}: exactly one ${name}`);
      assert.notEqual(values[0].trim(), "", `${p.url}: ${name} is not empty`);
    }
    assert.match(meta(p.content, "og:image")[0], /^https:\/\//, `${p.url}: the share picture is a full address`);
    assert.equal(meta(p.content, "og:description")[0], meta(p.content, "description")[0], `${p.url}: one description for search and share`);
  }

  // The 404 page is served at any address, so nothing in it may be relative.
  const notFound = page("/404.html");
  assert.ok(notFound.includes("<title>Page not found | Tóth Tamás Photography</title>"));
  const relative = [...notFound.matchAll(/(?:href|src)=["']([^"']*)["']/g)].map((m) => m[1]).filter((u) => u !== "" && !/^(https?:|\/|#)/.test(u));
  assert.deepEqual(relative, []);
}

test("the real site builds without the network and keeps every post", async () => {
  assertSizesOnRecord(path.join(ROOT, "src"));
  checkRealSite(await build("src"), path.join(ROOT, "src"));
});

test("a new post needs nothing but its own file: it is listed first and every check still holds", async () => {
  const dir = fs.mkdtempSync(path.join(ROOT, "test", "tmp-site-"));
  try {
    fs.cpSync(path.join(ROOT, "src"), dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "weblog/a-brand-new-post.md"), post({ title: "A brand new post" }).replace("date: 2025-10-11", "date: 2030-01-01"));
    assertSizesOnRecord(dir);
    const site = await build(path.relative(ROOT, dir));
    checkRealSite(site, dir);
    const list = site.page("/weblog/");
    const first = list.indexOf('<div class="post">');
    assert.ok(list.slice(first, list.indexOf('<div class="post">', first + 1)).includes('href="/weblog/a-brand-new-post/"'), "newest first");
    assert.ok(site.page("/weblog/a-brand-new-post/").includes("<h1>A brand new post</h1>"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
