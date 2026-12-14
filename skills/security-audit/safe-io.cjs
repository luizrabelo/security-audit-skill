"use strict";

/**
 * Capped reads and symlink-safe artifact writes shared by the audit tools.
 *
 * readTextCapped stats the file before reading it, so a huge file planted by the audited repository is
 * refused without being loaded into memory. writeArtifact writes a uniquely named temporary file in the
 * destination directory and renames it over the target: rename replaces the target path itself, so when
 * the target is a symbolic link the link is replaced, never followed, and the previous content is never
 * observed half-written.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MAX_JSON_BYTES = 32 * 1024 * 1024;
const MAX_TEXT_BYTES = 4 * 1024 * 1024;

/** The text of `file`, refusing files over `maxBytes` (default MAX_TEXT_BYTES) before any read. */
function readTextCapped(file, maxBytes = MAX_TEXT_BYTES) {
  const limit = maxBytes === undefined ? MAX_TEXT_BYTES : maxBytes;
  const stat = fs.statSync(file);
  if (stat.size > limit) throw new Error(`${file} is ${stat.size} bytes, over the ${limit}-byte limit`);
  return fs.readFileSync(file, "utf8");
}

/** The JSON of `file`, refusing files over `maxBytes` (default MAX_JSON_BYTES) before any read. */
function readJsonCapped(file, maxBytes = MAX_JSON_BYTES) {
  return JSON.parse(readTextCapped(file, maxBytes === undefined ? MAX_JSON_BYTES : maxBytes));
}

/** Writes `content` to `file` atomically through a temporary file in the same directory. */
function writeArtifact(file, content) {
  const target = path.resolve(file);
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}`);
  try {
    fs.writeFileSync(tmp, content, { flag: "wx" });
    fs.renameSync(tmp, target);
  } catch (error) {
    try { fs.rmSync(tmp, { force: true }); } catch (_) { /* the partial file stays for the operator */ }
    throw error;
  }
}

module.exports = { MAX_JSON_BYTES, MAX_TEXT_BYTES, readTextCapped, readJsonCapped, writeArtifact };
