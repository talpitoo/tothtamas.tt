import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

// The build looks up the size of any photo that is not in photo-sizes.json yet. The tests
// then build the real site once more without the network, which works only when those
// sizes are there. So the workflow has to build first: in the other order a post pushed
// without its photo-sizes.json lines would fail the tests instead of being looked up.
test("the deploy workflow installs, builds, tests, and only then uploads", () => {
  const workflow = fs.readFileSync(path.join(ROOT, ".github/workflows/ftp-deploy.yml"), "utf8");
  const at = (step) => {
    const index = workflow.indexOf(step);
    assert.notEqual(index, -1, `the workflow has no "${step}"`);
    return index;
  };
  assert.ok(at("run: npm ci") < at("run: npm run build"), "install before build");
  assert.ok(at("run: npm run build") < at("run: npm test"), "build before test");
  assert.ok(at("run: npm test") < at("uses: SamKirkland/FTP-Deploy-Action"), "test before upload");
});

test("the upload is a dry run everywhere but on master, and waits for the secrets", () => {
  const workflow = fs.readFileSync(path.join(ROOT, ".github/workflows/ftp-deploy.yml"), "utf8");
  assert.ok(workflow.includes("dry-run: ${{ github.ref != 'refs/heads/master' }}"));
  assert.ok(workflow.includes("if: env.FTP_SERVER != ''"));
  assert.ok(workflow.includes("local-dir: ./_site/"));
  assert.doesNotMatch(workflow, /pull_request/);
  assert.match(workflow, /on:\n  push:\n    branches:\n      - master\n  workflow_dispatch:\n/, "a push runs the workflow on master only; other branches are started by hand");
});
