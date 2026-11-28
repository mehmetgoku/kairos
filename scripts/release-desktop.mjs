#!/usr/bin/env node
/**
 * Builds, signs and publishes a new desktop version for the in-app updater.
 *   node scripts/release-desktop.mjs 0.2.1 "What changed"
 * Then `pnpm ship` to put it online (this script does not deploy by itself).
 *
 * Needs the private signing key at ~/.tauri/kairos.key (see README). Never commit it.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tauriDir = join(root, "apps/web/src-tauri");
// Kept OUT of apps/web/public on purpose: public/ is bundled into the app itself, so every release would embed the previous one.
const updatesDir = join(root, "apps/web/release/updates");
const SITE = process.env.KAIROS_SITE ?? "https://kairos.focusdeck.workers.dev";

const [version, ...noteWords] = process.argv.slice(2);
const notes = noteWords.join(" ").trim() || `Kairos ${version}`;
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error('Usage: node scripts/release-desktop.mjs <x.y.z> "release notes"');
  process.exit(1);
}

const confPath = join(tauriDir, "tauri.conf.json");
const conf = JSON.parse(readFileSync(confPath, "utf8"));
const cmp = (a, b) => a.split(".").map(Number).reduce((r, n, i) => r || n - Number(b.split(".")[i]), 0);
if (cmp(version, conf.version) < 0) {
  console.error(`Version ${version} is older than the current ${conf.version}; updates only move forward.`);
  process.exit(1);
}

const keyPath = process.env.TAURI_SIGNING_PRIVATE_KEY_PATH ?? join(homedir(), ".tauri/kairos.key");
if (!existsSync(keyPath)) {
  console.error(`Signing key not found at ${keyPath}. Without it an update cannot be signed.`);
  process.exit(1);
}

// 1. bump versions
conf.version = version;
writeFileSync(confPath, JSON.stringify(conf, null, 2) + "\n");
const cargoPath = join(tauriDir, "Cargo.toml");
writeFileSync(cargoPath, readFileSync(cargoPath, "utf8").replace(/^version = "[^"]+"/m, `version = "${version}"`));

// 2. build + sign
const env = { ...process.env, TAURI_SIGNING_PRIVATE_KEY: readFileSync(keyPath, "utf8"), TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? "" };
const build = spawnSync("pnpm", ["--filter", "@focusdeck/web", "exec", "tauri", "build", "--bundles", "app"], { cwd: root, env, stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

// 3. collect artifacts
const bundle = join(tauriDir, "target/release/bundle");
const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
const tarball = join(bundle, "macos/Kairos.app.tar.gz");
const sigFile = `${tarball}.sig`;
const appDir = join(bundle, "macos/Kairos.app");
for (const f of [tarball, sigFile, appDir]) if (!existsSync(f)) { console.error(`Missing build output: ${f}`); process.exit(1); }

mkdirSync(updatesDir, { recursive: true });
for (const f of readdirSync(updatesDir)) rmSync(join(updatesDir, f)); // keep only the current release online
const tarName = `Kairos_${version}_${arch}.app.tar.gz`;
copyFileSync(tarball, join(updatesDir, tarName));

// installer image for first-time installs. Built with hdiutil (no Finder scripting, so it also works headless).
const stage = mkdtempSync(join(tmpdir(), "kairos-dmg-"));
spawnSync("cp", ["-R", appDir, join(stage, "Kairos.app")], { stdio: "inherit" });
symlinkSync("/Applications", join(stage, "Applications"));
const dmgOut = join(updatesDir, `Kairos_${version}_${arch}.dmg`);
const mk = spawnSync("hdiutil", ["create", "-volname", "Kairos", "-srcfolder", stage, "-ov", "-format", "UDZO", dmgOut], { stdio: "inherit" });
rmSync(stage, { recursive: true, force: true });
if (mk.status !== 0) console.warn("Could not create the .dmg; the update itself is unaffected.");

// 4. manifest the app reads
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: { [`darwin-${arch}`]: { signature: readFileSync(sigFile, "utf8").trim(), url: `${SITE}/updates/${tarName}` } },
};
writeFileSync(join(updatesDir, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");

console.log(`\nReleased ${version} for darwin-${arch}.\nFiles are in apps/web/release/updates/. Publish them with:  pnpm ship`);
