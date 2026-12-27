// Temporary migration tooling. Removed once the result is accepted.
//
//   node tools/migrate/convert.mjs <baseline-dir> [repo-dir]
//
// Reads the 88 old post pages and writes, for each: src/<path>.md (front matter and
// body) and, when it has comments, src/<path>.11tydata.json. Also fills photo-sizes.json.
//
// A block of an old body becomes Markdown only when rendering that Markdown gives the
// same result as the old HTML (checked with canon). Every other block stays HTML.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import * as cheerio from "cheerio";
import { canon, WORKING_GRAVATARS } from "./canon.mjs";
import { installPhotoRule } from "../../lib/photo-rule.js";
import { fetchPhotoSizes, readPhotoSizes, writePhotoSizes, collectPhotoUrls, stripQuery } from "../photo-sizes.mjs";

const require = createRequire(import.meta.resolve("@11ty/eleventy"));
const markdownIt = require("markdown-it");

const SITE = "https://tothtamas.tt/";
const MONTHS = "January February March April May June July August September October November December".split(" ");
const LIVE_BODY_CLASSES = ["category-weblog", "category-bio", "category-3", "category-portfolio", "category-6"];

const collapse = (text) => text.replace(/[ \t\n\r\f]+/g, " ");

// ---------------------------------------------------------------------------
// HTML that stays HTML
// ---------------------------------------------------------------------------

/** Remove the dead Universal Analytics click handlers. */
function dropAnalytics($, root) {
  for (const attr of ["onmousedown", "onclick"]) {
    $(root)
      .find(`[${attr}]`)
      .addBack(`[${attr}]`)
      .each((_, el) => {
        const value = $(el).attr(attr);
        if (value.trim() === "" || /\bga\(|\b_gaq\b/.test(value)) $(el).removeAttr(attr);
      });
  }
}

/** Whitespace just inside a block's tags is never shown; drop it so the source reads cleanly. */
function trimBlockEdges($, root) {
  $(root)
    .find("p, li")
    .addBack("p, li")
    .each((_, el) => {
      const first = el.children[0];
      const last = el.children[el.children.length - 1];
      if (first?.type === "text") first.data = first.data.replace(/^[ \t\n\r\f]+/, "");
      if (last?.type === "text") last.data = last.data.replace(/[ \t\n\r\f]+$/, "");
    });
}

/** Serialised HTML, one trimmed line per source line, no blank lines (a blank line would end an HTML block in Markdown). */
function tidy(html) {
  return html
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .replace(/ allowfullscreen=""/g, " allowfullscreen");
}

function htmlOf($, el) {
  trimBlockEdges($, el);
  return tidy($.html(el));
}

// ---------------------------------------------------------------------------
// HTML that becomes Markdown
// ---------------------------------------------------------------------------

function escapeText(text) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/([*`[])/g, "\\$1")
    .replace(/_/g, (_, at, all) => (/[A-Za-z0-9]/.test(all[at - 1] ?? "") && /[A-Za-z0-9]/.test(all[at + 1] ?? "") ? "_" : "\\_"))
    .replace(/&(?=#?\w+;)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/\u00a0/g, "&nbsp;");
}

const attrText = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const openTag = (el) =>
  `<${el.name}${Object.entries(el.attribs)
    .map(([k, v]) => (v === "" && k !== "alt" ? ` ${k}` : ` ${k}="${attrText(v)}"`))
    .join("")}>`;

/** A photo line for an <img>, or the reason it has to stay an <img>. */
function photoLine(el, ctx) {
  const { class: cls = "", src = "", alt = "" } = el.attribs;
  const extra = Object.keys(el.attribs).filter((k) => !["class", "src", "alt", "width", "height"].includes(k));
  if (extra.length) return { reason: `photo with ${extra.join(", ")}` };
  const classes = cls.split(/\s+/).filter(Boolean).sort().join(" ");
  if (classes !== "img-responsive" && classes !== "img-responsive img-vertical") return { reason: `image with class "${cls}"` };
  if (src !== stripQuery(src) || /[\s()<>]/.test(src)) return { reason: "photo address with a query or unusual characters" };
  const size = ctx.sizes[src];
  if (!size) return { reason: "photo of unknown size" };
  const marked = classes.includes("img-vertical");
  if (marked !== size[1] > size[0]) {
    ctx.shapeMismatches?.push({ src, marked, size });
    return { reason: "vertical marking and real shape disagree" };
  }
  return { md: `![${escapeText(alt)}](${src})` };
}

function inlineMd($, nodes, ctx, state) {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") {
      out += escapeText(collapse(node.data));
      continue;
    }
    if (node.type !== "tag") continue; // comments
    const keys = Object.keys(node.attribs);
    const inner = () => inlineMd($, node.children, ctx, state);
    if (node.name === "br") {
      out += "\\\n";
    } else if (node.name === "em" && keys.length === 0) {
      out += `*${inner()}*`;
    } else if (node.name === "strong" && keys.length === 0) {
      out += `**${inner()}**`;
    } else if (node.name === "img") {
      const photo = photoLine(node, ctx);
      if (photo.md) out += photo.md;
      else state.reason ??= photo.reason;
    } else if (
      node.name === "a" &&
      keys.every((k) => k === "href" || k === "title") &&
      node.attribs.href &&
      !/^javascript:/i.test(node.attribs.href) &&
      !/[\s()<>]/.test(node.attribs.href)
    ) {
      const title = node.attribs.title ? ` "${node.attribs.title.replace(/"/g, '\\"')}"` : "";
      out += `[${inner()}](${node.attribs.href}${title})`;
    } else {
      out += `${openTag(node)}${inner()}</${node.name}>`;
    }
  }
  return out;
}

function inlineBlock($, el, ctx) {
  const state = {};
  const text = inlineMd($, el.children, ctx, state)
    .replace(/ *\\\n */g, "\\\n")
    .trim();
  if (state.reason) return { reason: state.reason };
  if (!text) return { reason: "empty" };
  if (text.split("\n").some((line) => /^(- |\+ |\\?\* |> |#{1,6} |\d+[.)] )/.test(line))) {
    return { reason: "a line starts like a list, a quote or a heading" };
  }
  return { md: text };
}

const hasOnlyInlineContent = ($, el) =>
  $(el).find("p, div, ul, ol, blockquote, table, iframe, h1, h2, h3, h4, h5, h6, pre").length === 0;
const elementChildren = (el) => el.children.filter((n) => n.type === "tag");
const hasLooseText = (el) => el.children.some((n) => n.type === "text" && n.data.trim() !== "");

/** Markdown for a block, or the reason there is none. */
function blockMd($, el, ctx) {
  const attrs = Object.keys(el.attribs);
  if (attrs.length) return { reason: `<${el.name}> with ${attrs.join(", ")}` };
  if (el.name === "p") {
    if (!hasOnlyInlineContent($, el)) return { reason: "paragraph with blocks inside" };
    return inlineBlock($, el, ctx);
  }
  if (el.name === "blockquote") {
    const paragraphs = elementChildren(el);
    if (hasLooseText(el) || paragraphs.some((p) => p.name !== "p" || Object.keys(p.attribs).length)) {
      return { reason: "blockquote with more than plain paragraphs" };
    }
    const parts = paragraphs.map((p) => inlineBlock($, p, ctx));
    const failed = parts.find((part) => !part.md);
    if (failed) return { reason: `blockquote: ${failed.reason}` };
    return { md: parts.map((part) => part.md.split("\n").map((line) => `> ${line}`).join("\n")).join("\n>\n") };
  }
  if (el.name === "ul") {
    const items = elementChildren(el);
    if (hasLooseText(el) || items.some((li) => li.name !== "li" || Object.keys(li.attribs).length || !hasOnlyInlineContent($, li))) {
      return { reason: "list with more than plain items" };
    }
    const parts = items.map((li) => inlineBlock($, li, ctx));
    const failed = parts.find((part) => !part.md || part.md.includes("\n"));
    if (failed) return { reason: `list: ${failed.reason ?? "item with a line break"}` };
    return { md: parts.map((part) => `- ${part.md}`).join("\n") };
  }
  return { reason: `<${el.name}>` };
}

// ---------------------------------------------------------------------------
// The check: does this Markdown render to the same thing?
// ---------------------------------------------------------------------------

function createRenderer(ctx) {
  const md = markdownIt({ html: true, typographer: false, linkify: false });
  md.disable("code");
  installPhotoRule(md, { sizes: ctx.sizes, ver: "0" });
  const wrap = (inner) => `<html><head></head><body><div class="blog-post">${inner}</div></body></html>`;
  return (oldHtml, markdown) =>
    canon(wrap(oldHtml), { pageUrl: ctx.pageUrl, side: "old" }).join("\n") ===
    canon(wrap(md.render(markdown)), { pageUrl: ctx.pageUrl, side: "new" }).join("\n");
}

function convertBlocks($, elements, ctx) {
  const sameRender = createRenderer(ctx);
  const blocks = elements.map((el) => {
    const original = $.html(el);
    dropAnalytics($, el);
    const html = htmlOf($, el);
    const attempt = blockMd($, el, ctx);
    if (attempt.md && sameRender(original, attempt.md)) return { kind: "markdown", text: attempt.md, original, html };
    return { kind: "html", text: html, original, html, reason: attempt.reason ?? "Markdown would not render the same" };
  });
  const whole = blocks.map((b) => b.original).join("\n");
  let markdown = blocks.map((b) => b.text).join("\n\n") + "\n";
  let wholeBodyFallback = false;
  if (!sameRender(whole, markdown)) {
    wholeBodyFallback = true;
    markdown = blocks.map((b) => b.html).join("\n\n") + "\n";
    if (!sameRender(whole, markdown)) throw new Error(`${ctx.pageUrl}: even the all-HTML body does not render the same`);
  }
  return { markdown, blocks: blocks.map(({ kind, reason }) => ({ kind, reason })), wholeBodyFallback };
}

/** Convert a run of old body blocks. */
export function convertBody(html, { pageUrl, sizes, shapeMismatches }) {
  const $ = cheerio.load(`<div id="convert-root">${html}</div>`, { scriptingEnabled: false });
  const root = $("#convert-root").get(0);
  if (hasLooseText(root)) throw new Error(`${pageUrl}: text outside any block`);
  return convertBlocks($, elementChildren(root), { pageUrl, sizes, shapeMismatches });
}

// ---------------------------------------------------------------------------
// A whole post page
// ---------------------------------------------------------------------------

function comment($, li, workingGravatars) {
  const body = $(li).children(".comment-body");
  const author = body.children().first();
  const cite = author.find("cite.fn");
  const link = cite.find("a").attr("href");
  const hash = /\/avatar\/([0-9a-f]+)/.exec(author.find("img").attr("src") ?? "")?.[1];
  // Two old threads have their replies inside the comment body (a missing </div>); they nest like the rest now.
  const replyItems = [...$(li).children("ul.children").children("li"), ...body.children("ul.children").children("li")];
  const paragraphs = body.children().slice(2).not("ul.children").toArray();
  paragraphs.forEach((el) => dropAnalytics($, el));
  const replies = replyItems.map((reply) => comment($, reply, workingGravatars));
  return {
    id: Number(li.attribs.id.replace("comment-", "")),
    author: collapse(cite.text()).trim(),
    ...(link ? { url: link } : {}),
    date: collapse(body.children(".comment-meta").text()).trim(),
    ...(hash && workingGravatars.has(hash) ? { gravatar: hash } : {}),
    html: paragraphs.map((el) => htmlOf($, el)).join("\n"),
    ...(replies.length ? { replies } : {}),
  };
}

/**
 * @param {string} html  the old post page
 * @param {{ path: string, sizes: object, excerpt: string, order?: number, workingGravatars?: Set<string>, shapeMismatches?: object[] }} options
 */
export function convertPost(html, { path: postPath, sizes, excerpt, order, nofollow, workingGravatars = WORKING_GRAVATARS, shapeMismatches }) {
  const $ = cheerio.load(html, { scriptingEnabled: false });
  const pageUrl = `${SITE}${postPath}/`;
  const post = $(".blog-post").first();

  const title = collapse(post.children("h1").text()).trim();
  const dateMatch = /([A-Z][a-z]+), (\d+), (\d{4})/.exec(post.children(".meta-info").text());
  if (!dateMatch) throw new Error(`${postPath}: no date`);
  const month = String(MONTHS.indexOf(dateMatch[1]) + 1).padStart(2, "0");
  const date = `${dateMatch[3]}-${month}-${dateMatch[2].padStart(2, "0")}`;

  const thumbnail = post.children(".post-thumbnail");
  const heroImg = thumbnail.children("img");
  const hero = stripQuery(heroImg.attr("src"));
  const heroAlt = heroImg.attr("alt");
  const captionEl = thumbnail.children(".caption").get(0);
  let heroCaption;
  if (captionEl) {
    dropAnalytics($, captionEl);
    trimBlockEdges($, captionEl);
    heroCaption = tidy($(captionEl).html());
  }

  const related = $(".related-posts .col-md-4")
    .map((_, el) => new URL($(el).find("a").first().attr("href"), pageUrl).pathname.replace(/^\/|\/$/g, ""))
    .get();

  const liveBodyClasses = ($("body").attr("class") ?? "").split(/\s+/).filter((c) => LIVE_BODY_CLASSES.includes(c));

  const bodyElements = post.children().slice(3).toArray();
  if (post.contents().toArray().some((n) => n.type === "text" && n.data.trim() !== "")) {
    throw new Error(`${postPath}: text outside any block`);
  }
  const { markdown, blocks, wholeBodyFallback } = convertBlocks($, bodyElements, { pageUrl, sizes, shapeMismatches });

  const commentItems = $("#comments > ol.commentlist > li").toArray();
  const comments = commentItems.length ? commentItems.map((li) => comment($, li, workingGravatars)) : null;

  const data = {
    title,
    date,
    hero,
    excerpt,
    ...(related.length ? { related } : {}),
    ...(heroCaption ? { heroCaption } : {}),
    ...(heroAlt !== title ? { plainTitle: heroAlt } : {}),
    ...(order ? { order } : {}),
    ...(nofollow ? { nofollow: true } : {}),
    ...(liveBodyClasses.length ? { bodyClass: liveBodyClasses.join(" ") } : {}),
  };
  return { data, body: markdown, comments, report: { blocks, wholeBodyFallback } };
}

const FIELD_ORDER = ["title", "date", "hero", "excerpt", "related", "heroCaption", "plainTitle", "order", "bodyClass", "nofollow"];

export function yamlFrontMatter(data) {
  const lines = ["---"];
  for (const key of FIELD_ORDER) {
    if (!(key in data)) continue;
    const value = data[key];
    if (Array.isArray(value)) lines.push(`${key}:`, ...value.map((item) => `  - ${item}`));
    else if (["date", "hero", "order", "bodyClass", "nofollow"].includes(key)) lines.push(`${key}: ${value}`);
    else lines.push(`${key}: ${JSON.stringify(value)}`);
  }
  lines.push("---");
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Run over the old site
// ---------------------------------------------------------------------------

export function listPosts(baseline) {
  return fs
    .readdirSync(baseline, { recursive: true })
    .map((name) => name.split(path.sep).join("/"))
    .filter((name) => /^(weblog|portfolio\/alterego)\/[^/]+\/index\.html$/.test(name) || name === "bio/i-love-su/index.html")
    .map((name) => name.replace(/\/index\.html$/, ""))
    .sort();
}

/** Excerpt and position of every post that appears in the weblog or bio list. */
export function readLists(baseline) {
  const entries = new Map();
  for (const list of ["weblog", "bio"]) {
    const $ = cheerio.load(fs.readFileSync(path.join(baseline, list, "index.html"), "utf8"), { scriptingEnabled: false });
    $("div.post").each((position, el) => {
      const href = $(el).find("h2 a").attr("href");
      const postPath = new URL(href, `${SITE}${list}/`).pathname.replace(/^\/|\/$/g, "");
      const paragraph = $(el).find(".col-md-8 > p");
      // Some alterego entries show no excerpt at all; those get an empty one.
      if (paragraph.length > 1 || paragraph.children().length) throw new Error(`${list}: unexpected excerpt markup for ${postPath}`);
      const dateText = /([A-Z][a-z]+, \d+, \d{4})/.exec($(el).find(".meta-info").text())[1];
      // Three weblog entries carry rel="nofollow" on their links.
      const nofollow = $(el).find("h2 a").attr("rel") === "nofollow";
      entries.set(postPath, { list, position, excerpt: collapse(paragraph.text()).trim(), dateText, nofollow });
    });
  }
  return entries;
}

async function main() {
  const [baselineArg, repoArg] = process.argv.slice(2);
  if (!baselineArg) {
    console.error("usage: node tools/migrate/convert.mjs <baseline-dir> [repo-dir]");
    process.exit(2);
  }
  const baseline = path.resolve(baselineArg);
  const repo = path.resolve(repoArg ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."));
  const src = path.join(repo, "src");
  const indexPath = path.join(repo, "photo-sizes.json");

  const posts = listPosts(baseline);
  const lists = readLists(baseline);
  const pages = new Map(posts.map((p) => [p, fs.readFileSync(path.join(baseline, p, "index.html"), "utf8")]));

  // 1. Sizes of every photo the old posts show.
  const wanted = new Set();
  for (const html of pages.values()) {
    const $ = cheerio.load(html, { scriptingEnabled: false });
    $(".blog-post img").each((_, el) => wanted.add(stripQuery($(el).attr("src"))));
  }
  const sizes = readPhotoSizes(indexPath);
  const missing = [...wanted].filter((url) => !sizes[url]).sort();
  if (missing.length) {
    console.log(`Looking up the size of ${missing.length} photos…`);
    const { found, failures } = await fetchPhotoSizes(missing);
    Object.assign(sizes, found);
    for (const [url, why] of failures) console.log(`  could not read ${url}: ${why}`);
  }

  // 2. Ties in the lists: posts that share a date need an order to stay where they are.
  const order = new Map();
  for (const list of ["weblog", "bio"]) {
    const inList = [...lists].filter(([, e]) => e.list === list).sort((a, b) => a[1].position - b[1].position);
    const byDate = Map.groupBy(inList, ([, e]) => e.dateText);
    for (const group of byDate.values()) {
      if (group.length > 1) group.forEach(([postPath], i) => order.set(postPath, i + 1));
    }
  }

  // 3. Convert.
  const shapeMismatches = [];
  const reasons = new Map();
  let markdownBlocks = 0;
  let htmlBlocks = 0;
  let withComments = 0;
  const fallbacks = [];
  for (const [postPath, html] of pages) {
    let excerpt = lists.get(postPath)?.excerpt;
    if (excerpt === undefined) {
      // In no list (bio/i-love-su): use its first paragraph, as the others effectively do.
      const $ = cheerio.load(html, { scriptingEnabled: false });
      excerpt = collapse($(".blog-post > p").first().text()).trim();
      console.log(`  ${postPath}: in no list; excerpt taken from its first paragraph`);
    }
    const { data, body, comments, report } = convertPost(html, {
      path: postPath,
      sizes,
      excerpt,
      order: order.get(postPath),
      nofollow: lists.get(postPath)?.nofollow,
      shapeMismatches,
    });
    const file = path.join(src, `${postPath}.md`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, yamlFrontMatter(data) + body);
    if (comments) {
      fs.writeFileSync(path.join(src, `${postPath}.11tydata.json`), JSON.stringify({ comments }, null, 2) + "\n");
      withComments++;
    }
    for (const block of report.blocks) {
      if (block.kind === "markdown") markdownBlocks++;
      else {
        htmlBlocks++;
        reasons.set(block.reason, (reasons.get(block.reason) ?? 0) + 1);
      }
    }
    if (report.wholeBodyFallback) fallbacks.push(postPath);
  }

  // 4. Every folder of posts uses the post layout.
  for (const dir of ["weblog", "portfolio/alterego", "bio"]) {
    const name = path.basename(dir);
    fs.writeFileSync(path.join(src, dir, `${name}.11tydata.json`), JSON.stringify({ layout: "post.njk" }, null, 2) + "\n");
  }

  // 5. The index keeps only what the site uses: heroes and Markdown photo lines.
  const used = new Set(collectPhotoUrls(src));
  const fixture = "https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-10.jpg";
  const kept = Object.fromEntries(Object.entries(sizes).filter(([url]) => used.has(url) || url === fixture));
  writePhotoSizes(indexPath, kept);
  const unsized = [...used].filter((url) => !kept[url]);

  console.log(`\nPosts converted: ${pages.size} (${withComments} with comments)`);
  console.log(`Blocks as Markdown: ${markdownBlocks}`);
  console.log(`Blocks kept as HTML: ${htmlBlocks}`);
  for (const [reason, n] of [...reasons].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${reason}`);
  console.log(`Posts that fell back to an all-HTML body: ${fallbacks.length}${fallbacks.length ? `\n  ${fallbacks.join("\n  ")}` : ""}`);
  console.log(`Photos whose vertical marking and real shape disagree (kept as <img>): ${shapeMismatches.length}`);
  for (const m of shapeMismatches) console.log(`  ${m.src}  ${m.size.join("×")}  marked vertical: ${m.marked}`);
  console.log(`photo-sizes.json: ${Object.keys(kept).length} photos${unsized.length ? `; ${unsized.length} without a size:\n  ${unsized.join("\n  ")}` : ""}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
