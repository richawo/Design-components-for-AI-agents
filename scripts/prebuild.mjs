#!/usr/bin/env node
// Everything `next build` needs first: the strict registry and the public CLI.
import path from "node:path";
import { execFileSync } from "node:child_process";
import { checkPassed } from "./lib/passed-checks.mjs";

const root = path.resolve(import.meta.dirname, "..");
const node = (...args) => execFileSync(process.execPath, args, { cwd: root, stdio: "inherit" });
if (checkPassed("strict-registry")) console.log("registry: built and checked a moment ago by the publication build");
else node("scripts/build-registry.mjs", "--strict");
node("scripts/build-cli-dist.mjs");
