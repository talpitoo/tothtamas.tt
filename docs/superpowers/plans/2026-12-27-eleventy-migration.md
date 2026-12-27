# Eleventy Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild tothtamas.tt as an Eleventy site that produces the same pages at the same addresses, so a new post is one Markdown file and a push to `master` deploys by FTP.

**Architecture:** Eleventy 3 with Nunjucks. One shell layout, one post layout, posts as Markdown whose path is their address, comments as JSON beside the post, static files copied from `public/`. A one-time migration script converts the 88 post pages; a comparison harness proves each rebuilt page matches today's page apart from the listed cleanup and fixes.

**Tech Stack:** Node 22, `@11ty/eleventy` 3.2.0 (Nunjucks, markdown-it), `node --test`. Temporary migration tooling in `tools/migrate/` with its own `package.json` (cheerio, postcss, playwright, pixelmatch, pngjs).

**Spec:** `docs/superpowers/specs/2026-12-27-eleventy-migration-design.md`

## Global Constraints

- Every `index.html` path in `master` exists in `_site/` at the same path.
- No change to `public/archive/phoTTo.org/**`, to Bootstrap rules in `minify.css`, or to the viewport tag (`width=device-width; initial-scale=1;`).
- Root `package.json` has exactly one dependency, `@11ty/eleventy`, pinned without `^`. Temporary tooling dependencies live only in `tools/migrate/package.json`.
- `.nvmrc` is `22`. `engines.node` is `>=22`.
- Markdown files are not pre-processed by a template engine (`markdownTemplateEngine: false`). markdown-it runs with `html: true`, `typographer: false`, `linkify: false`.
- Dates display as `October, 11, 2025`, formatted in UTC.
- Internal links and asset addresses in templates start with `/`.
- The one `?ver=` value lives in `src/_data/site.json` as `ver`. Value at migration: `27122026`.
- A build of unchanged content makes no network request.
- GA4 tag `G-G0L5KKYB5K` stays. Universal Analytics (`UA-2605668-3`) and every `ga(`/`_gaq` handler go.
- Work happens on branch `eleventy-migration`. Nothing is pushed to `master`.
- Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Review Focus

1. A photo line whose photo is not in `photo-sizes.json` and cannot be fetched: `eleventy --serve` warns and renders it without size; `npm run build` exits non-zero and prints the address. (Task 3)
2. A post title with characters special to HTML or YAML (`.tt`, `I ♥ SU`, `"quoted"`, `a & b`): correct in `<title>`, `<h1>`, `alt`, the comments heading and lists, escaped once. (Task 5)
3. A post missing `title`, `date`, `hero` or `excerpt`, or with a `related` entry naming no post: the build stops and the message names the file and the field. (Task 5)
4. A post body containing `{{ x }}`, `{% y %}`, a `<style>` block, an `<iframe>` and an `<img>` written by hand: all reach the output byte-for-byte. (Task 3)
5. A post dated `2025-10-11` built with `TZ=America/Los_Angeles` and `TZ=Pacific/Auckland` shows `October, 11, 2025` in both. (Task 2)

---

## File Structure

```
eleventy.config.js           wiring only: dirs, passthrough, markdown, filters, collections, events
lib/filters.js               postDate, thumb, withVer, commentCount, postByPath
lib/photo-rule.js            markdown-it image renderer override
lib/validate.js              frontmatter and related checks
tools/photo-sizes.mjs        image header parser + index updater (CLI and module)
photo-sizes.json             { "<photo url without query>": [w, h] }
test/*.test.mjs              node --test for lib/ and tools/photo-sizes.mjs
src/_data/site.json          { "name": "Tóth Tamás Photography", "ver": "27122026", ... }
src/_includes/*.njk|css      base, post, nav, footer, sidebar, post-list, related, comments, critical.css
src/**                       pages and posts (see spec)
public/**                    static files copied to the site root
tools/migrate/**             temporary: baseline export, post conversion, CSS cleanup, comparison
.github/workflows/ftp-deploy.yml
```

## Interfaces shared across tasks

```js
// tools/photo-sizes.mjs
export function readImageSize(bytes: Uint8Array): [number, number] | null   // JPEG, PNG, GIF headers
export function collectPhotoUrls(srcDir: string): string[]                 // hero: + Markdown ![..](..) in src/**/*.md, query stripped
export async function updatePhotoSizes({ srcDir, indexPath, strict }): Promise<{ added: string[], failed: string[] }>
// strict=true: throw Error listing failed addresses. strict=false: console.warn each.

// lib/photo-rule.js
export function installPhotoRule(md, { sizes, ver })   // sizes: Record<url,[w,h]>, ver: string
// ![Alt](url) -> <img class="img-responsive[ img-vertical]" src="url?ver=VER" alt="Alt"[ width height]>
// img-vertical iff sizes[url] has h > w. Unknown url: class img-responsive, no size.
// A Markdown title ("...") is rendered as a title attribute, unchanged.

// lib/filters.js
export function postDate(date: Date): string                  // "October, 11, 2025" (UTC)
export function thumb(heroUrl: string): string               // insert -large-square before the extension
export function withVer(url: string, ver: string): string    // append ?ver=, replacing an existing one
export function commentCount(comments?: Comment[]): number   // counts replies too
export function commentLabel(n: number): string              // "1 comment" | "N comments"
export function postByPath(posts, path: string)              // path like "weblog/bivouac"; undefined when missing

// Post frontmatter (spec): title, date, hero, excerpt, related?, heroCaption?, plainTitle?, order?
// Comment (in <post>.11tydata.json as { "comments": Comment[] }):
// { id: number, author: string, url?: string, date: string, gravatar?: string, html: string, replies?: Comment[] }
// gravatar is the hash, present only for the 6 commenters whose Gravatar loads.

// Eleventy collections: posts (all), weblog, alterego. Sorted date desc, then order asc.
// Post path = page.filePathStem without the leading slash.
```

---

### Task 1: Branch, scaffold, static files

**Files:**
- Create: `package.json`, `.nvmrc`, `.gitignore`, `eleventy.config.js`, `src/_data/site.json`
- Move: `css/`, `js/minify.js`, `js/minify-home.js`, `images/`, `archive/`, `favicon.ico`, `robots.txt`, `site.webmanifest` into `public/`
- Delete: `js/jquery-v1.9.1.min.js`, `images/loading-framed.gif`, `images/progress.gif`
- Commit also: the spec and this plan

- [ ] Create branch `eleventy-migration` from `master`. Export the baseline: `git archive master | tar -x -C <scratch>/baseline`.
- [ ] `package.json` scripts: `dev` = `eleventy --serve`, `build` = `eleventy`, `test` = `node --test test/`. `.gitignore`: `node_modules/`, `_site/`.
- [ ] `eleventy.config.js`: input `src`, output `_site`, includes `_includes`, data `_data`; `addPassthroughCopy({ public: "/" })`; `markdownTemplateEngine: false`; `htmlTemplateEngine: "njk"`; template formats `njk,md`.
- [ ] Run `npm run build`. Expected: `_site/css/minify.css`, `_site/js/minify.js`, `_site/archive/phoTTo.org/index.html` exist and `diff -r <baseline>/archive _site/archive` prints nothing.
- [ ] Commit: design and plan; then scaffold and moves as a second commit.

### Task 2: Shell, filters, one-off pages

**Files:**
- Create: `lib/filters.js`, `test/filters.test.mjs`
- Create: `src/_includes/base.njk`, `nav.njk`, `footer.njk`, `critical.css`
- Create: `src/index.njk`, `src/contact/index.njk`, `src/portfolio/index.njk`, `src/404.njk`
- Delete: `index.html`, `contact/index.html`, `portfolio/index.html`, `404.html`

**Interfaces:** Produces `base.njk` front-matter contract: `title` (full `<title>` text), `ogImage?`, `preload?`, `bodyClass?`, `containerClass?`, `script` (`"minify"` | `"minify-home"`), `footer` (boolean, default true). `bodyClass` carries only the classes the stylesheet uses: `category-weblog` on `/weblog/`, `category-bio category-3` on `/bio/` and `/bio/i-love-su/`, `category-portfolio category-6` on `/portfolio/`.

- [ ] Write `test/filters.test.mjs`: `postDate(new Date("2025-10-11"))` is `"October, 11, 2025"` under `TZ=America/Los_Angeles` and `TZ=Pacific/Auckland`; `thumb("https://x/a/b-01.jpg")` is `"https://x/a/b-01-large-square.jpg"`; `withVer("https://x/a.jpg?ver=1","9")` is `"https://x/a.jpg?ver=9"`; `commentCount` counts replies; `commentLabel(1)` is `"1 comment"`, `commentLabel(7)` is `"7 comments"`. Run, see it fail, implement, see it pass.
- [ ] `critical.css`: today's inline CSS, one copy, with the dead WordPress rules removed, image paths as `/images/…?ver=29092014b` (the value `minify.css` already uses), exposed to templates as global data `criticalCss` read raw from the file.
- [ ] `base.njk`: today's head and body shell with the spec's cleanup and fixes 3 to 8 and 11 applied. Scripts and stylesheet carry `?ver={{ site.ver }}`.
- [ ] Move the four pages. Home slides become a front-matter list `slides: [{ image, title, text?, link?, linkTitle? }]`; indicators are generated from it. 404 gets `permalink: 404.html`.
- [ ] Run `npm test` and `npm run build`. Expected: tests pass; `_site/index.html`, `_site/contact/index.html`, `_site/portfolio/index.html`, `_site/404.html` exist.
- [ ] Commit.

### Task 3: Photo sizes and the photo rule

**Files:**
- Create: `tools/photo-sizes.mjs`, `lib/photo-rule.js`, `photo-sizes.json` (`{}` for now)
- Create: `test/photo-sizes.test.mjs`, `test/photo-rule.test.mjs`
- Modify: `eleventy.config.js`

- [ ] Tests for `readImageSize`: a minimal JPEG with an SOF0 marker for 1600×1067 returns `[1600,1067]`; a JPEG whose SOF comes after a 70 kB APP1 segment still resolves when given the whole buffer and returns `null` for a truncated one; PNG and GIF headers; garbage returns `null`.
- [ ] Tests for `updatePhotoSizes` with an injected `fetch`: known addresses trigger no fetch; a 404 with `strict: true` rejects with the address in the message; with `strict: false` it resolves and lists it in `failed`.
- [ ] Tests for the photo rule, rendering through markdown-it configured as in Global Constraints: landscape, portrait, unknown address, an alt with `"` and `&`, and the Review Focus 4 body (`{{ x }}`, `{% y %}`, `<style>`, `<iframe>`, hand-written `<img>`) coming out unchanged.
- [ ] Implement both modules. `updatePhotoSizes` requests `Range: bytes=0-65535`, retries once with the whole file when the header is not found, runs 12 at a time, writes keys sorted.
- [ ] Wire into `eleventy.config.js`: on `eleventy.before`, call `updatePhotoSizes` with `strict` true when `runMode` is `build`; then reload sizes; `amendLibrary("md", …)` installs the rule.
- [ ] Run `npm test`. Expected: all pass. Commit.

### Task 4: Comparison harness (temporary)

**Files:**
- Create: `tools/migrate/package.json`, `tools/migrate/compare.mjs`, `tools/migrate/canon.mjs`, `tools/migrate/canon.test.mjs`

**Interfaces:** Produces `canon(html, { pageUrl, side }) -> string[]` (one line per element or text run, in document order) and the CLI `node tools/migrate/compare.mjs <baseline> <site> [path-filter]`, which prints a unified diff per differing page and exits non-zero when any differ.

- [ ] `canon` models what a browser renders: resolves `href`/`src` against `pageUrl`; strips `?ver=`; sorts attributes and classes; drops comments; collapses whitespace across inline runs and trims at block boundaries.
- [ ] With `side: "old"` it also applies the allowed differences, and only these: the spec's Cleanup lists; fixes 1 to 11; Gravatar addresses rewritten to the expected new form; `width`/`height` ignored on `img.img-responsive`; `<style>` contents compared separately.
- [ ] `canon.test.mjs`: each allowed difference has a test showing old and new canonical forms are equal, and one test per near-miss showing a real change still differs (a changed word, a dropped `img-vertical`, a changed `href` target, a missing element).
- [ ] Run against Task 2's pages. Expected: `index.html`, `contact/`, `portfolio/`, `404.html` report no differences. Fix templates until they do. Commit.

### Task 5: Post conversion and the post page

**Files:**
- Create: `tools/migrate/convert.mjs`, `tools/migrate/convert.test.mjs`
- Create: `lib/validate.js`, `test/validate.test.mjs`
- Create: `src/_includes/post.njk`, `related.njk`, `comments.njk`
- Create: `public/images/avatar-fallback.svg`
- Create (generated): `src/weblog/*.md`, `src/portfolio/alterego/*.md`, `src/bio/i-love-su.md`, `*.11tydata.json` for the 21 posts with comments, directory data files setting `layout: post.njk`
- Modify: `eleventy.config.js`, `photo-sizes.json`
- Delete: the 88 old post `index.html` files

- [ ] `convert.test.mjs`: a plain paragraph, a paragraph with a link carrying a `ga(` handler (handler dropped, link kept), a photo paragraph, a portrait photo, a photo with a `title` (stays HTML), a `- ` dialogue paragraph (stays HTML), a blockquote, an embed wrapper (stays HTML), a caption (stays HTML). Each asserts the emitted Markdown and that rendering it canonicalises equal to the cleaned input.
- [ ] `convert.mjs`: for each old post page write frontmatter (title from `<h1>`, date from `.meta-info`, hero, `heroCaption`, `plainTitle` when the hero alt differs from the title, excerpt and order from the list pages, `related` as post paths), the converted body, and the comments JSON. Whole-body check after conversion; a post that fails it falls back to an all-HTML body and is reported.
- [ ] Run it. Run `node tools/photo-sizes.mjs` once to fill `photo-sizes.json`. Report: posts converted, blocks kept as HTML by reason, photos where today's vertical marking and real shape disagree (those stay hand-written `<img>`).
- [ ] `validate.test.mjs` then `lib/validate.js`: Review Focus 3. Called while building the `posts` collection.
- [ ] `post.njk`, `related.njk`, `comments.njk` per the spec. Avatars: `gravatar` present gives `https://www.gravatar.com/avatar/<hash>?s=90` with `onerror` swapping to `/images/avatar-fallback.svg`; absent gives the fallback directly.
- [ ] Add a title test page under `test/fixtures` or a unit test for Review Focus 2.
- [ ] Run `compare.mjs` on all post paths. Expected: 88 of 88 clean. Commit converted content and templates as separate commits.

### Task 6: Lists, sidebar, weblog and bio pages

**Files:**
- Create: `src/_includes/post-list.njk`, `sidebar.njk`, `src/weblog/index.njk`, `src/bio/index.njk`
- Delete: `weblog/index.html`, `bio/index.html`

- [ ] Sidebar: weblog's ten entries written out, avatars fixed as in Task 5, links starting with `/`. Used by weblog, bio and 404.
- [ ] Run `compare.mjs` on everything. Expected: 95 of 95 clean. Commit.

### Task 7: Stylesheet cleanup

**Files:**
- Create: `tools/migrate/clean-css.mjs`
- Modify: `public/css/minify.css`

- [ ] Remove only selectors matching the spec's CSS list, with postcss; a rule is removed only when all its selectors are dead. Print each removed selector.
- [ ] Verify: `git diff --stat` shows deletions only; re-parse the result; no selector outside the list changed. Commit.

### Task 8: Addresses, links, appearance

**Files:**
- Create: `tools/migrate/check-site.mjs`, `tools/migrate/screenshots.mjs`

- [ ] `check-site.mjs`: every baseline `index.html` path exists in `_site`; every non-HTML baseline file is byte-identical in `_site` apart from `css/minify.css` and the three removed files; every internal `href`/`src` in `_site` resolves to a file. Expected: exits 0.
- [ ] `screenshots.mjs`: serve baseline and `_site`, load each page at 375 and 1280 wide with photos served from a local disk cache (query stripped), compare in viewport-height tiles after photos load; also the phone menu open and the home slider's first slide. Writes diff images for failures. Expected: all pages within tolerance.
- [ ] Investigate and fix every failure, or record why it is one of the listed fixes. Commit.

### Task 9: Deploy workflow and README

**Files:**
- Create: `.github/workflows/ftp-deploy.yml`
- Modify: `README.md`

- [ ] Workflow: on push to `master` and to `eleventy-migration`, and on manual trigger. Steps: checkout, setup-node from `.nvmrc` with npm cache, `npm ci`, `npm test`, `npm run build`, then `SamKirkland/FTP-Deploy-Action@v4.3.4` with `local-dir: ./_site/`, `server-dir: /tothtamas.tt/public_html/`, the three secrets, and `dry-run` true unless the ref is `refs/heads/master`. The deploy step is skipped when the `FTP_SERVER` secret is empty.
- [ ] README: run locally, write a post, add a home slide, change `ver`, how deploy works, first-deploy steps.
- [ ] Commit.

### Task 10: Pull request

- [ ] Run `npm test`, `npm run build`, `compare.mjs`, `check-site.mjs` one last time and keep the output.
- [ ] Push the branch and open a PR against `master` with: what changed, the comparison results, the ten fixes, what the owner must do (review the preview, add three secrets, read the dry-run log, merge), and that `tools/migrate/` is removed after acceptance.
