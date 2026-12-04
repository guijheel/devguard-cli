# DevGuard rules

Every rule has a stable id, a default severity and a documentation anchor equal to its id.

| Id                                                                            | Severity | Category     | Title                                        |
| ----------------------------------------------------------------------------- | -------- | ------------ | -------------------------------------------- |
| [`unused-dependency`](#unused-dependency)                                     | warning  | dependencies | Unused dependency                            |
| [`missing-dependency`](#missing-dependency)                                   | error    | dependencies | Missing dependency                           |
| [`duplicate-dependency`](#duplicate-dependency)                               | warning  | dependencies | Potentially duplicated dependency            |
| [`oversized-dependency`](#oversized-dependency)                               | info     | dependencies | Oversized dependency                         |
| [`unresolved-import`](#unresolved-import)                                     | error    | imports      | Unresolved import                            |
| [`computed-dynamic-import`](#computed-dynamic-import)                         | info     | imports      | Computed dynamic import                      |
| [`unused-script`](#unused-script)                                             | info     | scripts      | Unused npm script                            |
| [`typescript-strict-disabled`](#typescript-strict-disabled)                   | warning  | typescript   | TypeScript strict mode disabled              |
| [`typescript-missing-tsconfig`](#typescript-missing-tsconfig)                 | warning  | typescript   | Missing tsconfig                             |
| [`typescript-unresolved-paths`](#typescript-unresolved-paths)                 | warning  | typescript   | Unresolved TypeScript path alias             |
| [`typescript-legacy-module-resolution`](#typescript-legacy-module-resolution) | warning  | typescript   | Legacy module resolution with modern modules |
| [`missing-package-metadata`](#missing-package-metadata)                       | info     | metadata     | Incomplete package metadata                  |

## Configuring rules

Every rule id in this document is accepted by `devguard.config.json`: a rule can be disabled
(`enabled: false` or `ignoreRules`), given a fixed severity, and — for `unused-dependency` and
`oversized-dependency` — given options. CLI equivalents are `--ignore-rule <id>` and
`--severity`, and CLI arguments always win over the file. Severities listed here are defaults;
the configuration file may change what is reported, but never how a rule detects findings.

See [`CONFIGURATION.md`](CONFIGURATION.md) for the schema, precedence and glob semantics.

## `unused-dependency`

**Severity:** warning · **Category:** dependencies

**Reports:** a package declared in `dependencies` or `devDependencies` that is never imported and is
not referenced by a script, a configuration file or a CI workflow.

**How it decides:** a dependency counts as used when any of the following is true.

- It is imported from any scanned file — including tests, generated files and files of other
  workspace packages (root dependencies are frequently hoisted for the whole monorepo).
- It is referenced in a script command, a tool configuration, a CI workflow, a Dockerfile or a
  Makefile.
- It is an ESLint, Babel, Prettier or PostCSS plugin referenced by shorthand
  (`eslint-plugin-react` is configured as `react`, `@scope/eslint-plugin-x` as `@scope/x`).
- It is `typescript` and the project has a tsconfig.
- It is a package a detected framework requires (`next`, `react`, `react-dom` for Next.js;
  `expo`, `react`, `react-native`, `react-dom` for Expo).
- It is an `@types` package for a package that is imported, listed in a tsconfig `types` array, or
  auto-included because a tsconfig omits `types`.
- Its installed copy exposes a `bin`, so it is used as a command-line tool.
- It is an auto-loaded plugin whose activating flag appears in a script: `@vitest/coverage-*` with
  `--coverage`, `@vitest/ui` with `--ui`.

**Limitations:** peer dependencies and optional dependencies are never checked. `workspace:`
dependencies are skipped. The rule stays silent when the scan is truncated, because usage cannot be
established then. It also stays silent when ignore patterns may exclude source files (for example
`src/generated/**`), because an ignored import cannot be counted; ignoring only build output such
as `dist/**` or `coverage/**` does not disable the rule, and the report explains any skip. A package
loaded only through reflection, a shell command outside `package.json` or a runtime path cannot be
detected; list it under `rules["unused-dependency"].options.ignore` instead.

**Recommendation:** confirm the package is not used by a tool, then remove it with the package
manager.

## `missing-dependency`

**Severity:** error · **Category:** dependencies

**Reports:** a bare import whose package is not declared in the `package.json` that owns the file.

**How it decides:** every import is mapped to the package that owns the importing file. Imports of
Node.js builtins, `node:` specifiers, `#` subpath imports, virtual modules (`virtual:`, `data:`,
`http:`, `file:`), TypeScript path aliases and workspace packages are excluded. In a monorepo, a
package declared at the workspace root is accepted, because the install is hoisted. Findings that
come only from test or configuration files are reported as warnings: they usually mean a dev
dependency is missing rather than a runtime dependency.

**Limitations:** an undeclared package that is installed only as a transitive dependency is
reported — that is intentional, it is a phantom dependency. Packages referenced through a build
tool alias that DevGuard cannot read (for example a custom Jest `moduleNameMapper`) may be reported
even though the build resolves them.

**Recommendation:** add the package to `dependencies` (or `devDependencies` when only tooling
needs it), or remove the import.

## `duplicate-dependency`

**Severity:** warning · **Category:** dependencies

**Reports:** the same package declared both in `dependencies` and `devDependencies`, or declared
with different version ranges by different workspace packages.

**How it decides:** within one manifest, the duplicate section check looks only at
`dependencies` + `devDependencies`. The `peerDependencies` + `devDependencies` pair is a legitimate
and common pattern and is not reported. Across a monorepo, every distinct range for the same
package name is collected; two or more distinct ranges produce one finding, with the manifest of
each declaration listed.

**Limitations:** ranges are compared as written, so `^1.2.3` and `>=1.2.3 <2` are treated as
different even if they resolve to the same version. `workspace:` ranges are ignored. Peer
dependencies are excluded from the monorepo comparison because they describe the consumer's
environment.

**Recommendation:** keep one declaration per manifest and align ranges across the workspace.

## `oversized-dependency`

**Severity:** info · **Category:** dependencies

**Reports:** an installed dependency whose directory exceeds the size threshold (5 MB by default,
configurable through the programmatic API).

**How it decides:** the installed copy is located in the owning package's `node_modules`, then in
the root `node_modules`. The directory is measured on disk with `lstat`; symlinks inside packages
are not followed, which avoids counting workspace links twice or looping. Nothing is downloaded, and
no registry metadata is used.

**Limitations:** the size is the size on the current machine and disk, not the published package
size. The rule only runs when `node_modules` exists. Packages that ship a binary (compilers,
formatters, linters, bundlers) are skipped: their size never reaches the application bundle.
Directories above 40 000 entries are measured partially.

**Recommendation:** check whether the package is needed in full, prefer a lighter alternative, or
import a narrower entry point.

## `unresolved-import`

**Severity:** error · **Category:** imports

**Reports:** a relative, absolute or aliased import that does not resolve to any file on disk.

**How it decides:** exact paths are checked first (assets such as `.css`, `.svg` and `.json` are
legal), then extension probing, the TypeScript `.js` → `.ts` mapping, directory `index.*` files,
manual `tsconfig` `paths` mapping and finally the TypeScript resolver. Bare package specifiers are
never resolved here: an installation problem belongs to the package manager. Generated files are
skipped. Findings that come only from configuration files are reported as warnings.

**Limitations:** a file that exists only after a build step is reported unless it is produced into
a conventional output directory. Template syntax that DevGuard cannot parse precisely (`.vue`,
`.svelte`, `.astro`, `.mdx`) is scanned with a regex extractor, which can miss unusual syntax.

**Recommendation:** fix the path, or create the file that the import expects.

## `computed-dynamic-import`

**Severity:** info · **Category:** imports

**Reports:** a dynamic `import()` whose specifier is an expression rather than a string literal.

**How it decides:** the TypeScript AST is inspected for `import(...)` calls. String literals and
template literals without substitutions are followed and classified normally; every other
argument, including `import(\`./${name}\`)`, produces a finding at the call site.

**Limitations:** this is informational. Computed imports are legitimate in plugin loaders and
locale maps; the finding means that bundlers cannot statically include the target.

**Recommendation:** replace the computed import with explicit `import('…')` branches, or load the
module through a documented registry.

## `unused-script`

**Severity:** info · **Category:** scripts

**Reports:** an npm script that no other script, CI workflow, Dockerfile or tool configuration
references.

**How it decides:** conventional entry points and npm lifecycle names are never reported (`build`,
`dev`, `lint`, `test`, `typecheck`, `prepare`, `prepublishOnly`, `pre`/`post` variants of these,
and the npm lifecycle scripts). Every other script name is searched as a whole token in the other
packages' script commands and in the configuration text. A script referenced from CI
(`npm run deploy:docs`) or from another script is considered used.

**Limitations:** a script that a developer runs by hand every day is still reported, because
nothing on disk records that habit. The finding is informational for that reason.

**Recommendation:** remove the script when it is dead, or reference it from CI so its purpose is
discoverable.

## `typescript-strict-disabled`

**Severity:** warning · **Category:** typescript

**Reports:** a tsconfig that does not enable `compilerOptions.strict`.

**How it decides:** the tsconfig is parsed with the TypeScript parser, including `extends` chains
and comments, so a strict base configuration counts as enabled. Each configuration is reported
separately.

**Limitations:** a tsconfig that intentionally targets legacy code can legitimately leave strict
mode off; the finding is a warning, not an error.

**Recommendation:** set `"strict": true` and fix the resulting errors.

## `typescript-missing-tsconfig`

**Severity:** warning · **Category:** typescript

**Reports:** a root package that contains TypeScript sources but has no `tsconfig.json`,
`tsconfig.build.json` or `jsconfig.json`.

**How it decides:** only files owned by the root package are considered, so a monorepo whose
packages each have their own tsconfig is not flagged.

**Limitations:** a project that compiles TypeScript through a bundler-only configuration (for
example a Vite project without a tsconfig) is still reported, because editors and `tsc` have no
configuration to follow.

**Recommendation:** add a tsconfig with `"strict": true` and the module settings the project uses.

## `typescript-unresolved-paths`

**Severity:** warning · **Category:** typescript

**Reports:** a `compilerOptions.paths` alias whose targets do not exist.

**How it decides:** every target is resolved against `baseUrl` (or the tsconfig directory) and
checked on disk. Wildcard targets are checked through their static directory prefix. An alias is
reported only when none of its targets exist. Targets that point into build output (`dist`,
`build`, `out`, `generated`, `.next`, `coverage`, `node_modules`) are skipped, because they are
created by a build.

**Limitations:** an alias that points to a path created by a custom build script in an
unconventional directory may be reported.

**Recommendation:** fix the target, or remove the mapping when nothing imports through it.

## `typescript-legacy-module-resolution`

**Severity:** warning · **Category:** typescript

**Reports:** a tsconfig that pairs a modern `module` setting (`NodeNext`, `Node16` or `Preserve`)
with legacy `moduleResolution` (`node`/`Node10` or `classic`).

**How it decides:** values are read from the parsed tsconfig and normalized to lowercase names.

**Limitations:** only explicit combinations are reported. CommonJS projects that use `node`
resolution are not reported, because that combination is correct for them.

**Recommendation:** use `"moduleResolution": "nodenext"`, or `"bundler"` for bundled applications.

## `missing-package-metadata`

**Severity:** info · **Category:** metadata

**Reports:** a root `package.json` that is missing `description`, `license`, `repository` or
`keywords`. For publishable packages (`private` is not `true`), missing `name` and `version` are
reported too.

**How it decides:** all missing fields are listed in one finding. Empty strings and empty arrays
count as missing. Workspace package manifests are not checked, because their metadata is usually
intentional.

**Limitations:** the rule describes conventions, not correctness. A private application may not
need every field.

**Recommendation:** add the missing fields; they appear on npm, in GitHub search and in dependency
review tools.
