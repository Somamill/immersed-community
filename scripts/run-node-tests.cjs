"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");

// The shared language and caption modules live in server/, while their
// pinned tokenizer is installed by npm ci --prefix desktop. Use the same
// dependency directory for test workers and any subprocess they spawn.
const runtimeModules = path.resolve(__dirname, "../desktop/node_modules");
if (!fs.existsSync(path.join(runtimeModules, "kuromoji", "package.json"))) {
  console.error("Install the pinned desktop runtime first: npm ci --prefix desktop");
  process.exit(1);
}
const nodePath = [runtimeModules, process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
const result = spawnSync(process.execPath, ["--test", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, NODE_PATH: nodePath },
});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
