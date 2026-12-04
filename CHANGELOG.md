# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-04

### Added

- `devguard.config.json`: optional configuration discovered at the project root or passed with
  `--config`. The file is parsed as strict JSON and validated; it is never imported or executed.
- `ignore`: glob patterns for paths DevGuard must not read. Patterns support `*`, `**` and `?`,
  accept Windows and Unix separators, cannot escape the project root, and are applied before a
  directory is listed, so ignored trees cost no filesystem reads.
- `ignoreRules` and `--ignore-rule`: skip rules by id. The flag may be repeated or comma-separated;
  unknown ids fail with exit code `2`.
- `rules.<id>.enabled`, `rules.<id>.severity` and `rules.<id>.options`, with rule-specific options
  for `unused-dependency` (`ignore`) and `oversized-dependency` (`thresholdBytes`).
- `devguard config init` with `--force` and `--config`. It explains every setting, asks before
  overwriting an existing file, and refuses safely in non-interactive environments.
- `schema/config.schema.json`, shipped in the package, for editor autocomplete and validation.
- `docs/CONFIGURATION.md`; README, architecture and rule reference updated for configuration.
- 71 new tests (185 total) covering discovery, missing configuration, invalid JSON, invalid
  properties, unknown rule ids, ignore patterns, multiple exclusions, precedence, CLI overrides,
  monorepo boundaries and Windows/Unix path handling.

### Changed

- `--severity` no longer supplies a default value inside the CLI parser, so an unset flag lets the
  configuration file decide. The effective default is still `info`.
- The JSON report gains `config` (`file`, `ignorePatterns`, `ignoredRules`), `notes` and
  `project.ignoredSourceCount`. These are additive fields within the same major version.
- A rule-level severity in the configuration file replaces the severity of every finding of that
  rule. Without it, rules keep their own per-finding adjustments.
- `unused-dependency` no longer runs when ignore patterns may exclude source files, because their
  imports cannot be counted. Build-output directories (`dist`, `build`, `coverage`, `.next`, …) are
  exempt, so the common `dist/**` pattern keeps the rule active; the report explains any skip.

### Security

- Configuration cannot execute code, read outside the project root or make `devguard scan` write
  anything. `devguard config init` writes a single file, and only where it is asked to.

[0.2.0]: https://github.com/guijheel/devguard-cli/releases/tag/v0.2.0

## [0.1.0] - 2026-12-04

### Added

- `devguard scan` with a terminal report, severity indicators, file and line references and
  actionable recommendations.
- `devguard scan --json` for machine-readable output with a stable shape.
- `devguard scan --severity <info|warning|error>` to filter findings.
- `devguard scan --framework <react|next|expo|node>` to assert the framework and fail when the
  project disagrees.
- `devguard scan --ci` to fail on warnings as well as errors.
- `devguard rules` and `devguard rules --json` to list the rule catalogue.
- Project discovery: nearest `package.json`, npm/pnpm/yarn/bun detection, React/Next.js/Expo/Node
  detection across workspace manifests, and npm and pnpm workspaces.
- Import analysis with the TypeScript Compiler API: static imports, type-only imports, re-exports,
  `import = require`, `require()`, dynamic `import()` and `import('…')` types.
- Static resolution of relative, absolute and `tsconfig` `paths` aliases, including extension
  probing, `.js` → `.ts` mapping and directory `index.*` files.
- Twelve rules: `missing-dependency`, `unresolved-import`, `unused-dependency`,
  `duplicate-dependency`, `oversized-dependency`, `computed-dynamic-import`, `unused-script`,
  `typescript-strict-disabled`, `typescript-missing-tsconfig`, `typescript-unresolved-paths`,
  `typescript-legacy-module-resolution` and `missing-package-metadata`.
- Programmatic `scan()` API, exported types, rule catalogue and severity helpers.
- Unit, integration, CLI and performance tests: 111 tests, including a 1 200-file performance
  scan (about 1.5 s and +9 MB heap on the development machine).
- Documentation: architecture, rule reference, contributing guide, code of conduct, security
  policy and roadmap.
- CI workflow for Node 20 and 22, changesets release workflow, issue and pull request templates.

### Security

- DevGuard is strictly read-only: it never writes to the inspected project, never installs or
  removes dependencies, and never executes project scripts.
- No network access: package sizes are measured on disk and nothing is fetched from registries.
- Environment files are never read; reports cannot contain their values.

[0.1.0]: https://github.com/guijheel/devguard-cli/releases/tag/v0.1.0
