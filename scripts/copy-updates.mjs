#!/usr/bin/env node
/** Copies the signed desktop update files into the web build right before deploying (never into the app bundle). */
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "apps/web/release/updates");
const to = join(root, "apps/web/dist/updates");
if (!existsSync(from)) {
  console.log("No desktop release files to publish (skipping).");
  process.exit(0);
}
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log(`Copied desktop update files into ${to}`);
