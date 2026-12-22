#!/usr/bin/env node
/**
 * Approve the current licensed style material: record its hashes and the
 * private commit that holds it. Commit registry/pro first.
 *
 *   node scripts/pin-style.mjs [--preview-version=2]
 *
 * With uncommitted material it still updates the hashes, for local work, and
 * exits with an error so an unpublished pin is never mistaken for a finished one.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { STYLE_FILES } from "./lib/style-source.mjs";

const root = path.resolve(import.meta.dirname, ".."), pro = path.join(root, "registry/pro"), file = path.join(root, "registry/style-source.json");
const git = (...args) => execFileSync("git", ["-C", pro, ...args], { maxBuffer: 8 * 1024 * 1024 });
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
const commit = git("rev-parse", "HEAD").toString().trim();
const files = STYLE_FILES.map((name) => ({ path: "_styles/glass/" + name, sha256: sha(fs.readFileSync(path.join(pro, "_styles/glass", name))) }));
const missing = files.filter((f) => { try { return sha(git("show", commit + ":" + f.path)) !== f.sha256; } catch { return true; } });
const asked = process.argv.find((a) => a.startsWith("--preview-version="));
fs.writeFileSync(file, JSON.stringify({ repository: "richawo/Design-for-AI", commit, files, previewVersion: asked ? Number(asked.split("=")[1]) : (old.files?.some((f) => f.path.startsWith("_styles/glass/")) && old.previewVersion) || 1 }, null, 2) + "\n");
if (missing.length) { console.error(`Hashes updated, but private commit ${commit.slice(0, 8)} does not hold: ${missing.map((f) => f.path).join(", ")}. Commit registry/pro, then run this again.`); process.exitCode = 1; }
else console.log(`Pinned Glass to ${commit}`);
