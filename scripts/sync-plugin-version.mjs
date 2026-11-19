import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

// Changesets bumps package.json, but the host and the release workflow read the
// version from plugin.json, so the two must never drift.
const { version } = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"));
const manifestPath = join(rootDir, "plugin.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

if (manifest.version !== version) {
  manifest.version = version;
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`plugin.json version set to ${version}`);
}
