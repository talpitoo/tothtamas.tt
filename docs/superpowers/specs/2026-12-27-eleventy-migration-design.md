# tothtamas.tt: from hand-copied HTML to a generated site (Eleventy)

Status: approved by the owner on 2026-12-27 (Eleventy, the photo rule, a PR
with multiple commits). Corrected the same day after a builder's review: body
classes, share images, the 404 head.

## Why

The site began in WordPress, was frozen into plain HTML, and is uploaded by
hand over FTP. Every page carries its own copy of the head, navigation, footer
and scripts, so a new post means copying a 170-line file, then hand-editing the
weblog list and any "You may also like" blocks. The owner posts once or twice a
year and wants that to be one simple file, without changing how the site looks
or reads.

## What exists today

Checked on 2026-12-27 against the repo at `11feebf` and the live site. The nine
pages sampled live are byte-identical to the repo, so the repo is a faithful
copy of what is online.

| Pages | Count | Notes |
|---|---|---|
| Post | 88 | 67 in `/weblog/`, 20 in `/portfolio/alterego/`, 1 at `/bio/i-love-su/`. One template: title, date, hero photo, body, optional "You may also like" (48 posts), optional comments (21 posts, 51 comments). |
| Weblog list | 1 | 67 entries plus a sidebar (Popular, Comments). |
| Bio | 1 | Intro, then the 20 alterego posts in the same list format, plus the same sidebar. |
| Home | 1 | Bootstrap carousel, 13 slides. Loads `js/minify-home.js`. |
| Portfolio | 1 | Hand-laid mosaic of links to posts. |
| Contact | 1 | Hand-laid link tiles. |
| 404 | 1 | Same sidebar. The host serves it for unknown URLs. |
| `archive/phoTTo.org/` | 1 | A separate older site with its own CSS, JS and 187 images. |

- **Shell.** About 100 lines per page are the same on every page: head, inline
  critical CSS, two analytics snippets, navigation, the ♥ footer, and a script
  that loads `css/minify.css` after first paint. They differ only in `../`
  depth and in the `?ver=` cache-buster (six different values across the site).
  The 404 page is the exception: it has an older head with no web-font link
  and a set of icon links to files that do not exist.
- **Body classes that matter.** Most `<body>` classes are WordPress leftovers,
  but the stylesheet uses a few. `category-bio category-3` (on `/bio/` and
  `/bio/i-love-su/`) and `category-portfolio category-6` (on `/portfolio/`)
  show a pink bar reading "You are looking at archived content."
  `category-weblog` and `category-bio` also set the spacing of list entries.
  The same bar rule names 20 `postid-N` classes, one per alterego post, but
  no page carries those classes any more, so alterego posts show no bar today.
- **Styling and scripts.** `css/minify.css` is a minified Bootstrap 3.2 custom
  build plus the theme. No unminified source exists. `js/minify.js` and
  `js/minify-home.js` are Bootstrap's collapse and carousel only.
- **Photos.** Not in the repo. All 885 photos in post bodies load from
  `https://images.tothtamas.tt/…`, a separate subdomain the owner uploads to by
  FTP. Folder names there do not always match the post name. Every one carries
  `class="img-responsive"`.
- **Derivable facts.** The page title is always the post title plus
  ` | Tóth Tamás Photography`. The list thumbnail is always the hero photo's
  path with `-large-square` before the extension (87 of 87). A "You may also
  like" entry always shows the target post's thumbnail and title (107 of 108;
  the exception points at `/bio/i-love-su/`, which is in no list).
- **Comments.** Already static. There is no form anywhere.
- **Like/share buttons.** None exist. Only dead CSS rules from a WordPress
  social-buttons plugin remain.

### What measuring the photos showed

205 photos were measured on 2026-12-27: all 53 marked `img-vertical`, all 63
that carry a typed `width`/`height`, and 90 others picked at random.

- Every photo marked `img-vertical` is taller than wide. None of the 152
  unmarked photos measured is. "Vertical" and "portrait" are the same thing.
- Real sizes vary from photo to photo: 1600×1067, 1600×1071, 1600×1066,
  1600×1063, 1600×1200, and the portrait equivalents.
- 2 of the 63 hand-typed sizes are wrong. `bivouac-10` is 1600×1200 but says
  1600×1067; `the-man-with-the-two-dogs-1753a` is 1600×1066.

So sizes should not be typed by hand, and orientation does not need to be.

### Custom markup inside posts

These must survive exactly:

- YouTube embeds in a responsive wrapper: `bye-bye`, `red-carpet`,
  `dolomites-part-one`.
- `<p class="caption">` under photos, and a caption inside the hero block on
  `.tt` and on the bio page.
- Blockquotes (11 posts), a `<ul>` (`changelog`), `<del datetime>` (2 posts).
- Inline styles: the underlined "delete" in `time-machine`, the 18px
  "𝓣𝓱𝓮 𝓔𝓷𝓭" in `the-man-with-the-two-dogs`.
- The Dolomites title in fancy Unicode letters, with the plain
  "Dolomites: Part One" used for image alt text.
- Links with `href="javascript:"` and a tooltip title in `.tt`.
- Paragraphs of dialogue whose lines start with `- ` and end in `<br />`
  (`time-machine`).
- Photos with a `title` attribute (for example `bio/i-love-su`).
- `robots.txt` blocks `/weblog/rear-window/`.

## Goals

1. One shell and one post template. A new post is one Markdown file.
2. Every address that works today keeps working and looks the same on phone
   and desktop.
3. Copy, photos, links, embeds and comments stay as they are.
4. A post or page can still carry raw HTML and its own `<style>` block.
5. Pushing to `master` builds the site and uploads it by FTP, as the owner's
   other repos do.
6. WordPress leftovers that nothing uses are removed.
7. Commenters whose avatar is broken get a local static fallback image.
8. Photo markup is the same in every post, old and new.

## Non-goals

- No redesign and no CSS rewrite. Bootstrap 3 and jQuery stay.
- No pruning of Bootstrap's own unused rules.
- No new commenting and no comment form.
- Photos stay on `images.tothtamas.tt`. A new post is still two steps: upload
  the photos as today, then push the Markdown file. The owner confirmed this.
- No image resizing or optimisation by the build.
- No change to anything under `archive/phoTTo.org/`.
- No sitemap, feed or other additions.

## Anti-goals

The migration has failed, even if it builds, when any of these is true:

- An address changes or stops working.
- A page looks different from today, beyond the listed fixes.
- Writing a post needs a rule the owner cannot see by opening the newest post.
- A build of unchanged content needs the network, or anything beyond Node and
  `npm ci`.
- A deploy deletes something on the server that it did not upload itself.

## Constraints

- **Hosting.** A shared hosting company, FTP only, nginx. The host serves `/404.html` for
  unknown addresses; no config file for that is in the repo.
- **Repo.** Public on GitHub, default branch `master`. No secrets in files.
  The repo has no Actions secrets yet; the owner will add them when asked.
- **Eleventy 3** (3.2.0 at the time of writing; Node 18 or newer). Version 4
  is in alpha. The owner's two Eleventy repos use version 2 with Nunjucks and
  a `.eleventy.js` config.
- Eleventy runs Markdown files through a template engine before Markdown by
  default. That is switched off for posts, so nothing in a post is ever read
  as template code.
- Eleventy reads a frontmatter `date` as midnight UTC. Dates are formatted in
  UTC so they never show a day early.
- Inline CSS and JavaScript carried over from today contain `{` and `#`
  sequences that Nunjucks can read as its own syntax. They are pulled in from
  their own files, raw.

## Approaches

### Stack

The first version of this document chose Astro. That was before the owner
said they had also used Eleventy, and before reading what changed in Astro 7.

| Option | For | Against |
|---|---|---|
| **Eleventy 3 + Nunjucks** (chosen) | Templates are text, so today's HTML goes in unchanged with holes for the title and body. One dependency. Its Markdown engine (markdown-it) passes raw HTML through by default and has had the same plugin interface for a decade. The owner has used it. | No built-in frontmatter checking; a small check in the config replaces it. A different tool from `expect-astro`. |
| Astro 7 | Built-in frontmatter checking. Same tool as `expect-astro`. | It compiles pages rather than passing them through. Version 7 rejects stray tags, strips whitespace between inline elements by default, restyles punctuation in Markdown by default, and replaced both its compiler and its Markdown engine. Each would have to be switched off or worked around to leave the HTML alone. Larger dependency tree with native binaries. |
| Hugo | One binary, no Node. | Go templates, new to the owner. |
| Jekyll | Familiar. | Ruby setup on new machines, the owner's own objection. |

Versions are pinned exactly in `package.json`, with a committed lockfile and
an `.nvmrc`. The site never has to be upgraded to keep building.

### How a photo line is written

A post is about 90% photo lines. The owner asked for the simplest, most
uniform form that still allows a one-off.

- **Type only the photo; the build knows its size** (chosen).
  `![Bivouac](https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-02.jpg)`.
  A small script reads each photo's real pixel size once and saves it in a
  file in the repo. The build adds `width`, `height`, and `img-vertical` for
  portrait photos. Every photo on the site ends up with correct markup.
- Type `"vertical"` on portrait photos, no sizes anywhere. Less machinery, but
  pages jump while photos load, the two newest posts lose the sizes they have,
  and a forgotten `"vertical"` shows a portrait photo full width.
- Type the size on every line (`"1600x1067"`). Ruled out by the measurements:
  sizes differ per photo and hand-typed ones are already wrong.
- Keep today's `<p><img …></p>` lines. Nothing to learn, but no unification.

A photo that needs anything unusual is written as an `<img>` tag, which the
build leaves alone.

### Where comments live

- **As data, beside the post** (chosen). One component renders them. The
  count is derived.
- As a block of HTML pasted into each post. Simpler to migrate, but the
  leftover classes and the avatar fix would be repeated 51 times.

### Sidebar

- **One static include with today's ten entries written out** (chosen).
  Comments are frozen, so there is nothing to compute.
- Derived from comment data. More code for a list that never changes.

## Design

### Repo layout

```
eleventy.config.js  package.json  package-lock.json  .nvmrc  README.md
photo-sizes.json             real size of every photo, written by a script
tools/photo-sizes.mjs        the script that fills it
.github/workflows/ftp-deploy.yml
public/                      copied to the site root untouched
  css/minify.css
  js/minify.js  js/minify-home.js
  images/                    logo, icons, the new avatar fallback
  archive/phoTTo.org/        the old site, as is
  favicon.ico  robots.txt  site.webmanifest
src/
  _data/site.json            site name, the one ?ver= value
  _includes/
    base.njk                 the shell
    post.njk                 the post template
    nav.njk  footer.njk  sidebar.njk  post-list.njk  related.njk  comments.njk
    critical.css             the inline CSS, one copy
  index.njk                  home slider
  404.njk
  contact/index.njk
  portfolio/index.njk
  bio/index.njk
  bio/i-love-su.md
  weblog/index.njk
  weblog/bivouac.md          -> /weblog/bivouac/
  weblog/…                   one .md per post; the path is the address
  portfolio/alterego/speed-limit.md   -> /portfolio/alterego/speed-limit/
```

The build writes to `_site/`, Eleventy's default, which is not committed.

### Shell

`base.njk` holds everything that is repeated today. A page sets its title,
its share image, an optional photo to preload, the container classes the
stylesheet uses, which script bundle to load, and whether it has the ♥ footer
(today home, contact and 404 do not).

The viewport tag keeps its current odd form
(`width=device-width; initial-scale=1;`). Changing it could change mobile
rendering.

### Posts

Frontmatter:

```yaml
---
title: "Bivouac"
date: 2025-10-11
hero: https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-01.jpg
excerpt: "Throwback to Sarajevo and the 1984 Winter Olympics: …"
related:                     # optional, hand-picked, as today
  - weblog/if-walls-could-talk
  - portfolio/alterego/selfportrait-with-a-remote-controller
  - weblog/southwest-usa
heroCaption: "…"             # optional, HTML allowed
plainTitle: "…"              # optional, for alt text when the title is decorative
---
```

Derived, never typed: the layout, the page title, the list thumbnail, the
share image, the preload hint, the hero's size, and the comment count.

- `date` is shown as today: `October, 11, 2025`.
- `excerpt` is the text shown in lists. Existing excerpts are carried over
  word for word, including the "…" where WordPress cut them.
- `related` stays hand-picked, as the owner asked. Entries are post paths.
- Lists must come out in today's order. Many alterego posts share a date, so
  date alone is not enough; an optional ordering field breaks ties. A new post
  needs only its date to appear first.
- The build stops with a message naming the file when a post lacks a title,
  date, hero or excerpt, or when a `related` entry points at no post.

### Body

Markdown, with raw HTML allowed anywhere, including `<style>`, `<iframe>` and
inline `style` attributes.

Photo rule:

| Typed | Rendered |
|---|---|
| `![Alt](photo-url)`, landscape or square | `<p><img class="img-responsive" src="…" alt="Alt" width="1600" height="1067"></p>` |
| `![Alt](photo-url)`, portrait | the same, with `class="img-responsive img-vertical"` |
| `<img …>` written by hand | left exactly as written |

Captions stay as `<p class="caption">…</p>`.

The rule is a small renderer override on Eleventy's Markdown engine.

### Photo sizes

`photo-sizes.json` maps each photo path to its width and height.
`tools/photo-sizes.mjs` finds every photo address used by a hero or a
Markdown photo line, fetches the first bytes of any that are not in the file
yet, reads the size from the image header, and writes the file back sorted.
It uses Node's built-ins only.

- It runs by itself before the local preview and before a build. With
  nothing new to look up it does no network request.
- The owner commits the updated file along with the post. If they forget, the
  deploy build looks the sizes up itself.
- A photo that cannot be fetched stops the deploy build with the address in
  the message. That catches a mistyped address or a forgotten upload before
  it goes live. The local preview only warns, so a post can be drafted before
  the photos are uploaded.
- The migration fills the file for all existing photos, about 885 plus heroes.

If a photo is found where today's vertical marking and its real shape
disagree, that photo stays as a hand-written `<img>` so its look does not
change.

### Lists

`post-list.njk` renders an entry from a post's frontmatter: thumbnail, linked
title, date, comment count, excerpt. The weblog page lists `weblog/` posts;
the bio page lists `portfolio/alterego/` posts under its hand-written intro.

### "You may also like"

Rendered from `related`. Each entry shows the target's thumbnail and title.
The one link to `/bio/i-love-su/` works the same way, since that page is a
post too.

### Comments

Stored as data beside the post, holding for each comment: its original number
(the sidebar links to `#comment-38365`, so those anchors stay), author name,
author link if any, date text as shown today, the body as HTML, the avatar,
and replies nested under it. Replies go one level deep today.

`comments.njk` renders the thread with the heading used today
(`7 Responses to “.tt”`) under the `#comments` anchor. No form.

### Avatars

Tested against the live site on 2026-12-27: of 24 distinct commenters, 6 have
a working Gravatar (27 comments) and 18 show a broken image (24 comments). The
broken ones fall back to a MonsterID image under `/wp-content/`, which no
longer exists.

- The 18 without a Gravatar point straight at one local image,
  `/images/avatar-fallback.svg`, 90×90.
- The 6 with a Gravatar keep loading it, with the dead fallback parameters
  removed and an `onerror` handler that swaps in the same local image if the
  Gravatar ever disappears.
- The image is one custom drawing in the site's greys: a small monster
  silhouette, a nod to the old MonsterID avatars and the 404 page. The owner
  sees it in the preview before anything is deployed.

The same fix applies to the five avatars in the sidebar.

### Sidebar

One include with today's ten entries written out, used by weblog, bio and 404.

### One-off pages

Home, portfolio, contact, bio and 404 stay hand-written HTML in `.njk` files
and share only the shell. The home page's 13 slides become a short list at
the top of the file (photo, title, text, optional link), so adding a slide is
one entry and the indicator dots can no longer fall out of step. The 404 page
uses addresses starting with `/` throughout, because it is served at any path.

### Cleanup

Removed because no stylesheet rule and no script refers to them. Each was
checked against `css/minify.css`, the inline CSS and both script bundles.

- Classes: `menu-item*` (and the `menu-item-N` ids); `post-N`, `type-post`,
  `status-publish`, `format-standard`, `hentry`, `has-post-thumbnail`,
  `category-alterego`, `tag-featured` on list entries; the `<body>` classes
  nothing uses (`home`, `blog`, `archive`, `category`, `category-1`, `single`,
  `single-post`, `single-format-standard`, `error404`, `page`, `page-id-36`,
  `page-template`, `page-template-contact-php`); `single` and `bio` on the
  container; `related-posts-type`;
  `infinity-scroll-content`; `blog_pagenavi`; on comments `comment`,
  `depth-N`, `comment-author`, `vcard`, `commentmetadata`, `even`, `odd`,
  `alt`, `thread-*`, `byuser`, `comment-author-tt`, `bypostauthor`, `avatar`,
  `avatar-90`, `photo`.
- Ids: `div-comment-N`, `related-posts-MRP_all`.
- Markup: the hidden infinite-scroll block; the empty page-navigation div on
  bio; stray `</a>` and `</div>` tags; the doubled `onmousedown onmousedown=`;
  WordPress template comments; the commented-out block of share tags in the
  head; the commented-out development stylesheet links.
- Analytics: the Universal Analytics snippet and its 54 click handlers on
  outbound links, dead since Google shut the product down in July 2023. The
  GA4 tag stays. The owner confirmed this.
- CSS: rules whose selectors target only things that appear on no page:
  `.simplesocialbutton(s)`, `.ssb-button-*`, `.postid-N`, `.searchinput`,
  `.searchsubmit`, `.respond`, `.reply`, `.comment-reply-link`, `.nocomments`,
  `.wp-pagenavi`, `.gravatar`, `.comment_content`, `.bloginfo-description`.
  Done with a CSS parser, selector by selector; where a rule lists several
  selectors only the dead ones go. Nothing else in the stylesheet changes.
- Files nothing links to: `js/jquery-v1.9.1.min.js` (pages load jQuery from
  Google), `images/loading-framed.gif`, `images/progress.gif`.

Kept even though they look like leftovers, because the stylesheet uses them:
the body classes `category-weblog`, `category-bio category-3` and
`category-portfolio category-6`; and `post`, `sidebar-comments`,
`commentlist`, `comment-body`, `fn`, `says`, `children`, and the rest.

The archived-content bar stays on the three pages that show it today. The
dead `postid-N` selectors are removed, so alterego posts stay without the
bar, as they are today. A page gets the bar by setting its body class in
frontmatter, so restoring it on the alterego posts is a one-line change if
the owner wants it.

### Fixes

Each is small and each changes something a strict "as is" would keep. The
owner agreed to unify the drift in general and can still strike any single
item. Fix 1's widening to all photos is covered by the owner's "or whatever
you propose" on the photo rule.

1. **One cache-buster.** A single `?ver=` value, a date, set in
   `src/_data/site.json`. The owner uses it to refresh changed photos, so it
   goes on the stylesheet, the scripts and every photo the build writes.
   Today only heroes carry it. A hand-written `<img>` carries whatever its
   author typed.
2. **Sizes on every photo.** All photos gain `width` and `height` from
   `photo-sizes.json`, and the two wrong hand-typed sizes are corrected.
   Nothing changes once a photo has loaded; before that, its space is
   reserved.
3. **No-JavaScript stylesheet path.** Post pages point at `../css/minify.css`,
   which is one level short. Becomes `/css/minify.css`.
4. **Favicon.** Every page links `/images/favicon.ico`, which exists neither
   in the repo nor on the server. Becomes `/favicon.ico`.
5. **Inline CSS image paths.** The logo and navigation graphics are addressed
   relative to the page, so they resolve only on the home page and appear late
   elsewhere. They become `/images/…`.
6. **Internal links start with `/`.** Today they are a mix of `../../`, full
   `https://tothtamas.tt/…` and page-relative. Targets do not change. On the
   404 page this repairs links that break under nested addresses.
7. **Share image and preload on every post.** The 5 newest posts use their
   hero as the share image and preload it; the other 83 have no share image.
   All posts follow the newest pattern. Home keeps its generic share image.
   Weblog, bio, portfolio, contact and 404 have none today and stay without.
8. **Preload matches the hero.** On those 5 posts the preload omits the
   `?ver=` that the hero carries, so the photo downloads twice. Both use the
   same address.
9. **Sidebar "Popular".** Weblog shows Metallica in fourth place; bio and 404
   show Red carpet in fifth. All three tied posts have three comments. The
   weblog version is used everywhere.
10. **Comment count wording.** "1 comments" becomes "1 comment" (7 places).
    Posts with no comments show only the date; today the weblog list shows
    "0 comments" linking to an anchor that does not exist (47 entries, plus 3
    post pages).
11. **404 page head.** It moves onto the shared shell, so it gains the web
    font the rest of the site uses and loses its dead icon links.

### Migration

Done by a script, not by hand, so it can be re-run until the comparison is
clean. For each of the 88 post pages it reads today's HTML, writes the
frontmatter, converts the body, and writes the comments data.

A block of an old body becomes Markdown only when rendering that Markdown
gives the same result as today, allowing for the photo rule. Every other
block stays as the HTML it is now. Photo lines become Markdown photo lines
unless they carry something the rule cannot express, such as a `title`.

One-off pages are moved by hand into `.njk` files.

The migration script and the comparison tooling are removed from the repo
once the owner has accepted the result. They stay in git history.
`tools/photo-sizes.mjs` stays; it is part of writing a post.

### Proof that nothing changed

Run before any deploy. The baseline is the `master` branch as it is today.

1. **Addresses.** Every `index.html` path in today's repo exists in the build
   output. Every other file is byte-identical, apart from the edited
   stylesheet and the three removed files.
2. **Structure.** Each old page and its rebuilt twin are parsed with the same
   HTML parser. The old tree is adjusted for the cleanup and fixes listed
   above, and only those. Links are resolved to full addresses and whitespace
   is normalised. The two trees must then be equal. Any other difference
   fails and is reported per page. In particular, every photo must carry
   `img-vertical` exactly where it does today.
3. **Appearance.** Full-page screenshots of every old and rebuilt page in
   headless Chromium at 375px and 1280px wide, taken after photos have
   loaded, compared pixel by pixel with a small tolerance. The phone menu is
   also compared open, and the home slider on its first slide.
4. **Links.** Every internal link in the build output points at a file that
   exists.
5. **The owner looks** at a local preview and at the fallback avatar.

### Deploy

`.github/workflows/ftp-deploy.yml`, modelled on the owner's `expect-astro`:

- Runs on push to `master` and on manual trigger.
- Checks out, sets up Node from `.nvmrc`, `npm ci`, `npm run build`.
- Uploads `./_site/` with `SamKirkland/FTP-Deploy-Action@v4.3.4`, using the
  secrets `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`.
- Target folder: `/tothtamas.tt/public_html/`, following the pattern of the
  owner's other repos. The owner was told this assumption and did not object;
  it is confirmed again when the secrets are added.

That action deletes only files it uploaded on an earlier run, so anything
else on the server is left alone. The first run has no record and uploads
everything, about 19 MB.

All work happens on a branch. The owner is told when the branch is ready and
adds the three secrets then; they cannot be set from here. The first run is
done with the action's dry-run switch on, the log is read, and then it is run
for real. The first real deploy happens when the owner merges to `master`
after reviewing the preview.

### README

Rewritten as a one-page how-to: run locally, write a post (with the newest
post as the example), add a home slide, change the `?ver=` date, what deploys
when.

## Left to the builder

- The exact shape of the comments data and of the tie-break field.
- Include boundaries inside the shell.
- How the frontmatter check is written.
- Whether body links in old posts are rewritten to start with `/` or left
  relative. Either is fine as long as the targets are identical.
- How screenshots handle slow remote photos.
- The drawing of the fallback avatar, subject to the owner's eye.

## Still open for the owner

1. Any of the eleven fixes to strike.
2. Whether the archived-content bar should return on the 20 alterego posts.
   It stays off, as today, unless the owner says otherwise.
3. The FTP target folder, confirmed when the secrets are added.
