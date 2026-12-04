# Roadmap

DevGuard prioritises trustworthy findings over feature count. Items move down the list when they
can be implemented without adding false positives.

## 0.1.0 — foundation

- [x] Project discovery: package manager, frameworks, workspaces.
- [x] Import extraction and static resolution.
- [x] Twelve rules across dependencies, imports, scripts, TypeScript and metadata.
- [x] Terminal and JSON reporters, exit codes, CI mode.
- [x] Programmatic API.
- [x] Unit, integration, CLI and performance tests.
- [x] CI, changesets, issue and pull request templates.

## 0.2.0 — configuration and false-positive control (current)

- [x] `devguard.config.json` with rule selection, ignored paths, per-rule severities and options.
- [x] `--ignore <pattern>` and `--ignore-rule <id>` flags, merged with the configuration file.
- [x] Strict configuration validation with actionable errors and exit code `2`.
- [x] `devguard config init`, including safe non-interactive behaviour.
- [x] JSON Schema for `devguard.config.json` with editor autocomplete.
- [ ] JSON Schema for `scan --json`, published as `dist/report.schema.json`.
- [ ] SARIF output for GitHub code scanning.
- [ ] Yarn Plug'n'Play resolution model.
- [ ] pnpm workspace catalogues (`catalog:` ranges) in duplicate detection.

## 0.3.0 — deeper analysis

- [ ] Unused exports per file.
- [ ] Circular dependency detection with the offending chain.
- [ ] `dependency-cruiser`-style layer rules (optional, opt-in).
- [ ] Next.js-specific checks: missing `next.config`, App Router/Pages Router mixing.
- [ ] TypeScript project references validation in monorepos.

## 1.0.0 — stable contract

- [ ] Freeze the JSON report schema and the rule API.
- [ ] Performance budget enforced in CI on a synthetic monorepo.
- [ ] Documented false-positive policy with a compatibility promise for rule ids.
- [ ] Plugin API for third-party rules.

## Non-goals

- Installing, removing or upgrading dependencies: DevGuard reports, it does not fix.
- Replacing a type checker or a linter.
- Sending source code to any server.
