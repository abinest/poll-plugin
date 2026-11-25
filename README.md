# poll-plugin

An abinest plugin. It has:

- a **server entry** (`src/plugin.ts`) with a session-bound `GET /ping` route and a `/poll-plugin` slash command that replies in the room as Poll Plugin,
- a **panel entry** (`src/ui.ts`) that adds a button to the room header,
- **Prisma storage** in the plugin's own Postgres schema `p_poll_plugin`: the command records each call.

New to plugins? Start with the [quickstart](https://abinest.github.io/docs/plugins/quickstart). The [manifest reference](https://abinest.github.io/docs/plugins/manifest) describes each `plugin.json` field.

## Commands

| Command                   | Description                                          |
| ------------------------- | ---------------------------------------------------- |
| `pnpm build`              | Builds the plugin (`abinest build`)                  |
| `pnpm dev`                | Rebuilds on change (`abinest watch`)                 |
| `pnpm run pack`           | Produces `out/<id>-<version>.tgz` and `.sha256`      |
| `pnpm test`               | Runs the tests                                       |
| `pnpm lint` / `typecheck` | ESLint / type check                                  |
| `pnpm changeset`          | Adds a changeset                                     |
| `pnpm changeset:version`  | Bumps the version and CHANGELOG, syncs `plugin.json` |
| `pnpm release`            | Creates the `X.Y.Z` tag and pushes it to `origin`    |

Use `pnpm run pack`, not `pnpm pack`: the latter is pnpm's own command and builds an npm tarball.

Run `pnpm run db:generate` after a fresh clone and after every change to `prisma/schema.prisma`. `abinest` never generates the Prisma client for you. Create new migrations with `pnpm exec abinest migrate --create-only --name <name>`.

## Setup

The `@abinest/*` packages are on GitHub Packages. To install locally, sign in with a token that has `read:packages`:

```sh
export NODE_AUTH_TOKEN=<token>
echo "//npm.pkg.github.com/:_authToken=\${NODE_AUTH_TOKEN}" >> ~/.npmrc
pnpm install
```

See [Packages](https://abinest.github.io/docs/reference/packages) for details.

### Linking a local abinest checkout

To develop against unreleased `@abinest/*` packages, create a `.pnpmfile.cjs` that rewrites them to `link:` paths of your checkout. The file is gitignored, so CI never sees it.

```js
const path = require("node:path");

const repo = process.env.ABINEST_REPO ?? path.join(__dirname, "../../../abitrack");

function linkAll(deps) {
  for (const name of Object.keys(deps ?? {})) {
    if (name.startsWith("@abinest/")) {
      deps[name] = `link:${path.join(repo, "packages", name.slice("@abinest/".length))}`;
    }
  }
}

module.exports = {
  hooks: {
    readPackage(pkg) {
      linkAll(pkg.dependencies);
      linkAll(pkg.devDependencies);
      return pkg;
    },
  },
};
```

## Release

1. Add a changeset with `pnpm changeset`, pick the bump type and write the summary. Commit the generated file.
2. Run `pnpm changeset:version`. It updates `package.json` and `CHANGELOG.md`, and sets the `plugin.json` version to the same value.
3. Commit: `git commit -am "Release X.Y.Z"`. The working tree must be clean.
4. Run `pnpm release`. It stops if the `package.json` and `plugin.json` versions differ, then creates the `X.Y.Z` tag and pushes `HEAD` and the tag.
5. [`release.yml`](./.github/workflows/release.yml) calls the shared workflow in [`abinest/gh-actions`](https://github.com/abinest/gh-actions). It attaches the archive and its checksum to the GitHub Release.

To get the plugin listed in the registry, add the `abinest-plugin` topic to the repository. See [Publishing to the registry](https://abinest.github.io/docs/plugins/publishing-to-registry).

## License

[Apache-2.0](./LICENSE)
