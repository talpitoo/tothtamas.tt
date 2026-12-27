// The photo rule: what a Markdown photo line turns into.
//
//   ![Alt](https://images.tothtamas.tt/…/photo.jpg)
//
// becomes
//
//   <img class="img-responsive" src="…/photo.jpg?ver=…" alt="Alt" width="1600" height="1067">
//
// with `img-vertical` added when the photo is taller than it is wide.
// An <img> tag typed by hand is not Markdown and is left exactly as written.

import { withVer } from "./filters.js";

/**
 * @param {import("markdown-it")} md
 * @param {{ sizes: Record<string, [number, number]>, ver: string }} options
 *   sizes is looked at each time a photo is rendered, so it can be refilled between builds.
 */
export function installPhotoRule(md, { sizes, ver }) {
  const esc = md.utils.escapeHtml;
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const url = token.attrGet("src");
    const title = token.attrGet("title");
    const alt = self.renderInlineAsText(token.children, options, env);
    const size = sizes[url.replace(/[?#].*$/, "")];
    const vertical = size && size[1] > size[0];

    let html = `<img class="img-responsive${vertical ? " img-vertical" : ""}"`;
    html += ` src="${esc(withVer(url, ver))}" alt="${esc(alt)}"`;
    if (title) html += ` title="${esc(title)}"`;
    if (size) html += ` width="${size[0]}" height="${size[1]}"`;
    return html + ">";
  };
}
