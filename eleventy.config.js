export default function (eleventyConfig) {
  // Everything in public/ is copied to the site root untouched.
  eleventyConfig.addPassthroughCopy({ public: "/" });
}

export const config = {
  dir: { input: "src", output: "_site", includes: "_includes", data: "_data" },
  templateFormats: ["njk", "md"],
  htmlTemplateEngine: "njk",
  // Posts are Markdown plus raw HTML. Nothing in them is read as template code.
  markdownTemplateEngine: false,
};
