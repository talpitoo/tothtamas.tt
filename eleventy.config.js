import fs from "node:fs";
import * as filters from "./lib/filters.js";
import { installPhotoRule } from "./lib/photo-rule.js";
import { checkPosts } from "./lib/validate.js";
import { readPhotoSizes, stripQuery, updatePhotoSizes } from "./tools/photo-sizes.mjs";

const PHOTO_SIZES = "photo-sizes.json";

export default function (eleventyConfig) {
  const site = JSON.parse(fs.readFileSync("src/_data/site.json", "utf8"));

  // Everything in public/ is copied to the site root untouched.
  eleventyConfig.addPassthroughCopy({ public: "/" });

  // The inline CSS is read raw, so its braces are never taken for template code.
  eleventyConfig.addGlobalData("criticalCss", () =>
    fs.readFileSync("src/_includes/critical.css", "utf8").trim(),
  );
  eleventyConfig.addWatchTarget("src/_includes/critical.css");

  for (const [name, fn] of Object.entries(filters)) eleventyConfig.addFilter(name, fn);

  // Photo lines. Before each build, look up the size of any photo that is new.
  // A deploy build stops when a photo cannot be read; the local preview only warns.
  const photoSizes = {};
  const unsized = new Map(); // photos rendered without a size → the file they are in
  let notFetched = new Set(); // photos the lookup already warned about
  eleventyConfig.on("eleventy.before", async ({ directories, runMode }) => {
    const { failed } = await updatePhotoSizes({
      srcDir: directories.input,
      indexPath: PHOTO_SIZES,
      strict: runMode === "build",
    });
    notFetched = new Set(failed);
    unsized.clear();
    for (const url of Object.keys(photoSizes)) delete photoSizes[url];
    Object.assign(photoSizes, readPhotoSizes(PHOTO_SIZES));
  });
  eleventyConfig.amendLibrary("md", (md) => {
    md.set({ html: true, typographer: false, linkify: false });
    installPhotoRule(md, { sizes: photoSizes, ver: site.ver, onUnsized: (address, file) => unsized.set(address, file) });
  });
  // The lookup above reads photo lines its own way. Should it ever miss one that Markdown
  // renders, the photo would go out with no size and no portrait marking, unchecked.
  // Say so instead: the deploy build stops, the local preview warns.
  eleventyConfig.on("eleventy.after", ({ runMode }) => {
    const missed = [...unsized].filter(([address]) => !notFetched.has(address));
    if (missed.length === 0) return;
    const message =
      `${missed.length === 1 ? "This photo is" : "These photos are"} written in a way the size lookup does not read, ` +
      `so ${missed.length === 1 ? "it has" : "they have"} no size and no portrait marking:\n` +
      missed.map(([address, file]) => `  ${file ?? "?"}: ${address}`).join("\n") +
      `\nWrite a photo as ![Alt text](address), or as an <img> tag typed by hand.`;
    if (runMode === "build") throw new Error(message);
    console.warn(`[photo-sizes] ${message}`);
  });
  eleventyConfig.addFilter("photoSize", (url) => photoSizes[stripQuery(url ?? "")]);

  // Posts are the Markdown files; their path is their address. Newest first; posts that
  // share a date follow their `order`.
  const newestFirst = (a, b) => b.date - a.date || (a.data.order ?? 0) - (b.data.order ?? 0);
  const posts = (api, folder = "/") =>
    api
      .getAll()
      .filter((item) => item.inputPath.endsWith(".md") && item.filePathStem.startsWith(folder))
      .sort(newestFirst);
  eleventyConfig.addCollection("posts", (api) => {
    const all = posts(api);
    checkPosts(all); // stops the build, naming the file and the field
    return all;
  });
  eleventyConfig.addCollection("weblog", (api) => posts(api, "/weblog/"));
  eleventyConfig.addCollection("alterego", (api) => posts(api, "/portfolio/alterego/"));
}

export const config = {
  dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
  templateFormats: ["njk", "md"],
  htmlTemplateEngine: "njk",
  // Markdown files go straight to Markdown: nothing in a post is ever read as template code.
  markdownTemplateEngine: false,
};
