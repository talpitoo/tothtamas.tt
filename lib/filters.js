// Small helpers used by the templates. Registered as filters in eleventy.config.js.

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "October, 11, 2025". Eleventy reads a frontmatter date as midnight UTC, so format in UTC. */
export function postDate(date) {
  return `${MONTHS[date.getUTCMonth()]}, ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** The square list thumbnail of a hero photo: photo.jpg -> photo-large-square.jpg. A typed ?ver= is dropped. */
export function thumb(heroUrl) {
  return heroUrl.replace(/[?#].*$/, "").replace(/(\.[a-z0-9]+)$/i, "-large-square$1");
}

/** Append the site-wide cache-buster, replacing one that is already there. */
export function withVer(url, ver) {
  return `${url.replace(/\?ver=[^&#]*$/, "")}?ver=${ver}`;
}

/** Number of comments on a post, replies included. */
export function commentCount(comments) {
  return (comments ?? []).reduce((n, c) => n + 1 + commentCount(c.replies), 0);
}

export function commentLabel(n) {
  return n === 1 ? "1 comment" : `${n} comments`;
}

/** Find a post by its path, e.g. "weblog/bivouac". */
export function postByPath(posts, path) {
  return posts.find((post) => post.page.filePathStem === `/${path}`);
}
