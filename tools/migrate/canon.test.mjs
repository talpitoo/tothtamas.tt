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

test("a space that appears or disappears next to an inline image differs", () => {
  differs(page(`<p><img src="/a.png" alt=""> <img src="/b.png" alt=""></p>`), page(`<p><img src="/a.png" alt=""><img src="/b.png" alt=""></p>`));
  differs(page(`<div><img src="/a.png" alt=""> <cite>x</cite></div>`), page(`<div><img src="/a.png" alt=""><cite>x</cite></div>`));
  same(page(`<p>\n  <img src="/a.png" alt="">\n</p>`), page(`<p><img src="/a.png" alt=""></p>`));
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

// --- allowed differences: post pages ------------------------------------------

test("allowed: the related-posts wrapper loses its plugin id and class", () => {
  const entry = `<div class="row"><div class="col-md-4"><a href="/weblog/x/"><img src="/x-large-square.jpg" class="img-responsive" alt="X"></a><a href="/weblog/x/">X</a></div></div>`;
  same(
    page(`<div class="related-posts"><div id="related-posts-MRP_all" class="related-posts-type"><h3>You may also like</h3>${entry}</div></div>`),
    page(`<div class="related-posts"><div><h3>You may also like</h3>${entry}</div></div>`),
  );
  differs(
    page(`<div class="related-posts"><div id="related-posts-MRP_all" class="related-posts-type"><h3>You may also like</h3>${entry}</div></div>`),
    page(`<div class="related-posts"><h3>You may also like</h3>${entry}</div>`),
  );
});

test("allowed: layout whitespace inside a related entry is ignored (the thumbnail is a block)", () => {
  const spaced = `<div class="related-posts"><div class='col-md-4'>\n  <a href="../x/">\n    <img src='/x-large-square.jpg' class='img-responsive' alt='X' />\n  </a>\n  <a href="../x/">X and Y</a>\n</div></div>`;
  const compact = `<div class="related-posts"><div class="col-md-4"><a href="/weblog/x/"><img src="/x-large-square.jpg" class="img-responsive" alt="X"></a><a href="/weblog/x/">X and Y</a></div></div>`;
  same(page(spaced), page(compact));
  differs(page(spaced), page(compact.replace("X and Y", "XandY")));
  differs(page(spaced), page(compact.replace(`alt="X"`, `alt="Y"`)));
});

const OLD_COMMENT = (hash, extraLi = "", inner = "") => `<ol class="commentlist">
  <li class="comment byuser comment-author-tt bypostauthor even thread-odd thread-alt depth-1${extraLi}" id="comment-7">
    <div id="div-comment-7" class="comment-body">
      <div class="comment-author vcard">
        <img alt='' src='https://0.gravatar.com/avatar/${hash}?default=http%3A%2F%2Ftothtamas.tt%2Fwp-content%2Fplugins%2Fmonsterid%2Fb6b.png&amp;s=90&amp;d=http%3A%2F%2F0.gravatar.com%2Favatar%2Fad5%3Fs%3D90&amp;r=X'
          class='avatar avatar-90 photo' height='90' width='90' /> <cite class="fn"><a href='https://talpitoo.com' rel='external nofollow' class='url'>tt</a></cite> <span class="says">says:</span> </div>

      <div class="comment-meta commentmetadata"><a href="#comment-7">
          2011/10/29 at 21:56</a> </div>

      <p>Thank you!</p>
${inner}
    </div>
  </li><!-- #comment-## -->
</ol>`;
const NEW_COMMENT = (img, liClass = "", after = "") => `<ol class="commentlist">
  <li${liClass} id="comment-7">
    <div class="comment-body">
      <div>
        ${img} <cite class="fn"><a href="https://talpitoo.com" rel="external nofollow" class="url">tt</a></cite> <span class="says">says:</span>
      </div>
      <div class="comment-meta"><a href="#comment-7">2011/10/29 at 21:56</a></div>
      <p>Thank you!</p>
    </div>${after}
  </li>
</ol>`;
const WORKING = "036a8f7063f868dedd838c55188971c1";
const BROKEN = "155f4d054fa59115a72fa780aed52eae";
const GRAVATAR = (hash) =>
  `<img alt="" src="https://www.gravatar.com/avatar/${hash}?s=90&amp;d=404" height="90" width="90" onerror="this.onerror=null;this.src='/images/avatar-fallback.svg'">`;
const LOCAL = `<img alt="" src="/images/avatar-fallback.svg" height="90" width="90">`;

test("allowed: a comment loses its WordPress classes and ids; a working Gravatar keeps loading, with a fallback", () => {
  same(page(OLD_COMMENT(WORKING)), page(NEW_COMMENT(GRAVATAR(WORKING))));
});

test("allowed: a commenter whose Gravatar is gone gets the local image", () => {
  same(page(OLD_COMMENT(BROKEN)), page(NEW_COMMENT(LOCAL)));
});

test("near miss: the wrong avatar differs", () => {
  differs(page(OLD_COMMENT(WORKING)), page(NEW_COMMENT(LOCAL)));
  differs(page(OLD_COMMENT(BROKEN)), page(NEW_COMMENT(GRAVATAR(BROKEN))));
  differs(page(OLD_COMMENT(WORKING)), page(NEW_COMMENT(GRAVATAR("3e099718415890a61942bf5623a04d88"))));
  differs(page(OLD_COMMENT(WORKING)), page(NEW_COMMENT(GRAVATAR(WORKING).replace("avatar-fallback.svg", "other.svg"))));
});

test("near miss: comment text, anchor, date, author link and the classes in use must stay", () => {
  const good = NEW_COMMENT(LOCAL);
  differs(page(OLD_COMMENT(BROKEN)), page(good.replace("Thank you!", "Thanks!")));
  differs(page(OLD_COMMENT(BROKEN)), page(good.replace(`id="comment-7"`, `id="comment-8"`)));
  differs(page(OLD_COMMENT(BROKEN)), page(good.replace("21:56", "21:57")));
  differs(page(OLD_COMMENT(BROKEN)), page(good.replace("https://talpitoo.com", "https://example.com")));
  differs(page(OLD_COMMENT(BROKEN)), page(good.replace(` class="comment-body"`, "")));
  differs(page(OLD_COMMENT(BROKEN)), page(good.replace(`<span class="says">says:</span>`, "")));
  differs(page(OLD_COMMENT(BROKEN, " parent")), page(good));
  same(page(OLD_COMMENT(BROKEN, " parent")), page(NEW_COMMENT(LOCAL, ` class="parent"`)));
});

test("allowed: replies written inside the comment body nest after it, like every other thread", () => {
  const reply = `<ul class="children"><li id="comment-8"><div class="comment-body"><p>Reply</p></div></li></ul>`;
  same(page(OLD_COMMENT(BROKEN, " parent", reply)), page(NEW_COMMENT(LOCAL, ` class="parent"`, reply)));
  differs(page(OLD_COMMENT(BROKEN, " parent", reply)), page(NEW_COMMENT(LOCAL, ` class="parent"`)));
});

const META = (inner) => page(`<div class="meta-info">\n ${inner}\n </div>`);

test("allowed (fix 10): one comment is '1 comment', and a post without comments shows only its date", () => {
  same(META(`March, 5, 2016 / <a href="#comments">1 comments</a>`), META(`March, 5, 2016 / <a href="#comments">1 comment</a>`));
  same(META(`March, 5, 2016 / <a href="../bye-bye/#comments">0 comments</a>`), META(`March, 5, 2016`));
  same(META(`March, 5, 2016 / <a href="bivouac/#comments">0 comments\n </a>`), META(`March, 5, 2016`));
});

test("near miss: any other change to the comment count or date differs", () => {
  differs(META(`March, 5, 2016 / <a href="#comments">2 comments</a>`), META(`March, 5, 2016 / <a href="#comments">3 comments</a>`));
  differs(META(`March, 5, 2016 / <a href="#comments">2 comments</a>`), META(`March, 5, 2016`));
  differs(META(`March, 5, 2016`), META(`March, 5, 2016 / <a href="#comments">1 comment</a>`));
  differs(META(`March, 5, 2016 / <a href="#comments">0 comments</a>`), META(`March, 6, 2016`));
});

test("allowed: a related link shows the target's title with its real punctuation", () => {
  const rel = (text) => page(`<div class="related-posts"><div><div class="col-md-4"><a href="/weblog/x/"><img src="/x.jpg" class="img-responsive" alt="X"></a><a href="/weblog/x/">${text}</a></div></div></div>`);
  same(rel("Children's photography"), rel("Children’s photography"));
  same(rel("This is what I do..."), rel("This is what I do…"));
  differs(rel("Children's photography"), rel("Childrens photography"));
  differs(rel("This is what I do..."), rel("This is what I do"));
  // only there: body text keeps whatever punctuation it has
  differs(page(`<p>It's...</p>`), page(`<p>It’s…</p>`));
});

// --- allowed differences: lists, sidebar, 404 ---------------------------------

const WEBLOG_URL = "https://tothtamas.tt/weblog/";
const ENTRY_OLD = `<div class="post-2233 post type-post status-publish format-standard has-post-thumbnail hentry category-weblog tag-featured"><h2><a href="bivouac/">Bivouac </a></h2></div>`;
const ENTRY_NEW = `<div class="post"><h2><a href="/weblog/bivouac/">Bivouac</a></h2></div>`;

test("allowed: a list entry keeps only the class the stylesheet uses", () => {
  same(page(ENTRY_OLD), page(ENTRY_NEW), WEBLOG_URL);
  same(page(ENTRY_OLD.replace("category-weblog", "category-alterego")), page(ENTRY_NEW), WEBLOG_URL);
  differs(page(ENTRY_OLD), page(ENTRY_NEW.replace(` class="post"`, "")), WEBLOG_URL);
  differs(page(ENTRY_OLD), page(ENTRY_NEW.replace("post", "post hentry")), WEBLOG_URL);
  // the 404 page's block is both a post and a blog-post, and stays both
  differs(page(`<div class="post blog-post"><p>x</p></div>`), page(`<div class="blog-post"><p>x</p></div>`));
});

test("allowed: the hidden infinite-scroll leftovers and the empty page navigation are gone", () => {
  same(
    page(`<div class="col-md-8 infinity-scroll-content" role="main">${ENTRY_OLD}<div id="infscr-loading" style="display: none;"><img alt="Loading..." src="https://images.tothtamas.tt/ajax-loader.gif" style="display: none;"><div style="opacity: 1;"><em>You've reached the first post.</em></div></div></div>`),
    page(`<div class="col-md-8" role="main">${ENTRY_NEW}</div>`),
    WEBLOG_URL,
  );
  same(page(`<div role="main">${ENTRY_OLD}<div class="blog_pagenavi">\n   </div></div>`), page(`<div role="main">${ENTRY_NEW}</div>`), WEBLOG_URL);
  // a page navigation with something in it would be a real loss
  differs(page(`<div role="main">${ENTRY_OLD}<div class="blog_pagenavi"><a href="page/2/">2</a></div></div>`), page(`<div role="main">${ENTRY_NEW}</div>`), WEBLOG_URL);
});

const SIDEBAR_AVATAR_OLD = (hash) =>
  `<div class="sidebar"><div class="section"><h3>Popular</h3></div><div class="section"><h3>Comments</h3><span class="pull-left"><img alt="" src="https://0.gravatar.com/avatar/${hash}?default=x&amp;s=90" class="avatar avatar-90 photo" width="90" height="90"></span></div></div>`;
const SIDEBAR_AVATAR_NEW = (img) => `<div class="sidebar"><div class="section"><h3>Popular</h3></div><div class="section"><h3>Comments</h3><span class="pull-left">${img}</span></div></div>`;

test("allowed: sidebar avatars are fixed the same way as comment avatars", () => {
  same(page(SIDEBAR_AVATAR_OLD(WORKING)), page(SIDEBAR_AVATAR_NEW(GRAVATAR(WORKING))), WEBLOG_URL);
  same(page(SIDEBAR_AVATAR_OLD(BROKEN)), page(SIDEBAR_AVATAR_NEW(LOCAL)), WEBLOG_URL);
  differs(page(SIDEBAR_AVATAR_OLD(BROKEN)), page(SIDEBAR_AVATAR_NEW(GRAVATAR(BROKEN))), WEBLOG_URL);
});

const POPULAR = (items, prefix) =>
  `<div class="sidebar"><div class="section"><h3>Popular</h3>${items
    .map((slug) => `<div class="media"><a href="${prefix}${slug}/" class="noborder pull-left"><img src="https://images.tothtamas.tt/${slug}-thumbnail.jpg" alt="${slug}"></a><div class="media-body"><a href="${prefix}${slug}/" title="${slug}">${slug} (3)</a></div></div>`)
    .join("")}</div><div class="section"><h3>Comments</h3><p>kept</p></div></div>`;
const WEBLOG_HTML = page(POPULAR(["tt", "metallica", "oath"], ""));

test("allowed (fix 9): bio and 404 show the weblog's Popular list", () => {
  const withWeblog = (pageUrl) => (oldHtml, newHtml) =>
    assert.deepEqual(canon(oldHtml, { pageUrl, side: "old", weblogHtml: WEBLOG_HTML }), canon(newHtml, { pageUrl, side: "new" }));
  withWeblog("https://tothtamas.tt/bio/")(page(POPULAR(["tt", "oath", "red-carpet"], "../weblog/")), page(POPULAR(["tt", "metallica", "oath"], "/weblog/")));
  withWeblog("https://tothtamas.tt/404.html")(
    page(POPULAR(["tt", "oath", "red-carpet"], "weblog/"), HEAD_404_OLD),
    page(POPULAR(["tt", "metallica", "oath"], "/weblog/"), HEAD_SHELL),
  );
  // the new page must show exactly the weblog's list
  assert.notDeepEqual(
    canon(page(POPULAR(["tt", "oath", "red-carpet"], "../weblog/")), { pageUrl: "https://tothtamas.tt/bio/", side: "old", weblogHtml: WEBLOG_HTML }),
    canon(page(POPULAR(["tt", "oath", "red-carpet"], "/weblog/")), { pageUrl: "https://tothtamas.tt/bio/", side: "new" }),
  );
  // and the weblog page itself is compared as it is
  assert.notDeepEqual(
    canon(page(POPULAR(["tt", "oath", "red-carpet"], "")), { pageUrl: WEBLOG_URL, side: "old", weblogHtml: WEBLOG_HTML }),
    canon(page(POPULAR(["tt", "metallica", "oath"], "/weblog/")), { pageUrl: WEBLOG_URL, side: "new" }),
  );
});

const HEAD_404_OLD = `<meta name="application-name" content="tothtamas.tt" /><meta name="msapplication-TileColor" content="#000000" />
  <meta name="msapplication-square70x70logo" content="images/tiny.png" />
  <link rel="apple-touch-icon" sizes="152x152" href="images/apple-touch-icon-152-precomposed.png">
  <link rel="icon" sizes="196x196" href="images/cover196x196.png" type="image/png">
  <link rel="shortcut icon" sizes="16x16" href="favicon.ico" /><meta name="author" content="@talpitoo">`;
const HEAD_SHELL = `<meta name="author" content="@talpitoo">
  <link rel="icon" href="/favicon.ico" sizes="32x32">
  <link rel="icon" href="/images/favicon-tt-black-bg.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/images/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400&display=swap" rel="stylesheet">`;

test("allowed (fix 11): the 404 page takes the shared head: the site's icons and web font instead of its dead icon links", () => {
  same(page("", HEAD_404_OLD), page("", HEAD_SHELL), "https://tothtamas.tt/404.html");
  differs(page("", HEAD_404_OLD), page("", HEAD_SHELL.replace(`<link rel="manifest" href="/site.webmanifest">`, "")), "https://tothtamas.tt/404.html");
  differs(page("", HEAD_404_OLD), page("", HEAD_SHELL.replace(`<meta name="author" content="@talpitoo">`, "")), "https://tothtamas.tt/404.html");
  // only the 404 page
  differs(page("", HEAD_404_OLD), page("", HEAD_SHELL), WEBLOG_URL);
});

test("scripts are compared as code: how they are laid out does not matter, what they say does", () => {
  same(
    page(`<script>\n  function gtag() { dataLayer.push(arguments); }\n  var ss = window\n    .document\n    .createElement("link");\n</script>`),
    page(`<script>function gtag(){dataLayer.push(arguments);} var ss = window.document.createElement("link");</script>`),
  );
  differs(page(`<script>gtag('config', 'G-G0L5KKYB5K');</script>`), page(`<script>gtag('config', 'G-OTHER');</script>`));
  differs(page(`<script>var ss = 1;</script>`), page(`<script>var s = 1;</script>`));
});

test("the order of selectors in an inline CSS rule does not matter", () => {
  same(page("", `<style>a:focus,a:hover{color:#c3c2c2}</style>`), page("", `<style>a:hover,a:focus{color:#c3c2c2}</style>`));
  differs(page("", `<style>a:focus,a:hover{color:#c3c2c2}</style>`), page("", `<style>a:hover{color:#c3c2c2}</style>`));
});

test("allowed: the weblog page's drifted copy of the inline CSS gives way to the one copy", () => {
  const drifted = `<style>@media screen and (max-width:979px){.navbar .nav{margin:0;padding:0 0 30px}.navbar .nav li a{height:auto;padding:10px 35px!important !important}}</style>`;
  const single = `<style>@media screen and (max-width:979px){.navbar .nav{margin:0;padding:0 0 30px 0}.navbar .nav li a{height:auto;padding:10px 35px!important}}</style>`;
  same(page("", drifted), page("", single), WEBLOG_URL);
  differs(page("", drifted), page("", single.replace("35px", "36px")), WEBLOG_URL);
  differs(page("", drifted), page("", single.replace("padding:0 0 30px 0", "padding:0 0 30px 5px")), WEBLOG_URL);
  // the new page may not carry the broken form
  differs(page("", single), page("", drifted), WEBLOG_URL);
});
