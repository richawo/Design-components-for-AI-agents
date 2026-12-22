#!/usr/bin/env node
// Runs a command with a Pro key that only a local dev server accepts, for
// checking and recording licensed styles:
//
//   node scripts/with-dev-license.mjs node scripts/record-demos.mjs --visual-style=glass
//
// It is signed with the public fallback in lib/license.ts, which a server uses
// only in development with no LICENSE_SECRET set. Production refuses to start
// without its own secret, so this key opens nothing there. It lasts a day, and
// is passed in DESIGN_FOR_AI_LICENSE without being printed.
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error("Give the command to run, for example: node scripts/record-demos.mjs --visual-style=glass");
const now = Math.floor(Date.now() / 1000);
const body = Buffer.from(JSON.stringify({ v: 1, id: "local-development", email: "local@example.test", plan: "pro-yearly", seats: 1, iat: now, exp: now + 86400 })).toString("base64url");
const signature = crypto.createHmac("sha256", "dev-only-secret-dev-only-secret-dev-only").update(body).digest("base64url");
const child = spawn(command, args, { stdio: "inherit", env: { ...process.env, DESIGN_FOR_AI_LICENSE: `dfa_${body}.${signature}` } });
child.on("error", (error) => { console.error(error.message); process.exit(1); });
child.on("exit", (code, signal) => process.exit(signal ? 1 : code ?? 1));
