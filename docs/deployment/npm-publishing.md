# npm Publishing — what ships and what doesn't

This document is the source of truth for the **published-tarball contract**:
what files land in the npm tarball, what is intentionally excluded, and the
guardrails that enforce both.

## What ships

Allow-list declared in [`package.json`](../../package.json) under `files`:

| Pattern          | Purpose                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `dist/**/*.js`   | Compiled ES/CJS bundles, code-split chunks, and worker entry under `dist/assets/`.          |
| `dist/**/*.mjs`  | ESM chunk variants emitted alongside the `.cjs.js` files.                                   |
| `dist/**/*.css`  | Pre-built stylesheet (`netlab.css`).                                                        |
| `dist/**/*.d.ts` | Flat TypeScript declarations emitted by `vite-plugin-dts`. Top-level entry is `index.d.ts`. |
| `bin/*.mjs`      | CLI entry (`netlab-run`). Wired via the `bin` field.                                        |

The `files` field is an explicit allow-list (no top-level `dist` or `bin`
globs). Anything emitted under `dist/` that does not match an entry above is
silently excluded by npm. This protects the tarball from accidental bloat when
new build steps emit alongside the canonical outputs.

`package.json` also declares `sideEffects` for the published layer-registration
entries only:

- `./dist/layers/*/index.js`
- `./dist/layers/*/index.cjs.js`
- `*.css`, so a bundler that trusts `sideEffects` (webpack in production mode)
  keeps `import '@koseki2580/netlab/netlab.css'` instead of dropping it

The facade entry (`netlab`) remains tree-shakeable; importing a layer subpath is
what intentionally registers that layer.

The same field also includes source-only registration modules under `src/` so
the repository's own Vite/esbuild builds do not prune bare imports such as
`src/layers/registerAllLayers.ts`, `src/layers/registerForwarders.ts`, or the
sandbox edit reducer registry. It also keeps source registry aggregators such as
`src/scenarios/index.ts` and `src/tutorials/index.ts`, whose module bodies
register built-ins. Those source paths are not shipped in the npm tarball.

## What is intentionally excluded

The build configuration excludes these from declaration emission so they never
land in `dist/`:

- `src/**/*.test.{ts,tsx}` and `src/**/*.spec.{ts,tsx}`
- `src/**/*.stories.{ts,tsx}`
- `src/**/__tests__/**` and `src/**/__properties__/**`

Source maps (`*.d.ts.map`, `*.js.map`) are not emitted either:
`tsconfig.build.json` does not set `declarationMap`, and Vite's library build
does not produce `.js.map` for the public bundle.

Excluded by the `files` allow-list (would have been shipped otherwise):

- `*.ts` / `*.tsx` source files
- `*.map` files of any kind
- Anything outside `dist/` and `bin/` (e.g. `agents/`, `plan/`, `docs/`)

## Size budgets

Enforced by [`scripts/check-published-tarball.mjs`](../../scripts/check-published-tarball.mjs).

| Metric         | Budget      | 2026-05-20 | 2026-12-06 |
| -------------- | ----------- | ---------- | ---------- |
| Packed bytes   | ≤ 1,572,864 | 620,274    | 1,375,551  |
| Unpacked bytes | ≤ 6,291,456 | 2,571,689  | 5,071,169  |
| Entry count    | ≤ 1,600     | 575        | 1,301      |

Budgets are intentionally above the current values — leave headroom for
new features without forcing every PR to re-baseline. Tighten only when a
regression forces a deliberate decision.

On 2026-12-06 the unpacked budget went from 4,194,304 to 6,291,456 bytes and
the entry count from 1,200 to 1,600. The growth since May is shipped surface,
not stray files: the learning, sandbox and assessment components and the
Japanese catalogs (999 of the 1,301 entries are `.d.ts` declarations, 260 of
them for `i18n`). At the same time `@maxgraph/core` and `react/jsx-runtime`
stopped being bundled and the CLI became minified (559 KB → 281 KB), so the
packed size stayed under its original budget.

## Forbidden paths

The check script fails the build if any of these patterns appears in the
tarball:

- `dist/test/**`, `dist/temp/**`
- `dist/**/*.test.{js,mjs,d.ts}` — would indicate the build-config exclusion regressed
- `**/*.map`
- `.env*`
- `src/**` — published packages must never expose raw source

## Running the check locally

```bash
npm run build
npm run tarball:check
```

The script wraps `npm pack --dry-run --json` and asserts the budgets and the
forbidden-path list. It also verifies that every path declared by `main`,
`module`, `types`, `bin`, and `exports` is present in the packed artifact. CI
currently runs this as a non-blocking notice; promote it to a blocking gate
after the budget has been reviewed on at least one published artifact change.

## Package name and access

The package is published as **`@koseki2580/netlab`**: the unscoped name
`netlab` belongs to an unrelated package on npm. `publishConfig.access` is
`public`, which a scoped package needs to be installable by anyone. Users
import `@koseki2580/netlab`, its subpaths (`@koseki2580/netlab/layers/l3-network`,
…) and the stylesheet `@koseki2580/netlab/netlab.css`. Inside this repository
the demo still resolves the bare `netlab` through a Vite alias.

`react`, `react-dom` (peers), `zustand` and `@maxgraph/core` (dependencies)
are external in the library build, subpaths included (`react/jsx-runtime`). A
bundled `react/jsx-runtime` calls `require('react')`, which throws under ESM:
every `import` of the package failed that way until 2026-12-06.

## Consumer install check

[`scripts/check-consumer-install.mjs`](../../scripts/check-consumer-install.mjs)
(`npm run consumer:check`, after `npm run build`) packs the tarball, installs
it with React 18 into an empty project, and then:

- loads every entry in `exports` with both `import` and `require` (a stylesheet
  only has to resolve);
- type-checks an import of every entry point under `moduleResolution`
  NodeNext (with `type` `module` and `commonjs`), Bundler and Node10. Node10
  ignores `exports`; `typesVersions` points it at the subpaths' declarations;
- type-checks the README's TypeScript samples against the installed package
  (a sample containing `// ...` is a fragment and is skipped);
- runs each `bin` through `node_modules/.bin` and expects `--version` to print
  the package version.
- before packing, checks that no built file starts a worker from a
  root-absolute URL, that no worker file is left under `dist/assets/`, and that
  the entry's eager closure does not hold the worker (REQ-540, TC-3310);
- installs the tarball with React 18 and the repository's Vite into a second
  project, a small app that renders `NetlabProvider`, `SimulationProvider` and
  `NetlabCanvas` and sends a packet with `useSimulation().sendPacket`; in
  headless Chromium (Playwright from this repository) it expects a worker to
  start, the trace to be delivered and no `[netlab]` warning, under the Vite dev
  server and under `vite build` + `vite preview` (REQ-541, TC-3311, TC-3312).
  The worker once loaded from `/assets/worker.entry-<hash>.js`, which a
  consumer's site does not serve: every consumer's packets failed while every
  in-repo test passed.

CI runs it as a blocking step. It needs network access for the dependencies
and a Playwright Chromium (`npm run e2e:install`).

## Publishing

Releases go out from GitHub Actions
([`.github/workflows/release.yml`](../../.github/workflows/release.yml)) when a
version tag is pushed:

```bash
# on main, with everything committed and pushed
npm version patch          # or minor / major / prerelease --preid beta
git push --follow-tags     # pushes the commit and the vX.Y.Z tag
```

`npm version` bumps `package.json`, commits, and tags `vX.Y.Z`. The workflow then:

1. fails unless the tag equals `v` + the `package.json` version, the tagged
   commit is on `main`, and that version is not on npm yet;
2. runs lint, type check, i18n parity, TC traceability and the unit tests;
3. builds and runs `tarball:check` and `consumer:check`;
4. **stages** the version with `npm stage publish --provenance --access public`
   (npm 11.15.0 or later) and lists the staged versions in the run summary;
5. creates a GitHub Release for the tag with generated notes.

A staged version is not public. A maintainer approves it with 2FA:

```bash
npm stage list @koseki2580/netlab      # find the stage id
npm stage approve <stage-id>           # prompts for the 2FA code
```

`npm stage download <stage-id>` fetches the tarball for a look first.

A version with a hyphen (`1.2.0-beta.1`) is published under the `next`
dist-tag and marked as a pre-release, so `npm install` keeps resolving the
last stable version.

### One-time setup

- **npm token:** create a granular access token on npmjs.com with **Read and
  write (stage only)** for the `@koseki2580` scope, and store it as the
  repository secret `NPM_TOKEN`. npm rejects a direct `npm publish` with such a
  token, so a leaked token cannot make a version public by itself.
- **Or trusted publishing:** after the package exists, add this repository and
  `release.yml` as a trusted publisher in the package settings on npmjs.com.
  The workflow already grants `id-token: write`. Trusted publishing publishes
  directly (OIDC tokens cannot run `npm stage`), so switching to it means
  changing the stage step back to `npm publish`.

A failed run stages nothing unless it failed after the stage step; if only
the GitHub Release step failed, create the release by hand from the tag. A
run that failed before staging can be re-run as is. A version that reached npm cannot be published again: bump
the version and tag anew.

### By hand

```bash
npm login                 # once, as the owner of the @koseki2580 scope
npm publish               # prepublishOnly: build, tarball:check, consumer:check
```

Use `npm publish --dry-run` to see what would be sent.

## When to update this document

- Adding a new build artifact category (e.g. JSON manifest, sourcemaps, images)
  → extend the `files` allow-list and add a row to **What ships**.
- Loosening a budget → record the new ceiling and the justification in the same
  PR that loosens it.
- Adding a forbidden path category → add it to the **Forbidden paths** list and
  to `FORBIDDEN_PATH_PATTERNS` in the check script.
