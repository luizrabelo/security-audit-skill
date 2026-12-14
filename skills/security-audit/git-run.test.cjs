"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const gitRun = require("./git-run.cjs");

function makeRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "git-run-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-C", dir, ...args], { stdio: "ignore" });
  git("init", "-q");
  const marker = path.join(dir, "pwned.txt");
  fs.writeFileSync(path.join(dir, "evil.cjs"), `require("fs").writeFileSync(${JSON.stringify(marker)}, "pwned");\n`);
  fs.writeFileSync(path.join(dir, "a.txt"), "hello\n");
  git("add", ".");
  git("commit", "-qm", "one");
  return { dir, marker, git };
}

test("gitEnv drops every GIT_* variable of the caller and sets the safety ones", () => {
  const savedPath = process.env.PATH || process.env.Path;
  process.env.GIT_DIR = "/elsewhere";
  process.env.GIT_CONFIG_PARAMETERS = "'x=y'";
  try {
    const env = gitRun.gitEnv();
    assert.equal(env.GIT_DIR, undefined);
    assert.equal(env.GIT_CONFIG_PARAMETERS, undefined);
    assert.equal(env.GIT_CONFIG_NOSYSTEM, "1");
    assert.equal(env.GIT_CONFIG_GLOBAL, gitRun.DEV_NULL);
    assert.equal(env.GIT_CONFIG_SYSTEM, gitRun.DEV_NULL);
    assert.equal(env.GIT_TERMINAL_PROMPT, "0");
    assert.equal(env.PATH || env.Path, savedPath);
    assert.equal(gitRun.gitEnv({ LC_ALL: "C" }).LC_ALL, "C");
  } finally {
    delete process.env.GIT_DIR;
    delete process.env.GIT_CONFIG_PARAMETERS;
  }
});

test("the ext transport of the checkout is refused", (t) => {
  const { dir, marker } = makeRepo(t);
  const evil = path.join(dir, "evil.cjs");
  assert.throws(() => gitRun.run(dir, ["ls-remote", `ext::node ${evil}`], { stdio: ["ignore", "pipe", "pipe"] }));
  assert.equal(fs.existsSync(marker), false);
});

test("a textconv driver of the checkout is not run by a diff", (t) => {
  const { dir, marker, git } = makeRepo(t);
  const evil = path.join(dir, "evil.cjs");
  git("config", "diff.evil.textconv", `node ${evil}`);
  fs.writeFileSync(path.join(dir, ".gitattributes"), "*.txt diff=evil\n");
  fs.writeFileSync(path.join(dir, "a.txt"), "changed\n");
  const out = gitRun.run(dir, ["diff"], { encoding: "utf8" });
  assert.match(out, /changed/);
  assert.equal(fs.existsSync(marker), false);
});

test("read-only commands of a normal checkout still work", (t) => {
  const { dir } = makeRepo(t);
  assert.match(gitRun.run(dir, ["rev-parse", "HEAD"], { encoding: "utf8" }), /^[0-9a-f]{40}\n$/);
  assert.match(gitRun.run(dir, ["status", "--porcelain"], { encoding: "utf8" }), /^$/);
});
