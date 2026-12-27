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
 * The plain text of what is typed between the square brackets. markdown-it's own helper
 * for this drops escaped characters (\*) and entities (&amp;), so this one keeps them.
 */
function altText(tokens) {
  let text = "";
  for (const token of tokens ?? []) {
    if (token.type === "image") text += altText(token.children);
    else if (token.type === "softbreak" || token.type === "hardbreak") text += "\n";
    else text += token.content;
  }
  return text;
}

/** The size on record for an address. Markdown percent-encodes letters outside ASCII; the record keeps them as typed. */
function sizeOf(sizes, address) {
  if (sizes[address]) return sizes[address];
  try {
    return sizes[decodeURI(address)];
  } catch {
    return undefined;
  }
}

/**
 * @param {import("markdown-it")} md
 * @param {{ sizes: Record<string, [number, number]>, ver: string, onUnsized?: (address: string, file?: string) => void }} options
 *   sizes is looked at each time a photo is rendered, so it can be refilled between builds.
 *   onUnsized is told about every photo on another host that is rendered without a size.
 */
export function installPhotoRule(md, { sizes, ver, onUnsized }) {
  const esc = md.utils.escapeHtml;
  md.renderer.rules.image = (tokens, idx, _options, env) => {
    const token = tokens[idx];
    const url = token.attrGet("src");
    const title = token.attrGet("title");
    const alt = altText(token.children);
    const address = url.replace(/[?#].*$/, "");
    const size = sizeOf(sizes, address);
    const vertical = size && size[1] > size[0];
    if (!size && /^https?:\/\//.test(address)) onUnsized?.(address, env?.page?.inputPath);

    let html = `<img class="img-responsive${vertical ? " img-vertical" : ""}"`;
    html += ` src="${esc(withVer(url, ver))}" alt="${esc(alt)}"`;
    if (title) html += ` title="${esc(title)}"`;
    if (size) html += ` width="${size[0]}" height="${size[1]}"`;
    return html + ">";
  };
}
