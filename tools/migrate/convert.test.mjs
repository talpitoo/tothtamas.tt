import { test } from "node:test";
import assert from "node:assert/strict";
import { convertBody, convertPost, yamlFrontMatter } from "./convert.mjs";

const WIDE = "https://images.tothtamas.tt/weblog/a/wide.jpg";
const TALL = "https://images.tothtamas.tt/weblog/a/tall.jpg";
const options = {
  pageUrl: "https://tothtamas.tt/weblog/a/",
  sizes: { [WIDE]: [1600, 1067], [TALL]: [1067, 1600] },
};

/** Convert one or more old body blocks; returns the Markdown and, per block, how it was kept. */
function conv(html) {
  const { markdown, blocks } = convertBody(html, options);
  return { markdown, kinds: blocks.map((b) => b.kind), reasons: blocks.map((b) => b.reason).filter(Boolean) };
}

test("a plain paragraph becomes a line of text, with entities as real characters", () => {
  const { markdown, kinds } = conv(`<p>There&#8217;s   no religion,\n            too&#8230; &amp; more.</p>`);
  assert.equal(markdown, "There’s no religion, too… & more.\n");
  assert.deepEqual(kinds, ["markdown"]);
});

test("a link loses its analytics handler and becomes a Markdown link", () => {
  const { markdown, kinds } = conv(
    `<p>See <a href="https://example.com/a" onmousedown="javascript: ga(&#039;send&#039;, &#039;pageview&#039;, &#039;/outgoing/x&#039;);">this page</a> ;).</p>`,
  );
  assert.equal(markdown, "See [this page](https://example.com/a) ;).\n");
  assert.deepEqual(kinds, ["markdown"]);
});

test("a link with a title keeps it; an internal link keeps its address as typed", () => {
  assert.equal(conv(`<p><a href="../red-carpet/" title="Red carpet">Red carpet</a></p>`).markdown, `[Red carpet](../red-carpet/ "Red carpet")\n`);
});

test("a tooltip link that goes nowhere stays an HTML tag inside the Markdown line", () => {
  const { markdown, kinds } = conv(`<p>collecting <a href="javascript:" title="Nick Cave &amp; Kylie">wild roses</a>.</p>`);
  assert.equal(markdown, `collecting <a href="javascript:" title="Nick Cave &amp; Kylie">wild roses</a>.\n`);
  assert.deepEqual(kinds, ["markdown"]);
});

test("emphasis, line breaks and other inline tags", () => {
  assert.equal(conv(`<p>An <em>old</em> and <strong>bold</strong> idea.</p>`).markdown, "An *old* and **bold** idea.\n");
  assert.equal(conv(`<p>First line<br />\n   second line</p>`).markdown, "First line\\\nsecond line\n");
  assert.equal(
    conv(`<p>Press <span style="text-decoration: underline;">delete</span> <del datetime="2013-03-07T18:58:36+00:00">now</del>.</p>`).markdown,
    `Press <span style="text-decoration: underline;">delete</span> <del datetime="2013-03-07T18:58:36+00:00">now</del>.\n`,
  );
});

test("characters that Markdown would read as markup are escaped", () => {
  const { markdown, kinds } = conv(`<p>2 * 3 * 4, snake_case, _ _ _, [brackets], a &lt;tag&gt; and C:\\dir</p>`);
  assert.deepEqual(kinds, ["markdown"]);
  assert.equal(markdown, "2 \\* 3 \\* 4, snake_case, \\_ \\_ \\_, \\[brackets], a &lt;tag> and C:\\\\dir\n");
});

test("a photo paragraph becomes a photo line", () => {
  const { markdown, kinds } = conv(`<p><img class="img-responsive" src="${WIDE}" alt='Bivouac' width="1600" height="1067" /></p>`);
  assert.equal(markdown, `![Bivouac](${WIDE})\n`);
  assert.deepEqual(kinds, ["markdown"]);
});

test("a portrait photo becomes the same kind of line; the build marks it vertical", () => {
  const { markdown, kinds } = conv(`<p><img class="img-responsive img-vertical" src="${TALL}" alt="Bivouac" /></p>`);
  assert.equal(markdown, `![Bivouac](${TALL})\n`);
  assert.deepEqual(kinds, ["markdown"]);
});

test("a photo whose vertical marking and real shape disagree stays as it is typed", () => {
  const marked = conv(`<p><img class="img-responsive img-vertical" src="${WIDE}" alt="x" /></p>`);
  assert.equal(marked.markdown, `<p><img class="img-responsive img-vertical" src="${WIDE}" alt="x"></p>\n`);
  assert.deepEqual(marked.kinds, ["html"]);
  const unmarked = conv(`<p><img class="img-responsive" src="${TALL}" alt="x" /></p>`);
  assert.equal(unmarked.markdown, `<p><img class="img-responsive" src="${TALL}" alt="x"></p>\n`);
  assert.deepEqual(unmarked.kinds, ["html"]);
});

test("a photo whose size is unknown stays as it is typed", () => {
  const { markdown, kinds } = conv(`<p><img class="img-responsive" src="https://images.tothtamas.tt/unknown.jpg" alt="x" /></p>`);
  assert.equal(markdown, `<p><img class="img-responsive" src="https://images.tothtamas.tt/unknown.jpg" alt="x"></p>\n`);
  assert.deepEqual(kinds, ["html"]);
});

test("a photo with a title stays HTML", () => {
  const { markdown, kinds, reasons } = conv(`<p><img class="img-responsive img-vertical" src="${TALL}" alt="Szabadka" title="Subotica" /></p>`);
  assert.equal(markdown, `<p><img class="img-responsive img-vertical" src="${TALL}" alt="Szabadka" title="Subotica"></p>\n`);
  assert.deepEqual(kinds, ["html"]);
  assert.match(reasons[0], /title/);
});

test("a photo with a line of text under it keeps both, as a photo line with a line break", () => {
  const { markdown, kinds } = conv(`<p><img class="img-responsive" src="${WIDE}" alt="Indians" /><br />\n  The chief &amp; his horse</p>`);
  assert.equal(markdown, `![Indians](${WIDE})\\\nThe chief & his horse\n`);
  assert.deepEqual(kinds, ["markdown"]);
});

test("a paragraph of dialogue lines stays HTML", () => {
  const { markdown, kinds } = conv(`<p>- Where to?<br />\n   - Back to 1982.<br />\n   - Buckle up.</p>`);
  assert.equal(markdown, `<p>- Where to?<br>\n- Back to 1982.<br>\n- Buckle up.</p>\n`);
  assert.deepEqual(kinds, ["html"]);
});

test("a blockquote becomes a Markdown quote", () => {
  const { markdown, kinds } = conv(`<blockquote>\n  <p>You may say that I&#8217;m a dreamer<br />\n    but I&#8217;m not the only one</p>\n  <p>Imagine.</p>\n</blockquote>`);
  assert.equal(markdown, "> You may say that I’m a dreamer\\\n> but I’m not the only one\n>\n> Imagine.\n");
  assert.deepEqual(kinds, ["markdown"]);
});

test("a plain list becomes a Markdown list", () => {
  const { markdown, kinds } = conv(`<ul>\n<li>new <a href="https://example.com/">logo</a></li>\n<li>new photos</li>\n</ul>`);
  assert.equal(markdown, "- new [logo](https://example.com/)\n- new photos\n");
  assert.deepEqual(kinds, ["markdown"]);
});

test("a video embed stays HTML, with no blank line inside it", () => {
  const { markdown, kinds } = conv(
    `<div class="embed-responsive embed-responsive-4by3">\n\n    <iframe width="750" height="509" src="//www.youtube.com/embed/abc?rel=0" class="embed-responsive-item" allowfullscreen></iframe>\n\n</div>`,
  );
  assert.equal(
    markdown,
    `<div class="embed-responsive embed-responsive-4by3">\n<iframe width="750" height="509" src="//www.youtube.com/embed/abc?rel=0" class="embed-responsive-item" allowfullscreen></iframe>\n</div>\n`,
  );
  assert.deepEqual(kinds, ["html"]);
});

test("a caption stays HTML, without its analytics handler", () => {
  const { markdown, kinds } = conv(`<p class="caption">&copy; <a href="https://example.com/" onClick="javascript: _gaq.push([&#039;_trackPageview&#039;, &#039;/outgoing/x&#039;]);">Višnja</a> 🍒</p>`);
  assert.equal(markdown, `<p class="caption">© <a href="https://example.com/">Višnja</a> 🍒</p>\n`);
  assert.deepEqual(kinds, ["html"]);
});

test("a styled paragraph and a stray line break stay HTML", () => {
  const { markdown, kinds } = conv(`<p style="font-size: 18px;">𝓣𝓱𝓮 𝓔𝓷𝓭</p>\n<br>\n<br />\n<p>After.</p>`);
  assert.equal(markdown, `<p style="font-size: 18px;">𝓣𝓱𝓮 𝓔𝓷𝓭</p>\n\n<br>\n\n<br>\n\nAfter.\n`);
  assert.deepEqual(kinds, ["html", "html", "html", "markdown"]);
});

test("blocks are separated by one blank line", () => {
  const { markdown } = conv(`<p>One.</p>\n\n\n<p><img class="img-responsive" src="${WIDE}" alt="a" /></p>\n<p class="caption">Two</p>`);
  assert.equal(markdown, `One.\n\n![a](${WIDE})\n\n<p class="caption">Two</p>\n`);
});

// --- whole post --------------------------------------------------------------

const OLD_POST = `<!DOCTYPE html><html lang="en"><head><title>
    Snow &amp; "pride" | Tóth Tamás Photography </title></head>
<body class="single single-post single-format-standard">
  <div class="container single"><div class="row"><div class="col-md-8">
    <div class="blog-post">
      <h1>
        Snow &amp; "pride" </h1>
      <div class="meta-info">
        March, 5, 2016 / <a href="#comments">3 comments</a>
      </div>
      <div class="post-thumbnail">
        <img src='${WIDE}?ver=30112018' class='img-responsive' alt='Snow pride' /></a>
        <p class='caption'>&copy; <a href="https://example.com/" onClick="javascript: _gaq.push([&#039;x&#039;]);">Jack</a></p>
      </div>
      <p>First words.</p>
      <p><img class="img-responsive" src="${WIDE}" alt="Snow pride" /></p>
    </div>
    <div class="related-posts">
      <div id="related-posts-MRP_all" class="related-posts-type">
        <h3>You may also like</h3>
        <div class='row'>
          <div class='col-md-4'><a href="../changelog/"><img src='https://images.tothtamas.tt/weblog/changelog/c-large-square.jpg' class='img-responsive' alt='Changelog' /></a></a><a href="../changelog/">Changelog</a></div>
          <div class='col-md-4'><a href="../../portfolio/alterego/speed-limit/"><img src='https://images.tothtamas.tt/s-large-square.jpg' class='img-responsive' alt='Speed limit' /></a></a><a href="../../portfolio/alterego/speed-limit/">Speed limit</a></div>
          <div class='col-md-4'><a href="https://tothtamas.tt/bio/i-love-su/"><img src='https://images.tothtamas.tt/bio/i-love-su-large-square.jpg' class='img-responsive' alt='I ♥ SU' /></a></a><a href="https://tothtamas.tt/bio/i-love-su/">I ♥ SU</a></div>
        </div>
      </div>
    </div>
    <div class="sidebar-comments" id="comments">
      <h3>3 Responses to &#8220;Snow &amp; "pride"&#8221;</h3>
      <ol class="commentlist">
        <li class="comment even thread-even depth-1 parent" id="comment-2">
          <div id="div-comment-2" class="comment-body">
            <div class="comment-author vcard">
              <img alt='' src='https://0.gravatar.com/avatar/428a15e966475fba55193871ec0b4719?default=http%3A%2F%2Ftothtamas.tt%2Fwp-content%2Fplugins%2Fmonsterid%2Fc456a1bb42a75d6.png&amp;s=90&amp;r=X' class='avatar avatar-90 photo' height='90' width='90' /> <cite class="fn"><a href='https://www.mwave.irq.hu/index.php?modul=blog&#038;blogolokod=9' rel='external nofollow' class='url'>Hajna</a></cite> <span class="says">says:</span>
            </div>
            <div class="comment-meta commentmetadata"><a href="#comment-2">
                2011/10/23 at 21:24</a> </div>
            <p>ezjó!<br />
              olyan igazi fotós web</p>
            <p>(amaz olyan barkács)</p>
          </div>
          <ul class="children">
            <li class="comment byuser comment-author-tt bypostauthor odd alt depth-2" id="comment-3">
              <div id="div-comment-3" class="comment-body">
                <div class="comment-author vcard">
                  <img alt='' src='https://0.gravatar.com/avatar/036a8f7063f868dedd838c55188971c1?default=x&amp;s=90' class='avatar avatar-90 photo' height='90' width='90' /> <cite class="fn"><a href='https://talpitoo.com' rel='external nofollow' class='url'>tt</a></cite> <span class="says">says:</span> </div>
                <div class="comment-meta commentmetadata"><a href="#comment-3">
                    2011/10/23 at 21:52</a> </div>
                <p>igen&#8230; :)</p>
              </div>
            </li><!-- #comment-## -->
          </ul><!-- .children -->
        </li><!-- #comment-## -->
        <li class="comment even thread-odd thread-alt depth-1" id="comment-5">
          <div id="div-comment-5" class="comment-body">
            <div class="comment-author vcard">
              <img alt='' src='https://1.gravatar.com/avatar/155f4d054fa59115a72fa780aed52eae?default=x&amp;s=90' class='avatar avatar-90 photo' height='90' width='90' /> <cite class="fn">joe</cite> <span class="says">says:</span> </div>
            <div class="comment-meta commentmetadata"><a href="#comment-5">
                2011/10/25 at 20:54</a> </div>
            <p>Unclosed paragraph, reply nested inside the body
            <ul class="children">
              <li class="comment odd alt depth-2" id="comment-6">
                <div id="div-comment-6" class="comment-body">
                  <div class="comment-author vcard"><img alt='' src='https://1.gravatar.com/avatar/ffff?s=90' class='avatar avatar-90 photo' height='90' width='90' /> <cite class="fn">ann</cite> <span class="says">says:</span> </div>
                  <div class="comment-meta commentmetadata"><a href="#comment-6">2011/10/26 at 08:00</a> </div>
                  <p>Reply.</p>
                </div>
              </li>
            </ul>
        </li>
      </ol>
    </div>
  </div></div></div>
</body></html>`;

const postOptions = {
  path: "weblog/snow-pride",
  sizes: options.sizes,
  excerpt: "First words…",
  workingGravatars: new Set(["428a15e966475fba55193871ec0b4719", "036a8f7063f868dedd838c55188971c1"]),
};

test("a post page gives its front matter", () => {
  const { data } = convertPost(OLD_POST, postOptions);
  assert.deepEqual(data, {
    title: `Snow & "pride"`,
    date: "2016-03-05",
    hero: WIDE,
    heroCaption: `© <a href="https://example.com/">Jack</a>`,
    plainTitle: "Snow pride",
    excerpt: "First words…",
    related: ["weblog/changelog", "portfolio/alterego/speed-limit", "bio/i-love-su"],
  });
});

test("a post page gives its body without the title, date and hero", () => {
  const { body, report } = convertPost(OLD_POST, postOptions);
  assert.equal(body, `First words.\n\n![Snow pride](${WIDE})\n`);
  assert.equal(report.wholeBodyFallback, false);
});

test("a post page gives its comments, replies nested, avatars only where the Gravatar works", () => {
  const { comments } = convertPost(OLD_POST, postOptions);
  assert.deepEqual(comments, [
    {
      id: 2,
      author: "Hajna",
      url: "https://www.mwave.irq.hu/index.php?modul=blog&blogolokod=9",
      date: "2011/10/23 at 21:24",
      gravatar: "428a15e966475fba55193871ec0b4719",
      html: "<p>ezjó!<br>\nolyan igazi fotós web</p>\n<p>(amaz olyan barkács)</p>",
      replies: [
        {
          id: 3,
          author: "tt",
          url: "https://talpitoo.com",
          date: "2011/10/23 at 21:52",
          gravatar: "036a8f7063f868dedd838c55188971c1",
          html: "<p>igen… :)</p>",
        },
      ],
    },
    {
      id: 5,
      author: "joe",
      date: "2011/10/25 at 20:54",
      html: "<p>Unclosed paragraph, reply nested inside the body</p>",
      replies: [{ id: 6, author: "ann", date: "2011/10/26 at 08:00", html: "<p>Reply.</p>" }],
    },
  ]);
});

test("a post without related posts or comments has neither", () => {
  const bare = OLD_POST.replace(/<div class="related-posts">[\s\S]*?<div class="sidebar-comments"/, '<div class="sidebar-comments"').replace(/<div class="sidebar-comments"[\s\S]*<\/ol>\s*<\/div>/, "");
  const { data, comments } = convertPost(bare, postOptions);
  assert.equal("related" in data, false);
  assert.equal(comments, null);
});

test("front matter is written so that any title survives YAML", () => {
  const text = yamlFrontMatter({
    title: `.tt: "quoted" & #hash`,
    date: "2011-10-23",
    hero: WIDE,
    excerpt: "It’s – fine…",
    related: ["weblog/changelog"],
    order: 2,
  });
  assert.equal(
    text,
    `---\ntitle: ".tt: \\"quoted\\" & #hash"\ndate: 2011-10-23\nhero: ${WIDE}\nexcerpt: "It’s – fine…"\nrelated:\n  - weblog/changelog\norder: 2\n---\n`,
  );
});

test("a post whose list entry is marked nofollow keeps that as a field", () => {
  const { data } = convertPost(OLD_POST, { ...postOptions, nofollow: true });
  assert.equal(data.nofollow, true);
  assert.equal("nofollow" in convertPost(OLD_POST, postOptions).data, false);
  assert.match(yamlFrontMatter(data), /\nnofollow: true\n---\n$/);
});
