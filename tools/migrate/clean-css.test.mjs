import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCleaned, cleanCss, isDeadSelector } from "./clean-css.mjs";

test("a rule whose selectors are all dead is removed", () => {
  const { css, removed } = cleanCss(`.a{color:red}.simplesocialbuttons{margin:0}.ssb-button-googleplus,.wp-pagenavi a{float:left}.b{color:blue}`);
  assert.equal(css, `.a{color:red}.b{color:blue}`);
  assert.deepEqual(removed, [".simplesocialbuttons", ".ssb-button-googleplus", ".wp-pagenavi a"]);
});

test("in a mixed rule only the dead selectors go", () => {
  const { css, removed } = cleanCss(`.sidebar h3,.sidebar-comments h3,.respond h3{margin-top:0}.commentlist .comment-meta,.comment-reply-link{font-size:12px}`);
  assert.equal(css, `.sidebar h3,.sidebar-comments h3{margin-top:0}.commentlist .comment-meta{font-size:12px}`);
  assert.deepEqual(removed, [".respond h3", ".comment-reply-link"]);
});

test("rules inside a media query are cleaned, and a query left empty is removed", () => {
  const { css } = cleanCss(`@media (max-width:767px){.a{x:1}.searchinput{width:100%}}@media print{.nocomments{display:none}}.c{y:2}`);
  assert.equal(css, `@media (max-width:767px){.a{x:1}}.c{y:2}`);
});

test("the archived-content bar keeps its three live pages and loses the dead post ids", () => {
  const { css, removed } = cleanCss(`.category-bio:before,.category-portfolio:before,.postid-1994:before,.postid-17:before{content:"x"}`);
  assert.equal(css, `.category-bio:before,.category-portfolio:before{content:"x"}`);
  assert.deepEqual(removed, [".postid-1994:before", ".postid-17:before"]);
});

test("everything else is left byte for byte, odd formatting included", () => {
  const odd = `/*! bootstrap */\n.a , .b{ color : red ;}\n@media(min-width:768px){.container{width:750px}}\n.x:not(.reply){a:b}.img-responsive{display:block}.embed-responsive{position:relative}`;
  assert.equal(cleanCss(odd).css, odd);
  assert.deepEqual(cleanCss(odd).removed, []);
});

test("a dead name is matched as a whole class, never as part of another", () => {
  for (const live of [".img-responsive", ".embed-responsive .x", ".replying", ".responder", ".gravatar-x", ".post", ".postid", "#respond", ".search .post", ".comment-meta"]) {
    assert.equal(isDeadSelector(live), false, live);
  }
  for (const dead of [".respond", ".respond h3", "div.reply>a", ".sidebar-comments .respond", ".postid-17:before", ".bloginfo-description a", ".comment_content p", ".gravatar", ".searchsubmit:hover", ".simplesocialbutton"]) {
    assert.equal(isDeadSelector(dead), true, dead);
  }
});

test("the check accepts a cleaned stylesheet and names anything else that changed", () => {
  const before = `.a{color:red}.respond{margin:0}@media print{.b,.reply{x:1}}.c{y:2}`;
  assert.deepEqual(checkCleaned(before, cleanCss(before).css), []);
  assert.match(checkCleaned(before, `.a{color:blue}@media print{.b{x:1}}.c{y:2}`).join("\n"), /\.a/);
  assert.match(checkCleaned(before, `.a{color:red}@media print{.b{x:1}}`).join("\n"), /\.c/);
  assert.match(checkCleaned(before, `.a{color:red}.respond{margin:0}@media print{.b{x:1}}.c{y:2}`).join("\n"), /\.respond/);
  assert.match(checkCleaned(before, `.a{color:red}@media print{.b{x:1}}.c{y:2}.d{z:3}`).join("\n"), /\.d/);
});
