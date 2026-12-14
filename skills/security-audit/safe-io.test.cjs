"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const safeIo = require("./safe-io.cjs");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "safe-io-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("writeArtifact creates nested directories and overwrites a regular file", (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, "a", "b", "out.json");
  safeIo.writeArtifact(file, "one");
  safeIo.writeArtifact(file, "two");
  assert.equal(fs.readFileSync(file, "utf8"), "two");
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["out.json"]);
});

test("writeArtifact replaces a symbolic link itself instead of following it", (t) => {
  const dir = tempDir(t);
  const target = path.join(dir, "victim.txt");
  fs.writeFileSync(target, "original");
  const link = path.join(dir, "artifact.json");
  try { fs.symlinkSync(target, link); } catch (_) { t.skip("cannot create a symbolic link here"); return; }
  safeIo.writeArtifact(link, "replaced");
  assert.equal(fs.readFileSync(target, "utf8"), "original");
  assert.equal(fs.lstatSync(link).isSymbolicLink(), false);
  assert.equal(fs.readFileSync(link, "utf8"), "replaced");
});

test("readTextCapped refuses a file over the limit before reading it", (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, "big.txt");
  fs.writeFileSync(file, "x".repeat(100));
  assert.throws(() => safeIo.readTextCapped(file, 10), /over the 10-byte limit/);
  assert.equal(safeIo.readTextCapped(file, 100), "x".repeat(100));
});

test("readJsonCapped parses within the limit and refuses above it", (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, "data.json");
  fs.writeFileSync(file, JSON.stringify({ ok: true }));
  assert.deepEqual(safeIo.readJsonCapped(file), { ok: true });
  assert.throws(() => safeIo.readJsonCapped(file, 4), /over the 4-byte limit/);
});
