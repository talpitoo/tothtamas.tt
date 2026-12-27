// Checks every post's front matter before the site is built, so a forgotten
// field stops the build with a message instead of publishing a broken page.

/**
 * @param {Array<{ inputPath: string, filePathStem: string, data: object }>} posts
 * @throws {Error} listing every problem, each with its file and field
 */
export function checkPosts(posts) {
  const paths = new Set(posts.map((post) => post.filePathStem.replace(/^\//, "")));
  const problems = [];

  for (const post of posts) {
    const { title, date, hero, excerpt, related } = post.data;
    const problem = (text) => problems.push(`${post.inputPath}: ${text}`);

    if (typeof title !== "string" || title.trim() === "") problem("title is missing");
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
      problem(date === undefined ? "date is missing (write it like 2025-10-11)" : "date is not a date (write it like 2025-10-11)");
    }
    if (typeof hero !== "string" || hero.trim() === "") problem("hero is missing");
    else if (!/^https?:\/\//.test(hero)) problem(`hero must be the photo's full address, starting with https:// (found "${hero}")`);
    if (typeof excerpt !== "string") problem('excerpt is missing (the text shown in lists; write excerpt: "" to show none)');

    if (related !== undefined) {
      if (!Array.isArray(related)) problem("related must be a list, one post per line starting with \"- \"");
      else {
        for (const entry of related) {
          if (!paths.has(entry)) problem(`related: "${entry}" is not a post (write it like weblog/bivouac)`);
        }
      }
    }
  }

  if (problems.length) {
    throw new Error(`Front matter needs fixing in ${problems.length === 1 ? "one place" : `${problems.length} places`}:\n  ${problems.join("\n  ")}`);
  }
}
