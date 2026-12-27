// Temporary migration tool: removes the WordPress leftovers from the stylesheet.
//   node tools/migrate/clean-css.mjs [path, default public/css/minify.css]
// Only the selectors named in the design's list go. A rule goes when every one of
// its selectors is dead; from a mixed rule only the dead selectors go. Nothing else
// in the file changes, and the result is checked before it is written.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const DEAD_NAMES = new Set([
  "simplesocialbutton", "simplesocialbuttons", "searchinput", "searchsubmit", "respond", "reply",
  "comment-reply-link", "nocomments", "wp-pagenavi", "gravatar", "comment_content", "bloginfo-description",
]);
const DEAD_PATTERNS = [/^ssb-button-/, /^postid-\d+$/];

/** True when the selector needs one of the dead classes to match (a class inside :not() is not needed). */
export function isDeadSelector(selector) {
  const needed = selector.replace(/:not\([^)]*\)/g, "");
  for (const [, name] of needed.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
    if (DEAD_NAMES.has(name) || DEAD_PATTERNS.some((pattern) => pattern.test(name))) return true;
  }
  return false;
}

function removeWithEmptyParents(node) {
  const parent = node.parent;
  node.remove();
  if (parent.type === "atrule" && parent.nodes.length === 0) removeWithEmptyParents(parent);
}

/** Returns the stylesheet without the dead selectors, and the list of selectors removed. */
export function cleanCss(css) {
  const root = postcss.parse(css);
  const removed = [];
  root.walkRules((rule) => {
    const selectors = postcss.list.comma(rule.selector);
    const dead = selectors.filter(isDeadSelector);
    if (dead.length === 0) return;
    removed.push(...dead);
    if (dead.length === selectors.length) {
      removeWithEmptyParents(rule);
      return;
    }
    const separator = rule.selector.match(/\s*,\s*/)[0];
    rule.selector = selectors.filter((selector) => !isDeadSelector(selector)).join(separator);
  });
  return { css: root.toString(), removed };
}

// One line per selector: the at-rules around it, the selector, and its declarations.
function selectorLines(css) {
  const lines = [];
  postcss.parse(css).walkRules((rule) => {
    const around = [];
    for (let node = rule.parent; node.type !== "root"; node = node.parent) around.unshift(`@${node.name} ${node.params}`);
    const declarations = rule.nodes.map((node) => node.toString()).join(";");
    for (const selector of postcss.list.comma(rule.selector)) lines.push(`${around.join(" ")} | ${selector} {${declarations}}`);
  });
  return lines;
}

/** Lists what differs between the two stylesheets apart from the dead selectors being gone. Empty means clean. */
export function checkCleaned(before, after) {
  const problems = [];
  const expected = selectorLines(before).filter((line) => !isDeadSelector(line.split(" | ")[1].split(" {")[0]));
  const actual = selectorLines(after);
  for (const line of actual) {
    if (isDeadSelector(line.split(" | ")[1].split(" {")[0])) problems.push(`still there: ${line}`);
  }
  const live = actual.filter((line) => !isDeadSelector(line.split(" | ")[1].split(" {")[0]));
  for (let i = 0; i < Math.max(expected.length, live.length); i++) {
    if (expected[i] !== live[i]) {
      problems.push(`differs at selector ${i + 1}: expected ${expected[i] ?? "nothing"}, found ${live[i] ?? "nothing"}`);
      break;
    }
  }
  // Deletions only: every character of the result appears, in order, in the original.
  let at = 0;
  for (const char of after) {
    at = before.indexOf(char, at) + 1;
    if (at === 0) {
      problems.push("the result has text that is not in the original");
      break;
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.argv[2] ?? "public/css/minify.css";
  const before = readFileSync(path, "utf8");
  const { css, removed } = cleanCss(before);
  for (const selector of removed) console.log(`removed ${selector}`);
  const problems = checkCleaned(before, css);
  if (problems.length > 0) {
    console.error(`Not written, the result failed its check:\n${problems.join("\n")}`);
    process.exit(1);
  }
  if (css !== before) writeFileSync(path, css);
  console.log(`${removed.length} selectors removed, ${before.length - css.length} bytes smaller: ${path}`);
}
