import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readImageSize, collectPhotoUrls, updatePhotoSizes } from "../tools/photo-sizes.mjs";

// --- image builders ---------------------------------------------------------

function segment(marker, payload) {
  const head = Buffer.alloc(4);
  head[0] = 0xff;
  head[1] = marker;
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

function exif(orientation, bigEndian = false) {
  const tiff = Buffer.alloc(26);
  const w16 = (v, o) => (bigEndian ? tiff.writeUInt16BE(v, o) : tiff.writeUInt16LE(v, o));
  const w32 = (v, o) => (bigEndian ? tiff.writeUInt32BE(v, o) : tiff.writeUInt32LE(v, o));
  tiff.write(bigEndian ? "MM" : "II", 0, "latin1");
  w16(42, 2);
  w32(8, 4); // offset of the first directory
  w16(1, 8); // one entry
  w16(0x0112, 10); // Orientation
  w16(3, 12); // SHORT
  w32(1, 14);
  w16(orientation, 18);
  w32(0, 22);
  return Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
}

function jpeg({ width, height, padding = 0, sof = 0xc0, orientation, bigEndian }) {
  const parts = [Buffer.from([0xff, 0xd8])];
  parts.push(segment(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")));
  if (orientation) parts.push(segment(0xe1, exif(orientation, bigEndian)));
  for (let left = padding; left > 0; left -= 35000) {
    parts.push(segment(0xe2, Buffer.alloc(Math.min(left, 35000), 0x41)));
  }
  const frame = Buffer.from([8, 0, 0, 0, 0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  frame.writeUInt16BE(height, 1);
  frame.writeUInt16BE(width, 3);
  parts.push(segment(sof, frame));
  parts.push(Buffer.from([0xff, 0xda, 0x00, 0x02, 0x12, 0x34, 0xff, 0xd9]));
  return Buffer.concat(parts);
}

function png(width, height) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

function gif(width, height) {
  const b = Buffer.alloc(13);
  b.write("GIF89a", 0, "latin1");
  b.writeUInt16LE(width, 6);
  b.writeUInt16LE(height, 8);
  return b;
}

// --- readImageSize ----------------------------------------------------------

test("readImageSize reads a baseline JPEG", () => {
  assert.deepEqual(readImageSize(jpeg({ width: 1600, height: 1067 })), [1600, 1067]);
});

test("readImageSize reads a progressive JPEG", () => {
  assert.deepEqual(readImageSize(jpeg({ width: 1067, height: 1600, sof: 0xc2 })), [1067, 1600]);
});

test("readImageSize finds the size after 70 kB of metadata, and gives null for a cut-off file", () => {
  const whole = jpeg({ width: 1600, height: 1200, padding: 70000 });
  assert.deepEqual(readImageSize(whole), [1600, 1200]);
  assert.equal(readImageSize(whole.subarray(0, 65536)), null);
});

test("readImageSize swaps the sides of a JPEG that is stored turned on its side", () => {
  assert.deepEqual(readImageSize(jpeg({ width: 1600, height: 1067, orientation: 6 })), [1067, 1600]);
  assert.deepEqual(
    readImageSize(jpeg({ width: 1600, height: 1067, orientation: 8, bigEndian: true })),
    [1067, 1600],
  );
  assert.deepEqual(readImageSize(jpeg({ width: 1600, height: 1067, orientation: 3 })), [1600, 1067]);
  assert.deepEqual(readImageSize(jpeg({ width: 1600, height: 1067, orientation: 1 })), [1600, 1067]);
});

test("readImageSize reads PNG and GIF", () => {
  assert.deepEqual(readImageSize(png(190, 78)), [190, 78]);
  assert.deepEqual(readImageSize(gif(64, 48)), [64, 48]);
});

test("readImageSize gives null for anything else", () => {
  assert.equal(readImageSize(Buffer.from("<html><body>Not found</body></html>")), null);
  assert.equal(readImageSize(new Uint8Array(0)), null);
  assert.equal(readImageSize(Buffer.from([0xff, 0xd8, 0xff])), null);
});

test("readImageSize accepts a plain Uint8Array", () => {
  assert.deepEqual(readImageSize(new Uint8Array(jpeg({ width: 800, height: 600 }))), [800, 600]);
});

// --- collectPhotoUrls -------------------------------------------------------

function tempSite(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "photo-sizes-"));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

const POST = `---
title: "A post"
date: 2025-10-11
hero: https://images.tothtamas.tt/weblog/a/a-01.jpg
---
Some words.

![A post](https://images.tothtamas.tt/weblog/a/a-02.jpg)

![With a version](https://images.tothtamas.tt/weblog/a/a-03.jpg?ver=1)

![Titled](https://images.tothtamas.tt/weblog/a/a-04.jpg "A title")

<p><img class="img-responsive" src="https://images.tothtamas.tt/weblog/a/by-hand.jpg" alt="x"></p>

[a link, not a photo](https://images.tothtamas.tt/weblog/a/linked.jpg)

![A local file](/images/logo.png)
`;

test("collectPhotoUrls finds heroes, their list thumbnails and Markdown photo lines, without the query, sorted and once each", () => {
  const dir = tempSite({
    "weblog/a.md": POST,
    "weblog/b.md": `---\ntitle: B\nhero: "https://images.tothtamas.tt/weblog/b/b-01.jpg?ver=5"\n---\n![B](https://images.tothtamas.tt/weblog/a/a-02.jpg)\n`,
    "weblog/index.njk": `![not a post](https://images.tothtamas.tt/weblog/njk.jpg)`,
  });
  assert.deepEqual(collectPhotoUrls(dir), [
    "https://images.tothtamas.tt/weblog/a/a-01-large-square.jpg",
    "https://images.tothtamas.tt/weblog/a/a-01.jpg",
    "https://images.tothtamas.tt/weblog/a/a-02.jpg",
    "https://images.tothtamas.tt/weblog/a/a-03.jpg",
    "https://images.tothtamas.tt/weblog/a/a-04.jpg",
    "https://images.tothtamas.tt/weblog/b/b-01-large-square.jpg",
    "https://images.tothtamas.tt/weblog/b/b-01.jpg",
  ]);
});

test("collectPhotoUrls reads a photo line whose alt text has brackets or whose address has parentheses", () => {
  const dir = tempSite({
    "weblog/c.md": [
      "![Me [2025]](https://images.tothtamas.tt/c/bracket.jpg)",
      "![a \\] b](https://images.tothtamas.tt/c/escaped.jpg)",
      "![Copy](https://images.tothtamas.tt/c/copy(1).jpg)",
      "![In angle brackets](<https://images.tothtamas.tt/c/angle.jpg>)",
      "Text (see ![inline](https://images.tothtamas.tt/c/inline.jpg)) goes on.",
    ].join("\n\n"),
  });
  assert.deepEqual(collectPhotoUrls(dir), [
    "https://images.tothtamas.tt/c/angle.jpg",
    "https://images.tothtamas.tt/c/bracket.jpg",
    "https://images.tothtamas.tt/c/copy(1).jpg",
    "https://images.tothtamas.tt/c/escaped.jpg",
    "https://images.tothtamas.tt/c/inline.jpg",
  ]);
});

// --- updatePhotoSizes -------------------------------------------------------

function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, options = {}) => {
    const range = options.headers?.Range;
    calls.push({ url, range });
    const route = routes[url];
    if (route === undefined) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    if (route instanceof Error) throw route;
    const body = range ? route.subarray(0, 65536) : route;
    const partial = Boolean(range) && body.length < route.length;
    return {
      ok: true,
      status: partial ? 206 : 200,
      arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.length),
    };
  };
  fn.calls = calls;
  return fn;
}

const A1 = "https://images.tothtamas.tt/weblog/a/a-01.jpg";
const A2 = "https://images.tothtamas.tt/weblog/a/a-02.jpg";
const A3 = "https://images.tothtamas.tt/weblog/a/a-03.jpg";
const A4 = "https://images.tothtamas.tt/weblog/a/a-04.jpg";
const A1_THUMB = "https://images.tothtamas.tt/weblog/a/a-01-large-square.jpg"; // the hero's list thumbnail

/** The post's four photos and the thumbnail of its hero. */
function allPhotos() {
  return {
    [A1_THUMB]: jpeg({ width: 300, height: 300 }),
    [A1]: jpeg({ width: 1600, height: 1067 }),
    [A2]: jpeg({ width: 1067, height: 1600 }),
    [A3]: jpeg({ width: 1600, height: 1200, padding: 70000 }),
    [A4]: jpeg({ width: 1600, height: 1071 }),
  };
}

test("updatePhotoSizes looks up missing photos and writes the file sorted", async () => {
  const dir = tempSite({ "weblog/a.md": POST });
  const indexPath = path.join(dir, "photo-sizes.json");
  fs.writeFileSync(indexPath, JSON.stringify({ "https://images.tothtamas.tt/zzz/kept.jpg": [10, 20] }));
  const fetch = fakeFetch(allPhotos());

  const result = await updatePhotoSizes({ srcDir: dir, indexPath, strict: true, fetch });

  assert.deepEqual(result, { added: [A1_THUMB, A1, A2, A3, A4], failed: [] });
  const written = fs.readFileSync(indexPath, "utf8");
  assert.deepEqual(JSON.parse(written), {
    [A1_THUMB]: [300, 300],
    [A1]: [1600, 1067],
    [A2]: [1067, 1600],
    [A3]: [1600, 1200],
    [A4]: [1600, 1071],
    "https://images.tothtamas.tt/zzz/kept.jpg": [10, 20],
  });
  assert.deepEqual(Object.keys(JSON.parse(written)), Object.keys(JSON.parse(written)).toSorted());
  assert.equal(written.split("\n").length, 9, "one photo per line, so a new post is a small diff");
});

test("updatePhotoSizes asks for the first 64 kB and fetches the whole file only when that is not enough", async () => {
  const dir = tempSite({ "weblog/a.md": POST });
  const fetch = fakeFetch(allPhotos());
  await updatePhotoSizes({ srcDir: dir, indexPath: path.join(dir, "photo-sizes.json"), strict: true, fetch });
  const of = (url) => fetch.calls.filter((c) => c.url === url).map((c) => c.range);
  assert.deepEqual(of(A1), ["bytes=0-65535"]);
  assert.deepEqual(of(A3), ["bytes=0-65535", undefined]);
});

test("updatePhotoSizes makes no request and leaves the file alone when every photo is known", async () => {
  const dir = tempSite({ "weblog/a.md": POST });
  const indexPath = path.join(dir, "photo-sizes.json");
  const text = JSON.stringify({ [A1_THUMB]: [1, 1], [A1]: [1, 2], [A2]: [1, 2], [A3]: [1, 2], [A4]: [1, 2] });
  fs.writeFileSync(indexPath, text);
  const fetch = fakeFetch({});

  const result = await updatePhotoSizes({ srcDir: dir, indexPath, strict: true, fetch });

  assert.deepEqual(result, { added: [], failed: [] });
  assert.equal(fetch.calls.length, 0);
  assert.equal(fs.readFileSync(indexPath, "utf8"), text);
});

test("updatePhotoSizes starts from nothing when the file does not exist yet", async () => {
  const dir = tempSite({ "weblog/a.md": POST });
  const indexPath = path.join(dir, "photo-sizes.json");
  await updatePhotoSizes({ srcDir: dir, indexPath, strict: true, fetch: fakeFetch(allPhotos()) });
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(indexPath, "utf8"))).length, 5);
});

test("updatePhotoSizes in strict mode stops and names every photo it could not read", async () => {
  const dir = tempSite({ "weblog/a.md": POST });
  const indexPath = path.join(dir, "photo-sizes.json");
  const routes = allPhotos();
  delete routes[A2]; // 404
  routes[A4] = Buffer.from("<html>Not an image</html>");

  await assert.rejects(
    updatePhotoSizes({ srcDir: dir, indexPath, strict: true, fetch: fakeFetch(routes) }),
    (err) => err.message.includes(A2) && err.message.includes(A4) && !err.message.includes(A1),
  );
  // what was found is still saved, so the next run only retries the failures
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(indexPath, "utf8"))), [A1_THUMB, A1, A3]);
});

test("updatePhotoSizes says what a missing -large-square photo is", async () => {
  const dir = tempSite({ "weblog/a.md": POST });
  const routes = allPhotos();
  delete routes[A1_THUMB]; // the four photos are uploaded, the hero's thumbnail was forgotten
  await assert.rejects(
    updatePhotoSizes({ srcDir: dir, indexPath: path.join(dir, "photo-sizes.json"), strict: true, fetch: fakeFetch(routes) }),
    (err) => err.message.includes("a-01-large-square.jpg") && /thumbnail/.test(err.message) && !err.message.includes(`${A1}  (`),
  );
});

test("updatePhotoSizes outside strict mode warns, carries on and reports the failures", async (t) => {
  const dir = tempSite({ "weblog/a.md": POST });
  const routes = allPhotos();
  delete routes[A2];
  routes[A4] = new Error("getaddrinfo ENOTFOUND images.tothtamas.tt");
  const warn = t.mock.method(console, "warn", () => {});

  const result = await updatePhotoSizes({
    srcDir: dir,
    indexPath: path.join(dir, "photo-sizes.json"),
    strict: false,
    fetch: fakeFetch(routes),
  });

  assert.deepEqual(result, { added: [A1_THUMB, A1, A3], failed: [A2, A4] });
  const warned = warn.mock.calls.map((c) => c.arguments.join(" ")).join("\n");
  assert.ok(warned.includes(A2) && warned.includes(A4));
});
