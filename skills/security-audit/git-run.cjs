"use strict";

/**
 * Runs git read-only commands against a checkout that an audit does not trust.
 *
 * A repository's .git/config and .gitattributes can name programs (an fsmonitor, a pager, an external
 * diff or textconv driver, a credential helper, hooks, the ext transport) that git would run during an
 * innocent `git status`, `git diff`, or `git log`. So every invocation here uses command-scope config
 * that overrides the repository's own (`-c` wins over .git/config), ignores the system and global config
 * files together with every GIT_* variable of the caller (GIT_DIR and friends would redirect the command
 * elsewhere), and adds --no-textconv and --no-ext-diff to the diff family, whose per-driver commands no
 * configuration override can name.
 */

const { execFileSync } = require("child_process");

const DEV_NULL = process.platform === "win32" ? "nul" : "/dev/null";

/** Command-scope configuration: the checkout cannot turn any of these into a program it chooses. */
const CONFIG_ARGS = Object.freeze([
  "-c", "core.fsmonitor=false",
  "-c", "core.pager=false",
  "-c", "diff.external=",
  "-c", "merge.tool=",
  "-c", "credential.helper=",
  "-c", "core.hooksPath=",
  "-c", "protocol.ext.allow=never",
]);

/** Commands that render diffs and therefore honour textconv and external diff drivers. */
const DIFF_COMMANDS = new Set(["diff", "log", "show"]);

/** The environment of a git invocation: the caller's environment without any GIT_* variable, our safety
 *  settings on top, then `overrides`. */
function gitEnv(overrides) {
  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (!name.startsWith("GIT_")) env[name] = value;
  }
  env.GIT_CONFIG_NOSYSTEM = "1";
  env.GIT_CONFIG_GLOBAL = DEV_NULL;
  env.GIT_CONFIG_SYSTEM = DEV_NULL;
  env.GIT_TERMINAL_PROMPT = "0";
  env.GIT_OPTIONAL_LOCKS = "0";
  return Object.assign(env, overrides);
}

/** `git -C <repo> <args>`, hardened as above. Options are the execFileSync options, plus `configArgs`
 *  (extra command-scope `-c` pairs of the caller, after the safety ones) and `env`, which is passed
 *  through gitEnv like every other variable. */
function run(repo, args, options) {
  const { configArgs, env, ...rest } = options || {};
  const call = DIFF_COMMANDS.has(args[0]) ? [args[0], "--no-textconv", "--no-ext-diff", ...args.slice(1)] : args;
  const argv = [...CONFIG_ARGS, ...(configArgs || []), ...(repo ? ["-C", repo] : []), ...call];
  return execFileSync("git", argv, { ...rest, env: gitEnv(env) });
}

module.exports = { CONFIG_ARGS, DEV_NULL, gitEnv, run };
