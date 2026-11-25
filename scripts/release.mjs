import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "..");

function run(command) {
  console.log(`$ ${command}`);
  execSync(command, { cwd: rootDir, stdio: "inherit" });
}

function capture(command) {
  return execSync(command, { cwd: rootDir, encoding: "utf8" }).trim();
}

function readVersion(file) {
  return JSON.parse(readFileSync(join(rootDir, file), "utf8")).version;
}

const version = readVersion("package.json");

if (!/^\d+\.\d+\.\d+(-[\w.-]+)?$/.test(version)) {
  console.error(`Invalid version in package.json: ${version}`);
  process.exit(1);
}

const manifestVersion = readVersion("plugin.json");
if (manifestVersion !== version) {
  console.error(
    `plugin.json version ${manifestVersion} does not match package.json ${version}. ` +
      "Run `pnpm changeset:version` or `pnpm sync-version` and commit.",
  );
  process.exit(1);
}

const tag = version;

if (capture("git status --porcelain")) {
  console.error("Working tree is not clean. Commit or stash changes before releasing.");
  process.exit(1);
}

try {
  capture(`git rev-parse -q --verify refs/tags/${tag}`);
  console.error(`Tag ${tag} already exists.`);
  process.exit(1);
} catch {
  // Tag does not exist yet.
}

run(`git tag -a ${tag} -m "Release ${tag}"`);
run("git push origin HEAD");
run(`git push origin ${tag}`);
console.log(`Released ${tag}`);
