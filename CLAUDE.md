# tothtamas.tt: notes for an AI agent

A photography portfolio and weblog, live at https://tothtamas.tt/. Built with Eleventy 3 and
Nunjucks, uploaded over FTP by GitHub Actions. The owner writes a post once or twice a year.

[README.md](README.md) is the owner's how-to (write a post, add a slide, deploy). Read it first.
This file holds what the README leaves out: the rules a change must respect, the traps, how to
check your work, and what is still open. State as of 2026-12-27.

## The rules every change lives under

1. **A push to `master` goes live within minutes.** Work on a branch and open a pull request. Push
   to `master` or merge only when the owner says so.
2. **The design is finished and frozen.** Do not change markup, CSS or copy unless asked. A
   structural change is right when the built site comes out the same (see
   [Check your work](#check-your-work)).
3. **Content stays as written**: wording, typos, old links, photo choices. Do not "improve" it.
4. **Keep it simple.** One runtime dependency (`@11ty/eleventy`), no build pipeline for CSS or JS,
   no plugins. A post is one Markdown file. Resist adding machinery for a site that changes twice a year.
5. **The repo is public.** Do not name the hosting company, the FTP host or the FTP user in any
   file, commit message or pull request: write "the hosting company". The secrets live in GitHub.

## Commands

```sh
npm install
npm run dev     # preview at http://localhost:8080
npm run build   # writes _site/
npm test        # node --test "test/*.test.mjs" (the quotes matter on Node 22)
```

Node 22 (`.nvmrc`). Run the build once before the tests if a post or photo was added: the tests
build without the network and need every photo size on record.

## How a page is made

| Thing | Where it comes from |
|---|---|
| Head, analytics, navigation, footer, scripts | [src/_includes/base.njk](src/_includes/base.njk), `nav.njk`, `critical.css` (inlined) |
| A post page | `src/_includes/post.njk` + `related.njk` + `comments.njk` + `avatar.njk` |
| Post lists (weblog, bio) | `src/_includes/post-list.njk`, fed by a collection |
| Sidebar | `src/_includes/sidebar.njk`, written by hand |
| Collections, filters, photo rule wiring | [eleventy.config.js](eleventy.config.js) |
| Helpers | `lib/filters.js`, `lib/photo-rule.js`, `lib/validate.js`, `tools/photo-sizes.mjs` |
| Site-wide values | `src/_data/site.json`: name, address, `ver`, default description and share picture |
| Everything static | `public/`, copied to the site root byte for byte |

Posts are the `.md` files. The file path is the address. Three folders hold them, and each
folder's `<folder>.11tydata.json` gives its posts the layout:

| Folder | Posts | Listed on | Archived-content bar |
|---|---|---|---|
| `src/weblog/` | 67 | `/weblog/` | no |
| `src/portfolio/alterego/` | 20 | **`/bio/`** (not `/portfolio/`) | yes |
| `src/bio/` | 1 (`i-love-su`) | nowhere, only linked | yes |

`/portfolio/` is a hand-written grid of links to weblog posts. The alterego posts live under
`/portfolio/alterego/` but belong to the bio page: that is how the old WordPress categories were.

Collections: `posts` (all, and the place where front matter is validated), `weblog`, `alterego`.
Sorted newest first; posts sharing a date follow `order`.

## Traps

**Markdown is not a template.** `markdownTemplateEngine: false`, so `{{ }}` and `{% %}` in a post
are plain text. markdown-it runs with `html: true`, `typographer: false`, `linkify: false`:
curly quotes, dashes and ellipses are typed by hand, and a bare address does not become a link.
Indented text does not become a code block.

**Every Markdown image is a photo.** `![Alt](address)` gets `class="img-responsive"`, `?ver=`,
width and height, and `img-vertical` when taller than wide. An `<img>` typed as HTML is left
exactly as written; that is the opt-out. A hero photo never gets `img-vertical` (five are
portrait and show full width on purpose).

**Photos are not in the repo.** They are on `images.tothtamas.tt`, uploaded by the owner over FTP
before the post is pushed. The build fetches the first bytes of any photo missing from
[photo-sizes.json](photo-sizes.json) to read its size, which also proves the photo exists:
- `npm run build` stops when a photo, or a hero's `-large-square` thumbnail, cannot be read.
  `npm run dev` only warns, so a post can be drafted before its photos are up.
- A photo rendered without a size (written in a form the lookup's regex does not read, such as a
  reference-style image) also stops the build.
- JPEG, PNG and GIF only. A WebP or AVIF photo stops the build until `readImageSize` learns it.
- Entries are never pruned. A photo replaced under the same name keeps its old size: delete its
  line if its shape changed, and bump `ver`.
- Home slide images and the pictures named in `ogImage` are not checked.

**Front matter.** `title`, `date`, `hero`, `excerpt` are required; the build stops and names the
file and field. Keep `title` and `excerpt` in double quotes (`title: Day #1` becomes "Day").
Write the date alone, `2025-10-11`; a time with an offset can shift the shown day. `excerpt: ""`
is allowed and shows no text in the list. `related` entries are paths like `weblog/bivouac` and
must exist.

**Only three body classes do anything.** The stylesheet reads `category-weblog` (list spacing),
`category-bio category-3` and `category-portfolio category-6`. The last two draw the pink
"You are looking at archived content." bar (`body:before`). The bar is set once per folder, as
`bodyClass` in `src/bio/bio.11tydata.json` and `src/portfolio/alterego/alterego.11tydata.json`,
and by hand on the bio and portfolio pages. A `bodyClass` in a post's own front matter replaces
the folder's.

**The stylesheet has no source.** `public/css/minify.css` is a minified custom Bootstrap 3.2 build
plus the theme; `public/js/minify.js` and `minify-home.js` are Bootstrap's collapse and carousel.
Edit them in place and carefully, or not at all. `src/_includes/critical.css` is inlined in every
page and contains `.container;{…}`, a typo that voids those rules. It is part of how the page looks
before the stylesheet arrives: leave it.

**Comments are frozen.** There is no comment form. A post's old comments sit beside it in
`<post>.11tydata.json` (`id`, `author`, `date`, `html`, optional `url`, `gravatar`, `replies`).
The sidebar's "Popular" and "Comments" lists are static HTML and do not follow new posts; that
is intended. A commenter without a working Gravatar gets `public/images/avatar-fallback.svg`.

**The 404 page** is written to `/404.html` and served by the host at any unknown address, so
every address in it must be absolute. A test checks that. It names no `og:url`, loads the home
script bundle and has no footer, as before.

**Search and share tags** come from `base.njk`: description is `description`, else `excerpt`,
else the site's; picture is `ogImage`, else `hero`, else the site's; `og:title` is `plainTitle`,
else `title`. The `<title>` always uses `title` as written, decorative characters included.

**Small things that look like mistakes and are not:**
- Three posts carry `nofollow: true`, and `public/robots.txt` disallows `/weblog/rear-window/`.
- Two sidebar author links have an empty `href`.
- The viewport tag uses semicolons.
- jQuery 1.9.1 loads from a CDN.
- `public/archive/phoTTo.org/` is a separate, older site, kept byte for byte. Never touch it.

**`ver`** in `site.json` ends every stylesheet, script and photo address the build writes. Change
it to make browsers refetch a replaced file. The running preview picks up a new `ver` in post
photos only after a restart.

## Tests

`test/build.test.mjs` builds throwaway sites from the real templates and config, and the real
site, with `fetch` replaced so any network use fails the test. Things to know:

- Eleventy is run from code with `source: "cli"`, otherwise the input folder in the config wins.
- Real-site checks take their numbers from the files in `src/`. **Writing a post must never
  require editing a test**: do not hard-code post counts or content.
- Throwaway posts use photos that are on record (`KNOWN_PHOTO`, `KNOWN_HERO`).
- An interrupted run can leave `test/tmp-site-*/` behind. Delete it; it is not ignored by git.
- `test/deploy.test.mjs` pins the workflow: step order (build before test, test before upload),
  the dry-run expression, the secrets guard.

Work test-first: write the failing test, watch it fail, then change the code.

## Check your work

A structural change should leave the site unchanged, and a content change should change only
what was asked. Prove it rather than assume it:

```sh
npm run build && cp -r _site /tmp/site-before   # before the change
# … make the change …
npm run build && diff -r /tmp/site-before _site  # read every line of the difference
npm test
```

For anything visible, look at it: `npm run dev`, at phone width (375) and desktop width (1280).

## Deploy

[.github/workflows/ftp-deploy.yml](.github/workflows/ftp-deploy.yml): install, build, test, then
`SamKirkland/FTP-Deploy-Action` uploads `_site/` to `/tothtamas.tt/public_html/` at the hosting company.

- On `master` the upload is real. On any other ref it is a dry run that lists what would be
  uploaded. To rehearse a change: *Actions → Build & FTP Deploy → Run workflow* on your branch.
- Secrets `FTP_SERVER` (host name alone), `FTP_USERNAME`, `FTP_PASSWORD` are repository
  **secrets**, not variables. Without them the upload step is skipped and the run stays green.
- Only changed files are uploaded, tracked by a state file the action keeps on the server. It
  deletes a server file only if an earlier deploy uploaded it. Anything else in the folder is
  left alone, so files removed from the repo before the first deploy are still on the server.
- The same pattern is used in the owner's `talpitoo/expect-astro`, `talpitoo/cv` and
  `talpitoo/talpitoo.com`.

## History

Until 2026-12-27 the site was 95 hand-copied HTML files, frozen from WordPress (`master` at
`11feebf`). [Pull request #1](https://github.com/talpitoo/tothtamas.tt/pull/1) rebuilt it with
Eleventy and lists every intended difference from the old site. The design and the plan are in
[docs/superpowers/](docs/superpowers/). After the comparison was accepted, two things were added
on purpose: the archived-content bar on the 20 alterego posts, and the search and share tags.

## Open

**Cleanup after the first deploy** (a push to `master`; the pages themselves do not change):
- Remove `tools/migrate/`. It compared the old site with the new one and was last green at commit
  `8bf15fc`; it reports the two later additions as differences, as it should. Remove its line in the README.
- Remove `eleventy-migration` from the workflow's branch list and its comment, and from the README
  (the "Deploy" list and the "First deploy" section, which is history by then).
- `docs/superpowers/`: keep or delete, the owner decides.
- `public/images/tiny.png`, `square.png`, `wide.png`, `large.png` are unused.
- On the server, by hand: `js/jquery-v1.9.1.min.js`, `images/loading-framed.gif`,
  `images/progress.gif` are orphans from the old site.

**Known gaps, none urgent:**
- Two validation messages mislead: `title: 1984` reads "title is missing"; a quoted date is told
  "write it like 2025-10-11".
- The README does not mention: quoting `title` and `excerpt`; that a blank line inside an HTML
  block hands the rest back to Markdown; that a photo line needs a blank line after an HTML line;
  that a hand-typed `<img>` alone on a line gets no `<p>`; deleting a replaced photo's size line.
- Workflow hardening: pin the FTP action to a commit, try `protocol: ftps`, consider failing the
  run when a secret is missing.
- `.gitignore` does not cover `test/tmp-site-*/`.
- The preview does not say when it added lines to `photo-sizes.json`.
- No drafts: an unfinished post must stay out of `master`.
- A Markdown file outside the three post folders gets no layout until its folder has a data file.

**Search and sharing, left as found:**
- No `sitemap.xml` and no `<link rel="canonical">`.
- The site's share picture is 400×267, small for a large preview card. A bigger one is a one-line
  change in `site.json`.
- The home, weblog, portfolio and contact pages and five alterego posts (`alien`, `homeless`,
  `nessie`, `the-old-man-and-the-sea`, `triglav`) have no description of their own and show the
  site's line. Only the owner can write those.
- The home page has no `<h1>`.
- One post (`dolomites-part-one`) has a decorative `<title>`; search engines read it literally.
