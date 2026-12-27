# [tothtamas.tt](https://tothtamas.tt/)

[tothtamas.tt](https://tothtamas.tt/): photography portfolio and weblog, built with [Eleventy](https://www.11ty.dev/).

![tothtamas.tt](https://tothtamas.tt/archive/phoTTo.org/images/toth-tamas-tt.jpg "tothtamas.tt")

Photos are not in this repo. They live on `images.tothtamas.tt` and the pages link to them.

## Run it locally

Needs Node 22 (`nvm use` picks it up from `.nvmrc`).

```sh
npm install
npm run dev     # preview at http://localhost:8080, reloads when a file is saved
npm run build   # writes the finished site to _site/
npm test        # the checks the deploy runs
```

## Write a post

1. **Upload the photos** to `images.tothtamas.tt`, as before. The first photo also needs its square
   thumbnail next to it, named `…-large-square.jpg`: the weblog list and "You may also like" use it.
   The build checks that it is there.

2. **Add one file**, `src/weblog/<address>.md`. The file name is the address:
   `src/weblog/bivouac.md` is `https://tothtamas.tt/weblog/bivouac/`.
   Copy the newest post, [src/weblog/bivouac.md](src/weblog/bivouac.md), and change it:

   ```markdown
   ---
   title: "Bivouac"
   date: 2025-10-11
   hero: https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-01.jpg
   excerpt: "Throwback to Sarajevo and the 1984 Winter Olympics: ski jumps, bobsleigh tracks…"
   related:
     - weblog/if-walls-could-talk
     - portfolio/alterego/selfportrait-with-a-remote-controller
     - weblog/southwest-usa
   ---
   Throwback to Sarajevo and the 1984 Winter Olympics…

   ![Bivouac](https://images.tothtamas.tt/weblog/bivouac/toth-tamas-bivouac-02.jpg)

   <p class="caption">© Višnja 🍒</p>
   ```

3. **Look at it** with `npm run dev`. The first run looks up the size of the new photos and adds them
   to `photo-sizes.json`. Commit that file together with the post. (If you forget, the deploy looks
   the sizes up again by itself.)

4. **Push to `master`.** The site is tested, built and uploaded by itself (see [Deploy](#deploy)).

The post appears at the top of the weblog list on its own: lists are sorted by `date`, newest first.
Posts in `src/portfolio/alterego/` are listed on the bio page the same way. They, and every post in
`src/bio/`, also show the pink "You are looking at archived content." bar: it comes with the folder
(the `bodyClass` line in the folder's `*.11tydata.json`), so there is nothing to add to the post.

### The fields at the top

| Field | | What it is |
|---|---|---|
| `title` | required | The heading, the browser tab title and the name in lists. |
| `date` | required | `2025-10-11`. Shown as "October, 11, 2025" and used for sorting. |
| `hero` | required | Full address of the first, large photo. Also the thumbnail (`-large-square`) and the share image. |
| `excerpt` | required | The text under the title in lists. Search engines and share previews show it too. May be `""`. |
| `related` | optional | "You may also like": hand-picked posts, written as `weblog/<address>` or `portfolio/alterego/<address>`. Three fill a row. |
| `heroCaption` | optional | A caption under the first photo. HTML allowed. |
| `plainTitle` | optional | Plain wording of the title for photo alt text and share previews, when the title is written in decorative characters ("ᑐ O L O ᗰ I ᒣ ᑕ S"). |
| `description` | optional | Only when search engines and share previews should show something other than the excerpt. |
| `order` | optional | Only for posts that share a date: the lower number is listed first. |
| `nofollow` | optional | `true` adds `rel="nofollow"` to the post's links in lists. |
| `bodyClass` | optional | Class on `<body>`, for a post that needs its own CSS hook. It replaces the folder's, so it also decides whether the archived-content bar shows. |

The build stops and names the file and the field when a required one is missing, or when a
`related` entry points at a post that does not exist.

### The text

Plain Markdown, and any HTML you like in between: it is passed through untouched.

- **A photo** is one line: `![Alt text](https://images.tothtamas.tt/…/photo.jpg)`.
  It comes out as `<img class="img-responsive" …>` with its width and height filled in,
  and with `img-vertical` added by itself when the photo is taller than wide.
- **A caption** is `<p class="caption">…</p>` under the photo.
- **Anything custom**, such as an `<iframe>`, a `<style>` block, or an `<img>` with your own classes,
  is typed as HTML. An `<img>` typed by hand is left exactly as written, so that is the way to
  opt a photo out of the rule above.

Old comments sit beside their post as `<address>.11tydata.json` and are shown read-only.
A new post has none and needs no such file.

## Other pages

| What | Where |
|---|---|
| Home slider | the `slides` list at the top of [src/index.njk](src/index.njk) |
| Weblog, bio, portfolio, contact, 404 | `src/weblog/index.njk`, `src/bio/index.njk`, `src/portfolio/index.njk`, `src/contact/index.njk`, `src/404.njk` |
| Header, footer, analytics, fonts | [src/_includes/base.njk](src/_includes/base.njk) and `nav.njk` |
| Post page layout | [src/_includes/post.njk](src/_includes/post.njk) |
| Sidebar ("Popular", "Comments") | [src/_includes/sidebar.njk](src/_includes/sidebar.njk), hand-written |
| Stylesheet, scripts, icons, the old archive | `public/`, copied to the site as it is |

**Add a home slide:** add an entry to `slides` in `src/index.njk`. `image` and `title` are required;
`text`, `link` and `linkTitle` are optional. Slides show in the order they are listed.

**A new one-off page:** add `src/<address>/index.njk` starting with `layout: base.njk` and a `title`,
then write the page's own HTML. `src/contact/index.njk` is a short example.

## Search and share previews

Every page tells search engines and share previews (Facebook, X, chat apps) three things. They are
written by [src/_includes/base.njk](src/_includes/base.njk); nothing has to be typed per page.

| | A post | Any other page |
|---|---|---|
| Title | `plainTitle` if set, else `title` | `title` (the home page: the site's name) |
| Description | `excerpt` (or `description`, if set) | `description` at the top of the page file |
| Picture | `hero` | `ogImage` at the top of the page file |

Where a page has no description or picture of its own, the site's are used: `description` and
`ogImage` in [src/_data/site.json](src/_data/site.json). Today the site's description stands in on
the home, weblog, portfolio and contact pages and on the five posts with an empty `excerpt`; the
site's picture on the home, weblog and portfolio pages.

## Change `ver`

Every photo, stylesheet and script address the build writes ends in `?ver=…`. The value is set once,
as `ver` in [src/_data/site.json](src/_data/site.json). Change it when you replace a photo (or the
CSS or JS) under the same file name, so that browsers fetch the new one instead of their cached copy.
An `<img>` typed by hand keeps whatever address you typed.

## Deploy

[.github/workflows/ftp-deploy.yml](.github/workflows/ftp-deploy.yml) does it on GitHub:

- **Push to `master`:** builds, runs `npm test`, and uploads `_site/` to the hosting company over FTP.
- **Any other run** (the `eleventy-migration` branch, or "Run workflow" on another branch): the same,
  but the upload is a dry run. It lists what would be uploaded and changes nothing on the server.

Only files that changed since the last deploy are uploaded. The upload removes a file from the
server only if an earlier deploy put it there, so anything else in the folder is left alone.

A new photo that cannot be reached (a typo in the address, a photo not uploaded yet, or a first
photo without its `-large-square` thumbnail) stops the deploy with the address in the message,
before anything goes live.

### First deploy

1. Add three repository secrets under *Settings → Secrets and variables → Actions → Secrets*:
   `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`. `FTP_SERVER` is the host name alone, without
   `ftp://` and without a port. Until the secrets exist the upload step is skipped.
2. Check `server-dir` in the workflow. It is set to `/tothtamas.tt/public_html/`.
3. Let the workflow run on the `eleventy-migration` branch: it runs on every push there, or start it
   by hand (*Actions → Build & FTP Deploy → Run workflow*). That is a dry run: read the list of
   files in its log.
4. Merge to `master`. The first real upload sends everything, about 19 MB; later ones only what changed.

## What is where

```
src/                  pages and posts
src/_includes/        shared templates: page shell, navigation, post, lists, comments, sidebar
src/_data/site.json   site name, address, ver, the default description and share picture
public/               files copied as they are: css, js, images, archive
lib/                  date and thumbnail helpers, the photo rule, the post checks
tools/photo-sizes.mjs keeps photo-sizes.json up to date (runs by itself)
photo-sizes.json      width and height of every photo used
test/                 the checks behind npm test
tools/migrate/        temporary: the tools that compared the old site with this one
```
