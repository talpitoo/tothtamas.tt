import { test } from "node:test";
import assert from "node:assert/strict";
import { canon } from "./canon.mjs";

const POST_URL = "https://tothtamas.tt/weblog/bivouac/";

const page = (body, head = "", bodyAttrs = "") =>
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>T</title>${head}</head><body${bodyAttrs}>${body}</body></html>`;

const oldC = (html, pageUrl = POST_URL) => canon(html, { pageUrl, side: "old" });
const newC = (html, pageUrl = POST_URL) => canon(html, { pageUrl, side: "new" });

function same(oldHtml, newHtml, pageUrl) {
  assert.deepEqual(oldC(oldHtml, pageUrl), newC(newHtml, pageUrl));
}
function differs(oldHtml, newHtml, pageUrl) {
  assert.notDeepEqual(oldC(oldHtml, pageUrl), newC(newHtml, pageUrl));
}

// --- what a browser would not show as a difference ---------------------------

test("attribute order, quote style, class order, comments and layout whitespace do not matter", () => {
  same(
    page(`<div class="b a"  id='x'>\n   <!-- wp comment -->\n  <p>\n    Hello   world </p>\n</div>`),
    page(`<div id="x" class="a b"><p>Hello world</p></div>`),
  );
});

test("relative, root and full internal links are the same link", () => {
  same(page(`<a href="../../bio/">Bio</a>`), page(`<a href="/bio/">Bio</a>`));
  same(page(`<a href="https://tothtamas.tt/bio/">Bio</a>`), page(`<a href="/bio/">Bio</a>`));
  same(page(`<a href="../red-carpet/">x</a>`), page(`<a href="/weblog/red-carpet/">x</a>`));
});

test("the cache-buster is ignored on addresses", () => {
  same(
    page(`<img src="https://images.tothtamas.tt/a.jpg?ver=17092024" alt="a"><script src="../../js/minify.js?ver=1"></script>`),
    page(`<img src="https://images.tothtamas.tt/a.jpg?ver=27122026" alt="a"><script src="/js/minify.js?ver=2"></script>`),
  );
  same(page(`<img src="https://images.tothtamas.tt/a.jpg" alt="a">`), page(`<img src="https://images.tothtamas.tt/a.jpg?ver=27122026" alt="a">`));
});

test("width and height are ignored on photos, and only there", () => {
  same(
    page(`<p><img class="img-responsive" src="https://images.tothtamas.tt/a.jpg" alt="a" width="1600" height="1067"></p>`),
    page(`<p><img class="img-responsive" src="https://images.tothtamas.tt/a.jpg" alt="a" width="1600" height="1200"></p>`),
  );
  same(
    page(`<p><img class="img-responsive" src="https://images.tothtamas.tt/a.jpg" alt="a"></p>`),
    page(`<p><img class="img-responsive" src="https://images.tothtamas.tt/a.jpg" alt="a" width="1600" height="1200"></p>`),
  );
  differs(page(`<img src="/images/x.png" width="90" height="90">`), page(`<img src="/images/x.png" width="80" height="90">`));
});

test("the order of tags in the head does not matter", () => {
  same(
    page("", `<meta name="author" content="@talpitoo"><link rel="manifest" href="/site.webmanifest">`),
    page("", `<link rel="manifest" href="/site.webmanifest"><meta name="author" content="@talpitoo">`),
  );
});

test("a title is compared without its surrounding whitespace", () => {
  same(
    `<html><head><title>\n    Bivouac | Tóth Tamás Photography </title></head><body></body></html>`,
    `<html><head><title>Bivouac | Tóth Tamás Photography</title></head><body></body></html>`,
  );
});

// --- real changes must still show -------------------------------------------

test("a changed word differs", () => {
  differs(page(`<p>Hello world</p>`), page(`<p>Hello word</p>`));
});

test("a space between words that appears or disappears differs", () => {
  differs(page(`<p>a <b>b</b></p>`), page(`<p>a<b>b</b></p>`));
  differs(page(`<p>one&nbsp;two</p>`), page(`<p>one two</p>`));
});

test("a dropped or added img-vertical differs", () => {
  const img = (cls) => page(`<p><img class="${cls}" src="https://images.tothtamas.tt/a.jpg" alt="a"></p>`);
  differs(img("img-responsive img-vertical"), img("img-responsive"));
  differs(img("img-responsive"), img("img-responsive img-vertical"));
});

test("a link that points somewhere else differs", () => {
  differs(page(`<a href="../red-carpet/">x</a>`), page(`<a href="/weblog/red-carpets/">x</a>`));
  differs(page(`<a href="#comment-38365">x</a>`), page(`<a href="#comment-38366">x</a>`));
});

test("a missing, extra or re-nested element differs", () => {
  differs(page(`<p>a</p><p class="caption">b</p>`), page(`<p>a</p>`));
  differs(page(`<p>a</p>`), page(`<p>a</p><hr>`));
  differs(page(`<div><p>a</p></div><p>b</p>`), page(`<div><p>a</p><p>b</p></div>`));
});

test("a changed alt, title or inline style differs", () => {
  differs(page(`<img src="/x.png" alt="One">`), page(`<img src="/x.png" alt="Two">`));
  differs(page(`<a href="javascript:" title="tip">x</a>`), page(`<a href="javascript:" title="top">x</a>`));
  differs(page(`<p style="font-size:18px">x</p>`), page(`<p style="font-size:19px">x</p>`));
});

test("a changed page title differs", () => {
  differs(`<html><head><title>A | Site</title></head><body></body></html>`, `<html><head><title>B | Site</title></head><body></body></html>`);
});

// --- allowed differences: cleanup -------------------------------------------

const UA = `<script>(function (i, s, o, g, r, a, m) { i['GoogleAnalyticsObject'] = r; })(window, document, 'script', '//www.google-analytics.com/analytics.js', 'ga');
  ga('create', 'UA-2605668-3', 'tothtamas.tt'); ga('send', 'pageview');</script>`;

test("allowed: the Universal Analytics snippet and its click handlers are gone", () => {
  same(page(`${UA}<p>x</p>`), page(`<p>x</p>`));
  same(
    page(`<a href="https://example.com/" onmousedown="ga('send', 'event', 'outbound', 'click', 'x');">x</a>`),
    page(`<a href="https://example.com/">x</a>`),
  );
  same(
    page(`<a href="https://example.com/" onmousedown onmousedown="ga('send', 'event');" target="_blank">x</a>`),
    page(`<a href="https://example.com/" target="_blank">x</a>`),
  );
  same(
    page(`<a href="https://example.com/" onclick="_gaq.push(['_trackEvent', 'x']);">x</a>`),
    page(`<a href="https://example.com/">x</a>`),
  );
});

test("near miss: any other script or handler still counts", () => {
  differs(page(`<script>alert(1)</script><p>x</p>`), page(`<p>x</p>`));
  differs(page(`<a href="/x/" onclick="return go(this)">x</a>`), page(`<a href="/x/">x</a>`));
  differs(page(`<p>x</p>`), page(`${UA}<p>x</p>`));
});

test("allowed: WordPress menu classes and ids are gone", () => {
  same(
    page(`<ul class="nav navbar-nav"><li id="menu-item-33" class="menu-item menu-item-type-taxonomy menu-item-object-category menu-item-33"><a href="../../bio/">Bio</a></li></ul>`),
    page(`<ul class="nav navbar-nav"><li><a href="/bio/">Bio</a></li></ul>`),
  );
});

test("allowed: body classes nothing uses are gone, and an emptied class attribute with them", () => {
  same(page("<p>x</p>", "", ` class="single single-post single-format-standard"`), page("<p>x</p>"));
  same(page("<p>x</p>", "", ` class="home blog"`), page("<p>x</p>"));
  same(page("<p>x</p>", "", ` class="page page-id-36 page-template page-template-contact-php"`), page("<p>x</p>"));
  same(page(`<li class="">x</li>`), page(`<li>x</li>`));
});

test("near miss: the body classes the stylesheet uses must stay", () => {
  same(
    page("<p>x</p>", "", ` class="archive category category-bio category-3"`),
    page("<p>x</p>", "", ` class="category-bio category-3"`),
  );
  differs(page("<p>x</p>", "", ` class="archive category category-bio category-3"`), page("<p>x</p>"));
  differs(page("<p>x</p>", "", ` class="archive category category-weblog category-1"`), page("<p>x</p>"));
  differs(page("<p>x</p>"), page("<p>x</p>", "", ` class="category-portfolio category-6"`));
});

test("allowed: single and bio on the container are gone", () => {
  same(page(`<div class="container single"><p>x</p></div>`), page(`<div class="container"><p>x</p></div>`));
  same(page(`<div class="container bio"><p>x</p></div>`), page(`<div class="container"><p>x</p></div>`));
});

test("near miss: a dead class appearing on the new side is a difference", () => {
  const nav = `<ul class="nav navbar-nav"><li class="menu-item"><a href="/bio/">Bio</a></li></ul>`;
  differs(page(nav), page(nav));
  differs(page(`<div class="container"><p>x</p></div>`), page(`<div class="container single"><p>x</p></div>`));
});

test("near miss: a class that is in use and goes missing is a difference", () => {
  differs(page(`<div class="container weblog"><p>x</p></div>`), page(`<div class="container"><p>x</p></div>`));
  differs(page(`<p class="caption">x</p>`), page(`<p>x</p>`));
});

// --- allowed differences: fixes ---------------------------------------------

test("allowed (fix 4): the favicon link points at /favicon.ico", () => {
  same(
    page("", `<link rel="icon" href="/images/favicon.ico" sizes="32x32">`),
    page("", `<link rel="icon" href="/favicon.ico" sizes="32x32">`),
  );
  differs(
    page("", `<link rel="icon" href="/images/favicon-tt-black-bg.svg" type="image/svg+xml">`),
    page("", `<link rel="icon" href="/favicon.ico" type="image/svg+xml">`),
  );
});

test("allowed (fix 3): the stylesheet path is right at every depth, in noscript and in the loader script", () => {
  const head = (href) => `<noscript><link href="${href}" rel="stylesheet" /></noscript>`;
  const loader = (href) => `<script>var ss = window.document.createElement("link"); ss.rel = "stylesheet";\n ss.href = "${href}"; ss.media = "only x";</script>`;
  same(page("", head("../css/minify.css?ver=17092024")), page("", head("/css/minify.css?ver=27122026")));
  same(page(loader("../../css/minify.css?ver=17092024")), page(loader("/css/minify.css?ver=27122026")));
  same(page(loader("css/minify.css?ver=1"), "", ""), page(loader("/css/minify.css?ver=2")), "https://tothtamas.tt/");
  differs(page("", head("../css/minify.css")), page("", head("/css/other.css")));
  differs(page(loader("../../css/minify.css")), page(loader("/css/other.css")));
});

const CSS_OLD = `<style>
    *{box-sizing:border-box}.bloginfo-description,.bloginfo-description a{border:medium none;color:#000}.hide{display:none!important}
    blockquote{background:url(images/blockquote.png?ver=29092014b) no-repeat 0 0;margin:0}
    .simplesocialbuttons{margin:0}.simplesocialbutton{float:left}.ssb-button-googleplus{width:70px}
    @media screen and (max-width:767px){h1{margin-top:10px}.bloginfo-description{display:none}}
  </style>`;
const CSS_NEW = `<style>*{box-sizing:border-box}.hide{display:none!important}blockquote{background:url(/images/blockquote.png?ver=29092014b) no-repeat 0 0;margin:0}@media screen and (max-width:767px){h1{margin-top:10px}}</style>`;

test("allowed (cleanup, fix 5): inline CSS loses its dead rules and addresses its images from the root", () => {
  same(page("", CSS_OLD), page("", CSS_NEW));
});

test("near miss: any other change to the inline CSS differs", () => {
  differs(page("", CSS_OLD), page("", CSS_NEW.replace("margin-top:10px", "margin-top:12px")));
  differs(page("", CSS_OLD), page("", CSS_NEW.replace(".hide{display:none!important}", "")));
  differs(page("", CSS_OLD), page("", CSS_NEW.replace("blockquote.png", "quote.png")));
  differs(page("", CSS_OLD), page("", CSS_NEW + `<style>.x{color:red}</style>`));
});

const HERO = `<div class="blog-post"><h1>Bivouac</h1><div class="post-thumbnail"><img src='https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-01.jpg?ver=17092024' class='img-responsive' alt='Bivouac' /></div></div>`;
const OG = (url) => `<meta property="og:image" content="${url}" />`;
const PRELOAD = (url) => `<link rel="preload" href="${url}" as="image">`;
const HERO_URL = "https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-01.jpg";

test("allowed (fix 7, 8): every post has its hero as share image and preload, with the hero's own address", () => {
  // an old post without either
  same(page(HERO), page(HERO, OG(HERO_URL + "?ver=27122026") + PRELOAD(HERO_URL + "?ver=27122026")));
  // one of the five newest: has both, preload without the version
  same(page(HERO, OG(HERO_URL) + PRELOAD(HERO_URL)), page(HERO, OG(HERO_URL) + PRELOAD(HERO_URL + "?ver=27122026")));
});

test("near miss: a post without a share image or preload, or with the wrong one, differs", () => {
  differs(page(HERO), page(HERO));
  differs(page(HERO), page(HERO, OG(HERO_URL)));
  differs(page(HERO), page(HERO, OG("https://images.tothtamas.tt/other.jpg") + PRELOAD(HERO_URL)));
});

test("near miss: a page that is not a post gains no share image, even when it has a hero block", () => {
  same(page(HERO), page(HERO), "https://tothtamas.tt/contact/");
  differs(page(HERO), page(HERO, OG(HERO_URL) + PRELOAD(HERO_URL)), "https://tothtamas.tt/contact/");
  for (const url of ["https://tothtamas.tt/portfolio/alterego/speed-limit/", "https://tothtamas.tt/bio/i-love-su/"]) {
    same(page(HERO), page(HERO, OG(HERO_URL) + PRELOAD(HERO_URL)), url);
  }
});

test("the cache-buster is ignored inside an inline background image too", () => {
  same(
    page(`<div class="item" style="background-image: url(https://images.tothtamas.tt/a.jpg?ver=30112018);"></div>`),
    page(`<div class="item" style="background-image: url(https://images.tothtamas.tt/a.jpg?ver=27122026);"></div>`),
  );
  differs(
    page(`<div class="item" style="background-image: url(https://images.tothtamas.tt/a.jpg?ver=1);"></div>`),
    page(`<div class="item" style="background-image: url(https://images.tothtamas.tt/b.jpg?ver=1);"></div>`),
  );
});

test("near miss: pages that are not posts keep exactly the share image they have", () => {
  const generic = "https://tothtamas.tt/archive/phoTTo.org/images/toth-tamas-tt.jpg";
  same(page("<p>x</p>", OG(generic)), page("<p>x</p>", OG(generic)), "https://tothtamas.tt/");
  differs(page("<p>x</p>", OG(generic)), page("<p>x</p>"), "https://tothtamas.tt/");
  differs(page("<p>x</p>"), page("<p>x</p>", OG(generic)), "https://tothtamas.tt/weblog/");
});
