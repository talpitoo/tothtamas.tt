import fs from "node:fs";
import * as filters from "./lib/filters.js";

export default function (eleventyConfig) {
  // Everything in public/ is copied to the site root untouched.
  eleventyConfig.addPassthroughCopy({ public: "/" });

  // The inline CSS is read raw, so the template engine never tries to parse it.
  eleventyConfig.addGlobalData("criticalCss", () => fs.readFileSync("src/_includes/critical.css", "utf8").trim());
  eleventyConfig.addWatchTarget("src/_includes/critical.css");

  for (const [name, fn] of Object.entries(filters)) eleventyConfig.addFilter(name, fn);
}

export const config = {
  dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
  templateFormats: ["njk", "md"],
  htmlTemplateEngine: "njk",
  // Posts are Markdown plus raw HTML. Nothing in them is read as template code.
  markdownTemplateEngine: false,
};
