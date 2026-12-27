// Keeps photo-sizes.json up to date: the real width and height of every photo a post uses,
// and of the square list thumbnail that goes with each post's first photo.
//
// It runs by itself before `npm run dev` and `npm run build`. To run it by hand:
//
//   node tools/photo-sizes.mjs
//
// It only looks up photos that are not in the file yet, so most runs do nothing.
// Looking a photo up also proves it is there: a mistyped address or a forgotten upload
// stops the deploy build. Node built-ins only.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { thumb } from "../lib/filters.js";

const FIRST_BYTES = 65536;
const AT_ONCE = 12;
const TIMEOUT_MS = 30000;

/**
 * The displayed size of an image, read from the start of its file.
 * Understands JPEG (including one stored turned on its side), PNG and GIF.
 * @param {Uint8Array} bytes
 * @returns {[number, number] | null} [width, height], or null when it cannot tell
 */
export function readImageSize(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString("latin1", 12, 16) === "IHDR") {
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  }
  if (b.length >= 10 && /^GIF8[79]a$/.test(b.toString("latin1", 0, 6))) {
    return [b.readUInt16LE(6), b.readUInt16LE(8)];
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) return readJpegSize(b);
  return null;
}

function readJpegSize(b) {
  let turned = false;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2; // markers without a length
      continue;
    }
    const length = b.readUInt16BE(i + 2);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (i + 9 > b.length) return null;
      const height = b.readUInt16BE(i + 5);
      const width = b.readUInt16BE(i + 7);
      return turned ? [height, width] : [width, height];
    }
    if (marker === 0xda) return null; // picture data began without a frame header
    if (marker === 0xe1 && i + 2 + length <= b.length) {
      const orientation = readExifOrientation(b.subarray(i + 4, i + 2 + length));
      if (orientation >= 5 && orientation <= 8) turned = true;
    }
    i += 2 + length;
  }
  return null;
}

function readExifOrientation(app1) {
  if (app1.length < 14 || app1.toString("latin1", 0, 6) !== "Exif\0\0") return 1;
  const tiff = app1.subarray(6);
  const order = tiff.toString("latin1", 0, 2);
  if (order !== "II" && order !== "MM") return 1;
  const u16 = (o) => (order === "II" ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o) => (order === "II" ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const start = u32(4);
  if (start + 2 > tiff.length) return 1;
  const count = u16(start);
  for (let n = 0; n < count; n++) {
    const entry = start + 2 + n * 12;
    if (entry + 12 > tiff.length) break;
    if (u16(entry) === 0x0112) return u16(entry + 8);
  }
  return 1;
}

// A Markdown photo: ![alt](address) or ![alt](<address>). The alt text may hold escaped or
// paired square brackets, the address paired round ones, as Markdown allows.
const PHOTO_LINE = /!\[(?:\\.|[^\[\]\\]|\[[^\]]*\])*\]\(\s*<?(https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)/g;

/**
 * Every photo address a post needs: its `hero:`, the hero's square list thumbnail, and
 * its Markdown photo lines.
 * @param {string} srcDir
 * @returns {string[]} addresses without `?…`, sorted, each once
 */
export function collectPhotoUrls(srcDir) {
  const found = new Set();
  const add = (url) => {
    if (/^https?:\/\//.test(url)) found.add(stripQuery(url));
  };
  for (const name of fs.readdirSync(srcDir, { recursive: true })) {
    if (!name.endsWith(".md")) continue;
    const text = fs.readFileSync(path.join(srcDir, name), "utf8");
    const frontMatter = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(text);
    if (frontMatter) {
      const hero = /^hero:[ \t]*(.+?)[ \t]*$/m.exec(frontMatter[1]);
      if (hero) {
        const url = hero[1].replace(/^(["'])(.*)\1$/, "$2");
        add(url);
        add(thumb(url)); // lists and "You may also like" show it, so it has to exist too
      }
    }
    const body = frontMatter ? text.slice(frontMatter[0].length) : text;
    for (const photo of body.matchAll(PHOTO_LINE)) add(photo[1]);
  }
  return [...found].sort();
}

export function stripQuery(url) {
  return url.replace(/[?#].*$/, "");
}

/** @returns {Record<string, [number, number]>} */
export function readPhotoSizes(indexPath) {
  if (!fs.existsSync(indexPath)) return {};
  return JSON.parse(fs.readFileSync(indexPath, "utf8"));
}

export function writePhotoSizes(indexPath, sizes) {
  const lines = Object.keys(sizes)
    .sort()
    .map((url) => `  ${JSON.stringify(url)}: [${sizes[url][0]}, ${sizes[url][1]}]`);
  fs.writeFileSync(indexPath, lines.length ? `{\n${lines.join(",\n")}\n}\n` : "{}\n");
}

async function lookUp(url, fetch) {
  const get = async (headers) => {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`the server answered ${response.status}`);
    return { status: response.status, bytes: new Uint8Array(await response.arrayBuffer()) };
  };
  const first = await get({ Range: `bytes=0-${FIRST_BYTES - 1}` });
  let size = readImageSize(first.bytes);
  // 206 means we were given only the first part; the size may sit further in.
  if (!size && first.status === 206) size = readImageSize((await get({})).bytes);
  if (!size) throw new Error("not a JPEG, PNG or GIF");
  return size;
}

/**
 * Fetches the size of each address, a few at a time.
 * @returns {Promise<{ found: Record<string, [number, number]>, failures: Map<string, string> }>}
 */
export async function fetchPhotoSizes(urls, fetch = globalThis.fetch) {
  const found = {};
  const failures = new Map();
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const url = urls[next++];
      try {
        found[url] = await lookUp(url, fetch);
      } catch (err) {
        failures.set(url, err.message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, urls.length) }, worker));
  return { found, failures };
}

/**
 * Looks up every photo that is used but not yet in the index, and saves the index.
 * @param {{ srcDir: string, indexPath: string, strict?: boolean, fetch?: typeof globalThis.fetch }} options
 *   strict: stop with an error naming the photos that could not be read (the deploy build).
 *   Otherwise warn and carry on (the local preview, so a post can be drafted before its photos are uploaded).
 * @returns {Promise<{ added: string[], failed: string[] }>}
 */
export async function updatePhotoSizes({ srcDir, indexPath, strict = false, fetch = globalThis.fetch }) {
  const sizes = readPhotoSizes(indexPath);
  const missing = collectPhotoUrls(srcDir).filter((url) => !sizes[url]);
  if (missing.length === 0) return { added: [], failed: [] };

  const { found, failures } = await fetchPhotoSizes(missing, fetch);
  const added = Object.keys(found).sort();
  const failed = [...failures.keys()].sort();
  if (added.length) writePhotoSizes(indexPath, { ...sizes, ...found });

  if (failed.length) {
    const list = failed.map((url) => `  ${url}  (${failures.get(url)})`).join("\n");
    const thumbnailHint = failed.some((url) => /-large-square\.[a-z0-9]+$/i.test(url))
      ? `\nA name ending in -large-square is the square list thumbnail that belongs next to a post's first photo.`
      : "";
    const message =
      `Could not read the size of ${failed.length} photo${failed.length === 1 ? "" : "s"}:\n${list}\n` +
      `Check the address for a typo, and that the photo is uploaded.${thumbnailHint}`;
    if (strict) throw new Error(message);
    console.warn(`[photo-sizes] ${message}\n[photo-sizes] Carrying on; these show without a size until they can be read.`);
  }
  return { added, failed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  try {
    const { added } = await updatePhotoSizes({
      srcDir: path.join(root, "src"),
      indexPath: path.join(root, "photo-sizes.json"),
      strict: true,
    });
    console.log(added.length ? `photo-sizes.json: added ${added.length}` : "photo-sizes.json: nothing new");
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
