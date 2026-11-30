# Development

Use the Node.js major version in [.node-version](../.node-version) and the pnpm
version in [package.json](../package.json), as CI does.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

The dev server uses port 60001 and the `/optio/` path.

Use normal `pnpm dev` for remote previews: it opts into Vite's experimental
bundled-dev mode to avoid source-module request waterfalls. Source edits currently
full-reload without preserving the in-memory Model, so unsaved input can
be lost. Use `pnpm dev --mode test` for the slower unbundled pipeline when testing
plugin behavior. This uses the same pipeline as the
tests; it does not substitute mock study data.
The dev server also shows the Effect UI DevTools overlay (`DevTools.layer` from
`@effect/ui-devtools`, a dev dependency provided only under `import.meta.env.DEV`,
so production builds omit it). `Ticked` is excluded from its history. Its WebMCP
tools are off (`webMcp: false`), and do not add its Vite plugin, MCP server or
`dispatch` option: those would let outside tools send Messages without the
consent described in [agent access](agent-access.md).
A dev-only middleware works around Vite's non-root-base
lazy-import bug ([#23216](https://github.com/vitejs/vite/issues/23216)); remove it
when the upstream fix is available and the real dev-store check passes.

With the dev server running, `node scripts/measure-dev-load.mjs http://localhost:60001/optio/`
measures a fresh browser's usable session setup with disabled HTTP cache and
250 ms simulated network latency. It reports request timing and fails above
50 requests. Run `node scripts/test-dev-store.mjs http://localhost:60001/optio/`
to check sample creation and persistence after reload. Both scripts accept
`CHROMIUM_PATH` for an existing Chromium executable. These use disposable storage.

Before submitting code changes:

```sh
pnpm exec playwright install --only-shell chromium
pnpm check
pnpm typecheck
pnpm lint:dead
pnpm licenses:check
pnpm test
pnpm build
pnpm test:e2e
pnpm audit --audit-level high
```

`pnpm install` runs `vp config`, which points Git at the Vite+ hook dispatcher
in `.vite-hooks`. Its [pre-commit](../.vite-hooks/pre-commit) hook runs
`pnpm check` and `pnpm test:unit`; browser, build and end-to-end checks stay in
CI. `pnpm exec vp hooks status` shows whether the hooks are active.
[scripts/commit-policy.mjs](../scripts/commit-policy.mjs) refuses agent shell
commands that skip the hook (`--no-verify`, `git commit -n`, `VP_GIT_HOOKS=0`,
`HUSKY=0`, `core.hooksPath`, `vp hooks disable`). It reads only the `git` and
`vp` commands in a shell command, so text that merely mentions a flag passes.
Amp loads it through `.amp/plugins/commit-guard.js` and Claude Code through
`.claude/settings.json`. It stops agents, not people: git honours every bypass
from a terminal, and CI runs the same checks on every pull request.

Tests only launch headless Chromium, so Playwright's headless shell is enough.
On a fresh Linux host, add `--with-deps` to install system dependencies too.
Other commands are in `package.json`.

## Lint limits and module size

`pnpm check` runs Vite+ format checking, type-aware Oxlint with the Effect rules
and the TSRS type check, all through the Effect wrapper (see
[Effect diagnostics](#effect-diagnostics)). For lint only, use
`pnpm exec effect-tsgo vp lint`. Effect UI ships
no lint plugin, so [scripts/lint/optio-plugin.mjs](../scripts/lint/optio-plugin.mjs)
adds Optio's own view and update rules: `optio/keyed-mapped-rows` (a mapped
`li`, `div`, `tr`, `article` or `section` whose item has an `id` needs
`.key(...)`), `optio/no-index-view-keys` (no key from a map callback's index)
and `optio/pure-update` (no browser globals such as `document` or
`localStorage` in `app/update.ts`, `app/*Update.ts`, `app/model.ts` or
`machine/`; clocks and randomness are already Effect rules). Its
`RuleTester` cases are in `optio-plugin.test.mjs`. When a review correction
keeps coming back, add a rule there rather than another line of prose.
Hand-maintained production code
is limited to 500 lines per file, 150 lines per function (both exclude blanks
and comments), 25 statements per function, complexity 15, nesting depth 4,
three parameters and three nested callbacks (four in feature command files,
where `Command.make` takes the command body as a call argument). Imports must come first, be unique
and avoid cycles; side-effect imports are restricted to CSS and font assets.

Split by responsibility and pass related configuration as an object. Do not
hide positional parameters inside rest tuples or split code into numbered
fragments just to meet limits. Keep stateful subscription ownership explicit.

Tests and stories are exempt from size/complexity limits, including this repo's
`.browser.ts` and `.e2e.mjs` tests; all other rules still apply. The generated
style table is exempt only from file length. Effect's `_tag` discriminator is
allowed. No blanket source or
registry-component exclusions are used.

`pnpm lint:dead` runs [fallow](https://docs.fallow.tools) with
[.fallowrc.json](../.fallowrc.json) and fails on unused files, exports and
dependencies, and duplicate export names. The config lists the real entry points
(the app entry, tests and scripts). It exempts exports of
the registry components in `src/components/ui`, and ignores the style preset table
and the registry `label` item, kept without a consumer for future forms. `src/store/modules.ts` and
`queries.ts` are exempt because they are read through the lazily imported module
namespace, which static analysis cannot follow. Packages loaded only by tools or
at runtime (`@effect/ui-devtools`, which the entry imports only for
development) are
ignored as dependencies, as is `@effect/language-service`: fallow 3.41+ reads
`tsconfig.json` plugin names as packages, but that name is served by the
Effect-patched checker, not by a package of its own. Prefer deleting an unused
export over adding an exemption.

## Effect diagnostics

TSRS is the only type checker: there is no `typescript` or `tsgo` dependency
(the `typescript` in the lockfile is an optional peer of Vite+). `pnpm check`
wraps Vite+ so its Oxlint runs the type-aware rules, the Effect ones included,
and the type check (`typeAware` and `typeCheck` in `vite.config.ts`) on the
Effect-patched TSRS; a type error fails it. `pnpm typecheck` runs the same
compiler on its own. Both use the builds shipped by `@effect/tsgo` without
modifying `node_modules`. Vitest uses the local `tsrs` executable for `src/**/*.test-d.ts` type tests;
normal runtime tests use Vite's transform. Editors
that support a custom language server can launch
`pnpm exec effect-tsgo tsrs --lsp --stdio` for Effect diagnostics. The patched
TSRS/Oxlint builds require glibc on Linux.

The Effect rules come from Oxlint's `effecttsgo` plugin, not from compiler
diagnostics: the `tsconfig.json` plugin entry sets `diagnostics: false` and
keeps only `allowedUnstableApis`. `vite.config.ts` turns on every rule of every
`@effect/tsgo/oxlint-presets` preset as an error, except:

- `experimental-api-usage` and `api-stability-leak` (maintainers preset): Effect
  UI is a public preview, so both flag every use of it.
- `missing-pipeable-signature`: dual (pipeable) signatures are for library
  APIs, and Optio's exported helpers are application code.

`allowedUnstableApis` lists the unstable modules Optio deliberately uses:
`@effect/vitest`, `effect/ai` (agent tools), the key-value stores, the browser
runtime and `effect/crypto`. Lint overrides:

- Tests and `vite.config.ts` turn off the effect-native rules for platform
  globals and native helpers (clock, IDs, promises, timers, console, Node
  built-ins, native Array/String/Object methods, synchronous Schema calls) and
  `strict-effect-provide`, since a test is the entry point of what it runs.
- `scripts/` turns off every Effect rule: they are plain Node scripts outside
  the TypeScript project.
- `schema-number` is off in `src/store/schema.ts`: its event schemas are
  persisted contracts.

The `effecttsgo` plugin name is cast in `vite.config.ts` because only
`effect-tsgo patch` adds it to Oxlint's config types; without it in `plugins`,
the Effect rules silently do not run.

Prefer fixing a diagnostic over suppressing it. When a native method must keep
its exact semantics, suppress that line with
`// @effect-diagnostics-next-line <rule>:off` and a reason. Random IDs come from
`IdRandom` (`src/lib/ids.ts`), a `Context.Reference` holding a `SecureRandom`
over Web Crypto. A Reference adds no requirement, so Commands draw IDs without
a services layer; tests provide a deterministic one.

## What tests establish

`pnpm test` runs the `unit` and `browser` (Chromium component) Vitest projects
from `vite.config.ts` concurrently; `pnpm test:unit` and `pnpm test:browser` run
one of them. Session browser tests use the production
view and update loop but mock the store client. Agent CRUD tests use the real
store on an in-memory journal (`src/store/testStore.ts`) and substitute browser
registration and human confirmation. Neither proves IndexedDB persistence, reload recovery, or native agent
compatibility. Browser tests mount through `src/app/testMount.ts` (the whole
app, or one view with the real update), and view tests render through
`HtmlScene` (`src/app/appScene.ts`, `src/web/features/viewScene.ts`).

`pnpm test:e2e` serves the production build on a temporary local port and uses
a disposable Chromium profile with real IndexedDB storage. It records a
session, restarts the browser during an edit, cancels the edit, reloads offline,
ends the session and checks the downloaded CSV. It also refuses IndexedDB in a
fresh context, checks the in-memory storage warning, and confirms nothing
reached IndexedDB. No stored user data or
deployed service is used. Before restarting during an edit, it waits for the
answer and rollback backup in the store and for its writes to be saved;
an input's DOM value alone does not prove durability. Page-leaving flushes
are best effort, so this journey does not promise immediate-reload durability.
Property tests (`it.prop` from `@effect/vitest`, inputs generated from Effect
Schemas) check rules that must hold for every input: time breakdowns account
for each task's time once and total 100%, CSV cells read back exactly and never
start a spreadsheet formula, a backup restores everything it wrote, and the
session machine keeps its rules for any sequence of events. When one fails, it
prints a shrunk input and a `Replay` token. `src/store/replay.test.ts` applies
random sequences of store events and checks the handler rules from
[architecture](architecture.md): a repeated event changes nothing, reopening
replays the journal into the same tables, one session stays live, tasks are
only spawned into it, at most one template is the default, first finish and
answer times win (also through edit-cancel), a restore keeps existing rows, no
answer is orphaned, and a write the journal refuses (storage full, or a tab killed before
the write finished) leaves no trace on screen or after reopening. Run it after
changing `store/materialize.ts` or `store/openStore.ts`.
`src/app/staleResults.test.ts` checks on screen that a store read delivered
after the route moved on, including a late "not found", does not replace or
close the open item. `src/store/*.browser.ts` check event-handler guards and
queries against a real in-memory store. The local production preview checks native WebMCP
discovery after declining, approving and revoking access with Chromium’s testing
flag. This does not exercise a hosted assistant or the origin-bound trial token.
Real Safari/mobile-device behavior still needs separate verification.

For interface changes, inspect affected states on phone, tablet and desktop,
including keyboard navigation and light/dark appearance. The screenshot helper
`node scripts/screenshots/tour.mjs /tmp/optio-tour` expects a production preview
on port 60002; set `OPTIO_URL` to override its base URL and `OPTIO_INIT_STORAGE`
(JSON, e.g. `{"optio-look":"studio"}`) to start with saved preferences. Screenshots need inspection
and are not substitutes for assertions.

Set `OPTIO_SCREENSHOTS=/tmp/optio-e2e pnpm test:e2e` to capture recording,
results and export states during the production journey. Inspect captures
before publishing them; use synthetic data only.

The README's motion piece comes from `node scripts/screenshots/promo.mjs docs/images`
after `pnpm build`. It serves the production build, restores a synthetic
backup through Settings, then drives the real app inside a branded stage (a
phone frame for setup and recording, a desktop frame for the time breakdown)
and encodes `promo.webp` (animated, about 800 kB) and `promo-still.webp`, the
poster the README shows under `prefers-reduced-motion`. It needs ffmpeg with
libwebp; the committed capture used Inter as the system sans-serif font. Optio
holds one tab lock per store, so the script opens the desktop frame only after
closing the phone frame. Set `OPTIO_PROMO_KEEP=1` to keep the raw frames for
inspection. Re-run it after visible UI changes and check a contact sheet of
frames before committing.

`pnpm test:e2e` ends with `pnpm test:a11y`, which also runs on its own after
`pnpm build`. [accessibility.e2e.mjs](../scripts/accessibility.e2e.mjs) runs
axe-core's WCAG 2.2 A/AA rules on the start, Templates, History, Settings and
runner screens of every look in light and dark (fresh sample data, phone
width). [lighthouse.e2e.mjs](../scripts/lighthouse.e2e.mjs) requires 100 for
accessibility, best practices and SEO on the four tab screens and fails
performance only below 80, since shared runners are noisy. It runs a pinned
`pnpm dlx lighthouse` rather than a dev dependency: Lighthouse's dependency tree
breaks the TSRS check's ES2023 library types and ships nothing. Both
complement `src/web/looks.test.ts`; neither replaces keyboard and
screen-reader checks.

### Agent UI reviews

Two optional agent skills review interface code against outside guidance.
Install them locally instead of committing them (the Google set vendors about
3 MB, mostly unrelated guides):

```sh
npx skills add GoogleChrome/modern-web-guidance
npx skills add vercel-labs/agent-skills --skill web-design-guidelines
```

`npx modern-web-guidance@latest legacy-scan src` flags legacy web-platform
patterns without installing anything. On 2026-11-26 it reported one candidate,
`dark-mode-toggle`, which does not apply: the `.dark` class already sets
`color-scheme`, an inline script applies the saved scheme before paint, and the
control lives in Settings. Vercel's checklist flags `transition-all` in the
registry components; that is upstream shadcn/ui anatomy, kept on purpose. Apply findings that fit the
[interface conventions](interface.md); the conventions win over generic
advice (for example, sentence-case buttons over title case).

## Performance audits

Audit a production build, not the dev server. With `pnpm build` complete and
`pnpm preview --port 60002` running, use:

```sh
pnpm dlx lighthouse@13.6.0 http://localhost:60002/optio/ --output=html --output-path=/tmp/optio-lighthouse.html
```

Set `CHROME_PATH` if Chrome is not discovered automatically.
Compare the same URL, browser and mobile throttling settings across repeated
cold runs; scores vary with host load. Startup changes must also preserve real
IndexedDB data across reloads and work offline after service-worker installation.

For repeatable application measurements, run:

```sh
node scripts/measure-production.mjs http://localhost:60002/optio/ /tmp/optio-performance.json
```

This uses disposable storage, three fresh-browser runs at 250 ms latency and
three unthrottled runs, service-worker-controlled reloads, and a 30-task
record/edit/reload journey. `OPTIO_PERF_RUNS`, `OPTIO_PERF_TASKS`, and
`CHROMIUM_PATH` override the defaults. It separates app render from usable
study controls and captures the request waterfall and main-thread long tasks.
Page-target CDP latency/byte totals do not fully cover workers or service-worker
precaching; interaction timings include Playwright overhead and are not INP.

The 2026-09-17 production baseline was about 0.69 s to render and 2.15 s to usable
controls at 250 ms latency, 0.19 s on a controlled reload, and 73 ms median to
record a task. Eager store loading and store-module preloading worsened cold
readiness to about 2.4 s; preloading Workbox did not reliably improve it. Those
experiments were reverted. On 2026-09-29, measured side by side on one host
against the previous `main`: first render stayed about 0.68 s and usable
controls about 2.1–2.2 s when the browser already had the former store's compiled SQLite Wasm
(the previous build measured 2.07–2.25 s the same way); a run that downloads
the 619 kB Wasm takes about 2.7–3.0 s at 250 ms latency. Unthrottled cold
readiness was about 1.2 s (previously 1.24–1.31 s), controlled reloads about
0.2–0.29 s, and recording a task about 92 ms median (previously 78 ms).
Startup JavaScript fell from 763 kB to 642 kB (about 232 to 198 kB gzip).
Re-measure rather than treating these orb measurements as mobile-device
performance targets.

With the same preview running, `node scripts/test-startup.mjs` checks that default
startup skips optional style presets, failed downloads leave the app usable,
saved styles restore, and unused presets remain available offline. A failed
module download needs a page reload before retrying because browsers cache the
failure for the document's lifetime. `OPTIO_URL` overrides the preview URL.

## Dependencies and generated assets

- The UI runs on Effect UI (`@effect/ui`, `@effect/ui-kit`; DevTools
  `@effect/ui-devtools`). It
  is a public preview with no npm release: all three install from the
  pkg.pr.new snapshot of Effect-TS/ui commit `7bff56b`, pinned by URL and
  lockfile hash. `pnpm-workspace.yaml` overrides `@effect/ui` and
  `@effect/ui-kit` to the same URLs, because ui-devtools peer-depends on
  them and they are not on npm. Bump all of them together by replacing the
  short SHA in `package.json` and `pnpm-workspace.yaml`, then run every check
  in this file: preview APIs can change between snapshots.
  The custom Record/Save shortcut ignores `keyCode` 229 when an IME clears
  `isComposing` too early. `web/features/templates/reportBody.ts` is the
  earlier standalone-component spike of the template report; the app renders
  the report from the root Model, and only its test mounts the spike.
- `@tanstack/table-core` 9.3.1 (MIT) derives the sorted and filtered rows of
  the History and Templates grids. v9 needs `coreReactivityFeature:
  storeReactivityBindings()` in its feature registry; only the sorting,
  column-filter and global-filter features are registered.
- Storage is `effect/eventlog` from Effect itself (see
  [architecture](architecture.md#storage-and-timing-constraints)); it is
  marked unstable and listed in `allowedUnstableApis`. On any Effect update,
  run `pnpm test:e2e` and `scripts/test-dev-store.mjs` to prove IndexedDB
  persistence.
- The Effect cohort is pinned to 4.1.5 across the app, within
  Effect UI's `^4.1.4` peers. UUIDs use `SecureRandom.uuidV4` from `effect/crypto`
  over Web Crypto's `getRandomValues`, not the full crypto layer.
  JSON boundaries use `Schema.fromJsonString`, preserving backup milliseconds,
  pretty printing and tolerant stored-option decoding. Verify runtime, browser
  and persistence tests before changing the cohort; companion packages must not
  advance independently.
- Vite+ 1.7.0 bundles Vitest 5.1.0 and Oxlint 1.94.0. The workspace catalog aligns the browser
  provider and runner with that bundled Vitest (not the newer standalone 5.1.1), and
  overrides `vite` to the matching Vite+ core alias. Since Vite+ 1.7.0 the core
  package carries its own version (`@voidzero-dev/vite-plus-core@8.3.8000`); take it
  from the `vite` dependency of `vite-plus`, and use the same version in
  `peerDependencyRules`. Its bundled-dev HMR runtime resolves through the core
  package's own export, so no standalone `rolldown` is needed. This does not
  replace the lazy-import base-path middleware.
  Use `vite-plus/test` and `vite-plus/test/browser` imports. The migration's
  asynchronous assertions were already awaited (including saved assertion
  promises); polling assertions retain their existing timeouts. Browser locators
  use explicit suffix patterns for task-count-prefixed sidebar buttons and an
  explicit partial match for the guide link with its subtitle. Keep the
  release-age guard without exemptions.
- `@opentelemetry/api` is a dev dependency, included in `optimizeDeps`, because
  Vitest's browser runner imports this optional peer from the optimized graph.
  It stays out of the shared vendor group to avoid a circular import.
- `@effect/tsgo` 0.73.2 supports Vite+ 1.7.0's Oxlint 1.94.0 and
  `tsrs@7.1.0-beta.tsrs2` (see [Effect diagnostics](#effect-diagnostics)). Keep
  the direct TSRS pin aligned with Vite+ and check the Effect support matrix
  before updating either. Do not infer compatibility from npm's `latest` tag.
- pnpm 12.21.0 is pinned. Use it for the two-document lockfile and verify a
  frozen install. External scanners must read the app graph, not only the
  package-manager document.
- Transitive updates include the serialize-javascript 7.1.3 security fix.
  Workbox still brings glob 11/minimatch 10 (two moderate advisories) and
  deepmerge 4 (one low advisory with no published fix). Do not force unreviewed
  cross-major overrides into the service-worker build; recheck upstream updates.
- Dependabot proposes grouped lockfile and GitHub Actions updates, waiting a
  day after each release to match pnpm's release-age guard. Exact manifest pins
  and workspace overrides need deliberate coordinated updates.
- License artifacts are generated, not committed, so Dependabot PRs need no
  regenerated files. Read the `License changes` job summary before merging; a
  failing `License artifacts` step (unknown license, missing text, or a reviewed
  fallback whose version moved) needs a maintainer.
  Audit includes development dependencies because they can affect shipped code.
- Registry components are project-owned copies. Review upstream changes before
  replacing them; preserve the [interface conventions](interface.md).
- Component style presets live in `src/web/stylePresets.ts`. Edit them by hand
  and check each preset in the browser tests (`presentation.browser.ts`).
- Regenerate PNG app icons with `node scripts/gen-icons.ts` (Node 24 runs the TypeScript
  directly). They follow `public/icon.svg`; maskable icons keep the glyph in the safe zone.

## Deployment

[Checks](../.github/workflows/checks.yml) runs the `validate` job on every pull
request targeting `main`: dependency and license audits, lint, types, unit and
browser tests, a production build, and E2E checks. It has read-only permissions
and cannot deploy. Branch protection requires the `validate` job name.

Workflows share two local composite actions. [Setup](../.github/actions/setup/action.yml)
installs pnpm, Node.js from `.node-version` and locked dependencies, and
optionally Playwright's headless Chromium shell, cached per Playwright version.
[Validate](../.github/actions/validate/action.yml) holds the check list used by
Checks and Release assurance. Its checks keep running after an earlier failure,
so one run reports every problem; E2E runs only after a successful build, and
the build itself rejects stale license artifacts. Every job has a timeout.

[Deployment](../.github/workflows/deploy.yml) runs only on pushes to `main`,
lints, type-checks and builds that exact commit, and uploads its Pages
artifact. Deployments queue rather than cancel one another. A separate deployment
job has Pages/OIDC write permissions; the build job does not. There is no manual
deployment trigger. The `/optio/` base path and service-worker settings live in
[vite.config.ts](../vite.config.ts).

For a fresh repository, set **Settings → Pages → Build and deployment → Source
→ GitHub Actions**. Optio is a browser-only SPA (`BrowserHost.mount`, no
server rendering): upload `dist`. Routes use URL fragments,
so refreshing `/optio/#/history` requests `/optio/` and needs no Pages rewrite.

Deployment relies on [branch protection](#maintainer-security-and-releases):
the push trigger also deploys direct pushes, without running the PR checks.
Keep contributor builds on `pull_request`, not privileged `pull_request_target`.

The current pre-release starts a fresh `optio` journal and does not migrate
older stores. Export any wanted pre-release results using the old build before
updating. Once data compatibility is promised, treat event and table changes as
migrations rather than renaming the store.

## CSV exports

The interface has one **Export CSV** action. It automatically prefixes
formula-like headings and values with an apostrophe inside a quoted cell.
This changes those exported cells, not stored observations; scripts reading
the CSV may see the added apostrophe.
It covers leading formula characters, their full-width variants, and leading
whitespace/control characters that can hide a formula.

No CSV mitigation is universal across spreadsheet applications. Re-saving can
remove protection; see [OWASP's CSV guidance](https://owasp.org/www-community/attacks/CSV_Injection).
Existing agent export actions remain raw unless `spreadsheetSafe: true` is set.

## Project history

Optio is a web implementation of an earlier Swift time-study app. The public
Git history preserves the web implementation and its later redesign.

## Public metadata and agent discovery

`index.html` contains static Open Graph metadata (Facebook, Reddit and other
link previews), X large-image card metadata, and WebApplication structured data.
Use `https://mariusom.github.io/optio/` when sharing. Hash routes and local study
IDs have no separate public previews; never put study data in social metadata.
The 1200×630 `public/social-card.png` is a typography-only sharing asset, not an
app screenshot. Keep its dimensions and alt text in sync with the HTML.

After `pnpm build`, run `node scripts/test-public-metadata.mjs`; it starts and
closes a temporary preview and also runs as part of `pnpm test:e2e`.
The check uses JavaScript-disabled
Chromium and verifies metadata, image dimensions, structured data, and deployed
discovery paths. `OPTIO_URL` overrides the preview URL. After deployment, use
Facebook's Sharing Debugger and X's card tools to request fresh previews where
available; platforms including Reddit may cache old previews or omit cards.

The app links to `llms.txt`, a public agent guide, a sitemap, and an AI Catalog
using `rel="ai-catalog"`. The catalog describes documentation, not a public MCP
server. Update the guide when the agent contract changes. Static Markdown is an
explicit alternative resource, not HTTP content negotiation.

GitHub Pages project sites cannot publish origin-root `robots.txt` or
`.well-known` files from this repository, or set arbitrary response headers.
Files under `/optio/` do not replace origin-root resources. Full control of
crawler policies and security headers requires control of the origin and a
host that supports those settings. A custom domain alone does not add header
configuration to GitHub Pages.

For tool usage, consult [Vite+](https://vite.plus),
[pnpm](https://pnpm.io), and [Vitest browser testing](https://vitest.dev/guide/browser/).

## Third-party source

The [architecture](architecture.md) describes the runtime libraries; the
[interface conventions](interface.md) describe the copied registry components.
[Third-party notices](https://mariusom.github.io/optio/THIRD_PARTY_NOTICES.txt)
preserve their applicable license text and attribution and ship with the
production build. Keep those notices when updating vendored code.

`scripts/license-assurance.mjs` collects installed production dependency
licenses and notices, plus PWA/Workbox/Rollup distribution contributors, into
`public/THIRD_PARTY_NOTICES.txt` and
[`dependency-inventory.json`](https://mariusom.github.io/optio/dependency-inventory.json).
Both are gitignored: `pnpm dev` and `pnpm build` regenerate them from the
installed packages, and `pnpm licenses:generate` does so on its own. Generation
fails on unknown licenses and missing texts, so the build does too.
`pnpm licenses:check` tests the collector and runs the same validation without
writing. In CI, the `License changes` step compares the inventory with the
deployed one and writes added packages, license changes and changed license or
notice texts to the job summary, separately from version-only bumps. It is
informational; review it on dependency PRs. The service worker precaches both
artifacts, and the production E2E journey checks that they remain available
offline.

The inventory includes installed production packages, even those absent from
the browser bundle, and it is a conservative superset: upstream manifests can
declare build- or test-only packages as production dependencies. Its MPL-2.0
entry is Lightning CSS, a build tool; Optio's own code remains MIT-licensed.
License classes that appear only in dev-only packages are listed in the
collector and rejected if they reach the inventory, so review such a failure
instead of widening `knownLicenses`. Review new bundle-generating tools and
embedded assets manually. The check cannot detect copied source, so update
provenance when refreshing registry components or adding adapted code and
assets. `licenses/copied-source-and-runtime-notices.txt` is included in full in
the generated notices: keep it free of version pins and generated data, and
record every patched dependency there. The reviewed fallbacks also cover the exact Vite+ and Yuku native package
versions on their advertised platforms, plus sirv and @polka/url. Missing package license files require a
version-scoped, reviewed fallback in `licenses/reviewed-fallbacks` with
provenance in the collector. Do not extend a fallback to a new version without
checking upstream. Do not edit generated notices by hand.

`cn` is the Shadcn class-merging package (`shadcn-ui/cn`). `tw-animate-css`
provides the imported components' composable enter/exit, fade, slide and zoom
utilities; Tailwind's built-in spin/pulse/bounce utilities do not replace them.

## Maintainer security and releases

Dependabot proposes updates Mondays at 09:00 Europe/London; review them weekly,
with critical security fixes handled immediately. Exact pins and overrides
still need deliberate updates. Verify compatibility with pnpm's two-document
lockfile using a successful lockfile-changing PR and a frozen install. A green
bot job alone does not prove that dependency updates work.

The security workflow adds PR/push CodeQL checks and Monday 08:00 UTC dependency
audits (including development dependencies). The audit reads the lockfile
without installing packages. CodeQL skips PRs that change only Markdown or
`docs/`, and a new PR push cancels its superseded analysis. It never deploys. Check the first
GitHub runs after merging: local workflow linting cannot verify GitHub's security
permissions. Avoid enabling CodeQL default setup alongside this advanced
workflow. Review failed scheduled jobs and maintain security-alert notifications.

In GitHub settings:

- Enable private vulnerability reporting, Dependabot alerts/security updates,
  secret scanning and push protection.
- Protect `main`: require PRs, `validate`, up-to-date branches and resolved
  conversations; block force pushes and deletion, with no bypass actors.
- Use zero required approvals while maintaining solo, or one when another
  reviewer is available. Test a contributor PR before requiring more checks.

Workflow files don't configure these settings.

The manual **Release assurance** workflow runs only on `main`. It validates,
builds and uploads a `dist` archive and checksum, then attests the archive in a
separate job. Build and test steps have no attestation/OIDC write permissions.
Running it publishes the artifact and provenance to GitHub, but does not deploy,
tag or create a release.

For a release, record the tested commit, version, user-visible changes and data
compatibility caveats. Check offline updates, exports/recovery, keyboard access
and real target browsers. Download the archive and `SHA256SUMS` from the same successful
Release assurance run. Verify before extracting, replacing `<commit>` below
with that run's complete commit ID:

```sh
sha256sum --check SHA256SUMS
gh attestation verify "optio-dist-<commit>.tar.gz" --repo mariusom/optio
```

Check that the verification output identifies the expected workflow and source
commit. The checksum detects changes; the attestation identifies the build's
origin. Browsers don't verify these attestations when installing the PWA.
