import fs from "node:fs";
import * as filters from "./lib/filters.js";
import { installPhotoRule } from "./lib/photo-rule.js";
import { readPhotoSizes, updatePhotoSizes } from "./tools/photo-sizes.mjs";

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
  eleventyConfig.on("eleventy.before", async ({ directories, runMode }) => {
    await updatePhotoSizes({
      srcDir: directories.input,
      indexPath: PHOTO_SIZES,
      strict: runMode === "build",
    });
    for (const url of Object.keys(photoSizes)) delete photoSizes[url];
    Object.assign(photoSizes, readPhotoSizes(PHOTO_SIZES));
  });
  eleventyConfig.amendLibrary("md", (md) => {
    md.set({ html: true, typographer: false, linkify: false });
    installPhotoRule(md, { sizes: photoSizes, ver: site.ver });
  });
}

export const config = {
  dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
  templateFormats: ["njk", "md"],
  htmlTemplateEngine: "njk",
  // Markdown files go straight to Markdown: nothing in a post is ever read as template code.
  markdownTemplateEngine: false,
};
