// Temporary migration tooling. Removed once the result is accepted.
//
// canon(html, { pageUrl, side }) turns a page into a list of lines, one per tag or text
// run, in a form where two pages that a browser would show the same way give the same
// lines: links resolved, the cache-buster stripped, attributes and classes sorted,
// comments dropped, layout whitespace collapsed.
//
// With side "old" it first applies the differences the design allows (its Cleanup lists
// and Fixes), and only those. Anything else that differs shows up in the comparison.

import * as cheerio from "cheerio";

const SITE = "https://tothtamas.tt/";

const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
const INLINE = new Set(
  "a abbr b bdi bdo button cite code del dfn em font i img ins kbd label mark q s samp small span strong sub sup time u var".split(" "),
);
const URL_ATTRS = new Set(["href", "src", "action", "poster"]);

// ---------------------------------------------------------------------------
// Allowed differences, applied to the old page only
// ---------------------------------------------------------------------------

// Classes and ids that no stylesheet rule and no script refers to (design: Cleanup).
// The six commenters whose Gravatar still loads (checked against gravatar.com on 2026-12-27).
export const WORKING_GRAVATARS = new Set([
  "036a8f7063f868dedd838c55188971c1",
  "3e099718415890a61942bf5623a04d88",
  "428a15e966475fba55193871ec0b4719",
  "b692b68866808b402bdb7e89437a8f7f",
  "e424ad912a3d96fc5d622db9c43b86e5",
  "e7093e50c34069824d5f2f2e365ec595",
]);
const AVATAR_FALLBACK = "/images/avatar-fallback.svg";

const DEAD = [
  {
    where: "body",
    classes: [
      "home", "blog", "archive", "category", "category-1", "single", "single-post",
      "single-format-standard", "error404", "page", "page-id-36", "page-template",
      "page-template-contact-php",
    ],
  },
  { where: ".container", classes: ["single", "bio"] },
  { where: ".navbar-nav li", classes: [/^menu-item/], ids: [/^menu-item-\d+$/] },
  { where: ".related-posts > div", classes: ["related-posts-type"], ids: ["related-posts-MRP_all"] },
  {
    where: ".commentlist li",
    classes: ["comment", /^depth-\d+$/, "even", "odd", "alt", /^thread-/, "byuser", "comment-author-tt", "bypostauthor"],
  },
  { where: ".commentlist .comment-body", ids: [/^div-comment-\d+$/] },
  { where: ".commentlist .comment-author", classes: ["comment-author", "vcard"] },
  { where: ".commentlist .comment-meta", classes: ["commentmetadata"] },
  { where: ".commentlist img, .sidebar img", classes: ["avatar", "avatar-90", "photo"] },
  {
    // list entries; "category-weblog" matters on <body> only (.category-weblog .post), not on the entry itself
    where: "div.post",
    classes: [
      /^post-\d+$/, "type-post", "status-publish", "format-standard", "hentry", "has-post-thumbnail",
      "category-alterego", "category-weblog", "tag-featured",
    ],
  },
  { where: '[role="main"]', classes: ["infinity-scroll-content"] },
];

// Fix 11: what the shared head has where the old 404 page had its dead icon links.
const SHELL_ICONS_AND_FONT = `
  <link rel="icon" href="/favicon.ico" sizes="32x32">
  <link rel="icon" href="/images/favicon-tt-black-bg.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/images/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@300;400&display=swap" rel="stylesheet">`;

// Inline CSS rules for things that appear on no page (design: Cleanup, CSS).
const DEAD_INLINE_SELECTOR = /\.bloginfo-description|\.simplesocialbuttons?\b|\.ssb-button-/;

const matches = (list, value) => list.some((m) => (m instanceof RegExp ? m.test(value) : m === value));

/** Posts are the pages one level below /weblog/ and /portfolio/alterego/, plus /bio/i-love-su/. */
export function isPost(pageUrl) {
  return /^\/(weblog\/[^/]+|portfolio\/alterego\/[^/]+|bio\/i-love-su)\/$/.test(new URL(pageUrl).pathname);
}

function applyAllowed($, ctx) {
  // Analytics: the Universal Analytics snippet and its click handlers.
  $("script").each((_, el) => {
    const text = $(el).text();
    if (text.includes("GoogleAnalyticsObject") || /\b_gaq\b/.test(text)) $(el).remove();
  });
  for (const attr of ["onmousedown", "onclick"]) {
    $(`[${attr}]`).each((_, el) => {
      const value = $(el).attr(attr);
      // the doubled `onmousedown onmousedown="ga(…)"` parses as one empty attribute
      if (value.trim() === "" || /\bga\(|\b_gaq\b/.test(value)) $(el).removeAttr(attr);
    });
  }

  const pathname = new URL(ctx.pageUrl).pathname;

  // The hidden infinite-scroll block, and the page navigation when it is empty.
  $("#infscr-loading").remove();
  $(".blog_pagenavi").each((_, el) => {
    if ($(el).children().length === 0 && $(el).text().trim() === "") $(el).remove();
  });

  // Fix 9: bio and 404 show the weblog's "Popular" list (theirs had drifted apart).
  if ((pathname === "/bio/" || pathname === "/404.html") && ctx.weblogHtml) {
    const weblog = cheerio.load(ctx.weblogHtml, { scriptingEnabled: false });
    const popular = weblog(".sidebar .section").first();
    popular.find("[href], [src]").each((_, el) => {
      for (const attr of ["href", "src"]) {
        const value = weblog(el).attr(attr);
        if (value !== undefined) weblog(el).attr(attr, new URL(value, `${SITE}weblog/`).href);
      }
    });
    $(".sidebar .section").first().replaceWith(weblog.html(popular));
  }

  // Fix 11: the 404 page takes the shared head.
  if (pathname === "/404.html") {
    $('head meta[name="application-name"], head meta[name^="msapplication-"]').remove();
    $('head link[rel="apple-touch-icon"], head link[rel="icon"], head link[rel="shortcut icon"]').remove();
    $("head").append(SHELL_ICONS_AND_FONT);
  }

  // Dead classes and ids.
  for (const { where, classes = [], ids = [] } of DEAD) {
    $(where).each((_, el) => {
      const kept = ($(el).attr("class") ?? "").split(/\s+/).filter((c) => c && !matches(classes, c));
      if ($(el).attr("class") !== undefined) $(el).attr("class", kept.join(" "));
      const id = $(el).attr("id");
      if (id !== undefined && matches(ids, id)) $(el).removeAttr("id");
    });
  }

  // Related posts: the thumbnail is a block, so whitespace around it and the title link never shows.
  $(".related-posts .col-md-4")
    .find("*")
    .addBack()
    .contents()
    .each((_, node) => {
      if (node.type === "text" && node.data.trim() === "") $(node).remove();
    });

  // Three related links were typed with a straight apostrophe or three dots where the
  // target's title has the typographic ones. They now show the title as it is.
  $(".related-posts .col-md-4 a").each((_, a) => {
    for (const node of a.children) {
      if (node.type === "text") node.data = node.data.replace(/'/g, "’").replace(/\.\.\./g, "…");
    }
  });

  // Avatars: a Gravatar that still loads keeps loading, with the local image as its fallback;
  // the others, whose MonsterID fallback is gone, show the local image.
  $(".commentlist img, .sidebar img").each((_, el) => {
    const hash = /gravatar\.com\/avatar\/([0-9a-f]+)/.exec($(el).attr("src") ?? "")?.[1];
    if (!hash) return;
    if (WORKING_GRAVATARS.has(hash)) {
      $(el).attr("src", `https://www.gravatar.com/avatar/${hash}?s=90&d=404`);
      $(el).attr("onerror", `this.onerror=null;this.src='${AVATAR_FALLBACK}'`);
    } else {
      $(el).attr("src", AVATAR_FALLBACK);
    }
  });

  // Two threads have their replies inside the comment body (a missing </div>); they nest like the rest.
  $(".commentlist .comment-body > ul.children").each((_, ul) => {
    $(ul).parent().after(ul);
  });

  // Fix 10: "1 comments" reads "1 comment"; a post without comments shows only its date.
  $(".meta-info a").each((_, a) => {
    const text = $(a).text().replace(/\s+/g, " ").trim();
    if (text === "1 comments") $(a).text("1 comment");
    if (text === "0 comments") {
      const before = a.prev;
      if (before?.type === "text") before.data = before.data.replace(/\s*\/\s*$/, "");
      $(a).remove();
    }
  });

  // Fix 4: the favicon.
  $('link[rel="icon"][href="/images/favicon.ico"]').attr("href", "/favicon.ico");

  // Fix 3: the no-JavaScript stylesheet path, one level short on post pages.
  $('noscript link[rel="stylesheet"]').each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (/(^|\/)css\/minify\.css(\?|$)/.test(href)) $(el).attr("href", "/css/minify.css");
  });

  // Fix 7 and 8: every post has its hero as share image and as preload.
  const hero = $(".blog-post .post-thumbnail img").first().attr("src");
  if (hero && isPost(ctx.pageUrl)) {
    $('meta[property="og:image"]').remove();
    $('link[rel="preload"][as="image"]').remove();
    $("head").append(`<meta property="og:image" content="${hero}">`);
    $("head").append(`<link rel="preload" href="${hero}" as="image">`);
  }
}

// ---------------------------------------------------------------------------
// Normalising, both sides
// ---------------------------------------------------------------------------

function resolve(url, base) {
  const value = url.trim();
  if (value === "" || /^(javascript:|mailto:|tel:|data:)/i.test(value)) return value;
  let resolved;
  try {
    resolved = new URL(value, base);
  } catch {
    return value;
  }
  resolved.searchParams.delete("ver");
  return resolved.href;
}

function attributes($, el, ctx) {
  const attrs = { ...el.attribs };
  if ("class" in attrs) {
    const classes = [...new Set(attrs.class.split(/\s+/).filter(Boolean))].sort();
    if (classes.length) attrs.class = classes.join(" ");
    else delete attrs.class;
  }
  for (const name of Object.keys(attrs)) {
    if (URL_ATTRS.has(name)) attrs[name] = resolve(attrs[name], ctx.pageUrl);
  }
  if (el.name === "meta" && /^og:image$/.test(attrs.property ?? "")) {
    attrs.content = resolve(attrs.content ?? "", ctx.pageUrl);
  }
  if (el.name === "img" && /(^| )img-responsive( |$)/.test(attrs.class ?? "")) {
    delete attrs.width; // fix 2: every photo gains its real size
    delete attrs.height;
  }
  if ("style" in attrs) {
    attrs.style = attrs.style
      .replace(/\s+/g, " ")
      .trim()
      .replace(/;$/, "")
      .replace(/url\(([^)]+)\)/g, (_, url) => `url(${resolve(url, ctx.pageUrl)})`);
  }
  return Object.keys(attrs)
    .sort()
    .map((name) => ` ${name}=${JSON.stringify(attrs[name])}`)
    .join("");
}

function scriptText(text, ctx) {
  return text
    .replace(/[ \t\n\r\f]+/g, " ")
    .replace(/ ?([(){};,.=]) ?/g, "$1") // layout around punctuation is not code
    .replace(/(ss\.href=)/, "ss.href = ")
    .trim()
    .replace(/(ss\.href = ")([^"]+)(")/, (_, a, url, b) => a + resolve(url, ctx.pageUrl) + b);
}

/** Minified CSS to one line per rule. Understands rules and one level of at-rule nesting or more. */
export function cssLines(css, ctx) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  let i = 0;

  const readUntil = (stops) => {
    const start = i;
    let quote = null;
    for (; i < text.length; i++) {
      const ch = text[i];
      if (quote) {
        if (ch === "\\") i++;
        else if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") quote = ch;
      else if (stops.includes(ch)) break;
    }
    return text.slice(start, i);
  };

  const tidy = (s) => s.replace(/[ \t\n\r\f]+/g, " ").trim();
  const fixUrls = (value) =>
    value.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, q, url) => {
      // Fix 5: old pages address these relative to the page; they are meant from the root.
      const base = ctx.side === "old" && !/^([a-z]+:|\/)/i.test(url) ? SITE : ctx.pageUrl;
      return `url(${resolve(url, base)})`;
    });

  const block = () => {
    const lines = [];
    while (i < text.length) {
      const prelude = tidy(readUntil("{}"));
      if (i >= text.length || text[i] === "}") {
        if (prelude) lines.push(`?? ${prelude}`); // stray text: keep it visible
        i++;
        break;
      }
      i++; // {
      if (prelude.startsWith("@") && !/^@(font-face|page)\b/.test(prelude)) {
        const inner = block();
        if (inner.length) lines.push(`${prelude}{`, ...inner.map((l) => `  ${l}`), "}");
        continue;
      }
      const body = readUntil("}");
      i++; // }
      let selectors = prelude.split(",").map((s) => tidy(s).replace(/\s*([>+~])\s*/g, "$1"));
      if (ctx.side === "old") selectors = selectors.filter((s) => !DEAD_INLINE_SELECTOR.test(s));
      if (selectors.length === 0) continue;
      selectors.sort(); // the order within a selector list changes nothing
      const declarations = body
        .split(";")
        .map((d) => tidy(d).replace(/^([-\w]+)\s*:\s*/, "$1:"))
        .filter(Boolean)
        .map(fixUrls)
        .map((d) =>
          // The weblog page's copy had drifted from the others: a doubled !important (which
          // voids the declaration until the stylesheet loads) and a three-value padding.
          ctx.side === "old" ? d.replace(/!important !important$/, "!important").replace(/^padding:0 0 30px$/, "padding:0 0 30px 0") : d,
        );
      lines.push(`${selectors.join(",")}{${declarations.join(";")}}`);
    }
    return lines;
  };

  return block();
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

function tokens($, node, ctx, out = []) {
  for (const child of node.children ?? []) {
    if (child.type === "text") {
      out.push({ kind: "text", value: child.data });
    } else if (child.type === "script") {
      out.push({ kind: "block", value: `<script${attributes($, child, ctx)}>` });
      const text = scriptText($(child).text(), ctx);
      if (text) out.push({ kind: "block", value: `  ${text}` });
      out.push({ kind: "block", value: "</script>" });
    } else if (child.type === "style") {
      out.push({ kind: "block", value: `<style${attributes($, child, ctx)}>` });
      for (const line of cssLines($(child).text(), ctx)) out.push({ kind: "block", value: `  ${line}` });
      out.push({ kind: "block", value: "</style>" });
    } else if (child.type === "tag") {
      const kind = INLINE.has(child.name) ? "inline" : "block";
      out.push({ kind, value: `<${child.name}${attributes($, child, ctx)}>` });
      if (!VOID.has(child.name)) {
        tokens($, child, ctx, out);
        out.push({ kind, value: `</${child.name}>` });
      }
    }
    // comments and the doctype are skipped
  }
  return out;
}

/** Collapse whitespace the way inline layout does: runs become one space, none at the edges of a block. */
function lines(tokenList) {
  const out = [];
  let atStart = true;
  let lastSpace = false;

  const trimBack = () => {
    for (let k = out.length - 1; k >= 0; k--) {
      const entry = out[k];
      if (entry.kind === "block" || entry.value.startsWith("<img")) break;
      if (entry.kind !== "text") continue;
      entry.value = entry.value.replace(/ +$/, "");
      if (entry.value !== "") break;
      out.splice(k, 1);
    }
  };

  for (const token of tokenList) {
    if (token.kind === "text") {
      let value = token.value.replace(/[ \t\n\r\f]+/g, " ");
      if (atStart || lastSpace) value = value.replace(/^ /, "");
      if (value === "") continue;
      const previous = out[out.length - 1];
      if (previous?.kind === "text") previous.value += value;
      else out.push({ kind: "text", value });
      lastSpace = value.endsWith(" ");
      atStart = false;
    } else if (token.kind === "block") {
      trimBack();
      out.push({ ...token });
      atStart = true;
      lastSpace = false;
    } else {
      out.push({ ...token });
      if (token.value.startsWith("<img")) {
        // an inline image is content: a space after it shows
        atStart = false;
        lastSpace = false;
      }
    }
  }
  trimBack();
  return out.map((entry) => (entry.kind === "text" ? JSON.stringify(entry.value) : entry.value));
}

/**
 * @param {string} html
 * @param {{ pageUrl: string, side: "old" | "new" }} ctx
 * @returns {string[]}
 */
export function canon(html, ctx) {
  const $ = cheerio.load(html, { scriptingEnabled: false });
  if (ctx.side === "old") applyAllowed($, ctx);

  const head = $("head").get(0);
  const body = $("body").get(0);

  // Order inside the head does not change what a visitor gets, so compare it as a set.
  const headUnits = [];
  for (const child of head?.children ?? []) {
    if (child.type === "text" || child.type === "comment") continue;
    const unit = lines(tokens($, { children: [child] }, ctx));
    if (child.name === "title") {
      headUnits.push(`<title>${JSON.stringify($(child).text().replace(/\s+/g, " ").trim())}`);
    } else {
      headUnits.push(unit.join(" "));
    }
  }
  headUnits.sort();

  return [
    `<html${attributes($, $("html").get(0), ctx)}>`,
    ...headUnits.map((unit) => `head: ${unit}`),
    `<body${attributes($, body, ctx)}>`,
    ...lines(tokens($, body, ctx)),
  ];
}
