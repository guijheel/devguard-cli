# DevGuard CLI — Architecture

This document describes how DevGuard is put together, which decisions were made and why, the
scope of the first release, and the risks that come with static analysis.

## 1. Product shape

DevGuard is a read-only static analyzer for JavaScript and TypeScript repositories. It answers one
question: _what in this project is dead, undeclared, broken or misconfigured?_

It never modifies the inspected project. It never installs, removes or resolves anything over the
network. Every finding it prints is derived from files that are already on disk.

## 2. Pipeline

```
        ┌────────────────┐
argv ──▶│  CLI (commander)│
        └───────┬─────────┘
                │ ScanOptions
                ▼
        ┌────────────────┐
        │ Configuration  │  devguard.config.json + CLI flags → ResolvedConfig
        └───────┬─────────┘
                │ ignore matcher, rule settings, effective severity
                ▼
        ┌────────────────┐
        │   Discovery    │  root, package manager, frameworks, workspaces, tsconfigs
        └───────┬─────────┘
                │
                ▼
        ┌────────────────┐
        │   Analyzers    │  file walk, import extraction, resolution, manifests,
        │                │  config texts, installed sizes
        └───────┬─────────┘
                │ ProjectInfo (immutable snapshot)
                ▼
        ┌────────────────┐
        │  Rule engine   │  runs every registered rule against the snapshot
        └───────┬─────────┘
                │ RuleIssue[]
                ▼
        ┌────────────────┐
        │   Reporters    │  terminal | json
        └────────────────┘
```

Everything between discovery and reporting has no I/O side effects. Rules are pure functions of the
`ProjectInfo` snapshot plus their own read-only lookups (installed package sizes, installed
`bin` fields). That makes rules individually testable against a hand-built snapshot or a fixture
project.

## 3. Module map

| Path                          | Responsibility                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| `src/cli`                     | `commander` wiring, option validation, exit codes, output selection.                         |
| `src/core/config`             | Discover, validate and merge `devguard.config.json`; ignore-pattern matcher; JSON schema.    |
| `src/core/project-discovery`  | Locate the project root, detect the package manager, frameworks and workspace packages.      |
| `src/core/analyzer`           | Compose analyzers into one `ProjectInfo` snapshot.                                           |
| `src/core/rule-engine`        | Registry lookup, sequential execution, issue collection.                                     |
| `src/core/types`              | Shared model: `ProjectInfo`, `RuleIssue`, `Severity`, …                                      |
| `src/analyzers/imports`       | Source file walk, TypeScript-AST import extraction, specifier classification and resolution. |
| `src/analyzers/dependencies`  | `package.json` parsing, scripts, installed package size measurement.                         |
| `src/analyzers/typescript`    | `tsconfig` loading (with `extends`), alias extraction.                                       |
| `src/analyzers/configuration` | Config text collection used to avoid false "unused" findings.                                |
| `src/rules`                   | One module per rule, plus the registry.                                                      |
| `src/reporters`               | Terminal and JSON rendering.                                                                 |
| `src/utils`                   | Errors, ANSI colors, path helpers, package version lookup.                                   |

## 4. Key design decisions

### 4.1 TypeScript Compiler API over regex for imports

Imports are extracted with `ts.createSourceFile` + AST traversal instead of regular expressions.
Regexes break on comments, string literals containing `import`, and multi-line declarations, and
cannot report reliable line/column positions. `ts.preProcessFile` was rejected as well: it does not
report `require()` or `import()` calls, which DevGuard needs.

Files that the TypeScript parser cannot understand (`.vue`, `.svelte`, `.astro`, `.mdx`) and files
above the size limit are handled by a conservative regex fallback. That fallback is only used to
_count usage_ and to flag obviously broken relative imports; it is never used to claim that a
dependency is unused.

### 4.2 Static resolution only, and conservative claims

`unresolved-import` resolves relative, absolute and aliased specifiers against the file system:

1. exact path (assets such as `.css`, `.svg` are legal);
2. extension probing and TypeScript-style `.js` → `.ts` mapping;
3. directory `index.*` probing;
4. manual `tsconfig` `paths` mapping, then the TypeScript resolver.

Bare specifiers resolved from `node_modules` are deliberately excluded from this rule — an
unresolved package should be reported by the package manager, not by a static tool.

`unused-dependency` only fires when the scan is complete. If the file limit was hit, the rule
produces no findings and the report says the scan was truncated. This is the "never claim something
is unused when it cannot be established" rule from the specification, implemented instead of
documented.

False positives from tests, configs and generated code are handled by counting usage broadly:

- every scanned file counts as usage, including tests and generated files;
- imports are matched to the owning workspace package, with hoisting considered for monorepos;
- scripts, CI workflows, Dockerfiles and tool configs are searched for the package name and for
  plugin shorthands (`eslint-plugin-foo` → `foo`);
- `@types/foo` counts as used when `foo` is used;
- packages with a `bin` entry in `node_modules` are treated as used;
- auto-loaded plugins count as used only when their activating flag is present
  (`@vitest/coverage-*` with `--coverage`), so the exception is evidence-based;
- `workspace:` and `optionalDependencies` entries are not checked.

`oversized-dependency` skips packages that ship a binary: compilers, formatters, linters and
bundlers never reach the application bundle, and reporting them would flag every TypeScript project.

### 4.3 Rules share one model instead of re-reading files

The snapshot is built once: manifests, imports, resolutions, config text. Rules receive it and only
report. Installed size measurement is the single exception, because it is expensive and only one
rule needs it; it is lazy and cached per package.

### 4.4 Configuration is data, validated and layered

Configuration is JSON, parsed with `JSON.parse` and validated by a hand-written validator. It is
never imported, evaluated or resolved through a module loader, so a configuration file cannot run
code. Validation is strict: unknown top-level properties, unknown rule ids, invalid severities,
invalid patterns and duplicates are errors, not warnings. A typo such as `ignoreRule` would leave a
team believing a rule is disabled while it still runs, which is worse than failing.

Precedence is `built-in defaults < devguard.config.json < CLI arguments`. Ignored paths and ignored
rules are additive across layers; severity, framework and per-rule settings take the highest layer
that sets them. A rule-level severity replaces the severity of every finding the rule produces;
when no rule-level severity is configured, the rule keeps its per-finding adjustments.

Discovery is limited to one boundary: the nearest `package.json` (the project root). DevGuard does
not merge root and workspace configurations, because a merged result could not be explained in a
report. Running from a workspace package uses that package's configuration, or an explicit
`--config`.

Ignore patterns are matched by a small in-repo matcher instead of a third-party glob engine: `*`,
`**` and `?` over normalized forward slashes, case-sensitive on every platform, with memoized
matching and a hard cap on pattern length and segment count. Absolute paths, `~`, `..` segments and
negation are rejected, so a pattern cannot reach outside the project root. Patterns are applied by
the directory walker before a directory is listed, so an ignored tree costs no reads and is never
parsed.

Because ignored files are not read, their imports cannot be counted as dependency usage. If ignored
paths may contain source files, `unused-dependency` is skipped for the scan and the report says so;
build-output directories (`dist`, `build`, `coverage`, `.next`, …) are exempt from that inference,
so the common `dist/**` pattern does not disable the rule.

### 4.5 Severity is defined by the rule, not by the reporter

`error` means "this is broken or will break" (missing dependency, unresolved import). `warning`
means "this is very likely a problem" (unused dependency, strict mode disabled). `info` means
"worth a look, verify before acting" (unused script, oversized package, metadata). Rules may lower
the severity of individual findings (e.g. missing dependency imported only from tests). A
configuration file may override a rule's severity for every finding; leaving it out preserves the
rule's own judgement, including those downgrades.

### 4.6 Exit codes

| Code | Meaning                                            |
| ---- | -------------------------------------------------- |
| `0`  | No findings at or above the failure threshold.     |
| `1`  | Findings at or above the failure threshold.        |
| `2`  | Usage error, unknown project, or internal failure. |

The failure threshold is `error` by default and `warning` with `--ci`.

## 5. Scope (0.2.0)

In scope:

- project discovery (root, package manager, React/Next/Expo/Node, npm and pnpm workspaces);
- import extraction and resolution;
- 12 rules across dependencies, imports, scripts, TypeScript and metadata;
- terminal and JSON output;
- programmatic API;
- `devguard.config.json` with discovery, an explicit `--config` path, strict validation, per-rule
  settings and rule options, plus `--ignore` / `--ignore-rule`;
- `devguard config init`, the published JSON schema and editor autocomplete;
- unit, integration and performance tests.

Out of scope for 0.1:

- network lookups (npm registry, package size APIs, CVE data);
- autofixing anything;
- installing missing dependencies;
- monorepo-aware TypeScript project references analysis;
- Yarn PnP resolution (detected, reported as "unknown" resolution behaviour).

## 6. Risks and mitigations

| Risk                                                                                    | Mitigation                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| False positive: dependency used only in an unparsed template or runtime lookup          | Usage is counted from every scanned text source (imports, scripts, configs, references), and `unused-dependency` is disabled when the scan is truncated.                                                                          |
| False negative: unresolved import that would fail at runtime but resolves at build time | The rule only reports paths it could not resolve on disk, and never reports bare package specifiers.                                                                                                                              |
| Performance on large repos                                                              | Directory walk skips build output and dependencies; AST parsing is limited to files that contain import-like tokens; file count and per-file size limits are enforced; the performance test scans a generated 1 200-file project. |
| Memory on large repos                                                                   | `ProjectInfo` stores imports and metadata only — never file contents. Config text is capped.                                                                                                                                      |
| Tool reports on its own generated output                                                | `dist`, `.next`, `coverage`, `node_modules` and similar directories are ignored during the walk, and `*.min.js` / `@generated` files are marked `generated`.                                                                      |
| Silent crash on unknown syntax                                                          | Parsing is best-effort: a file that fails to parse is recorded as `parse-error` and its imports are extracted with the regex fallback.                                                                                            |
| False positive: dependency used only inside ignored files                               | Ignored files are never read, so `unused-dependency` is disabled when ignored paths may contain sources (build output excepted) and the report explains the skip.                                                                 |
| Configuration typo silently disables nothing                                            | Unknown properties, unknown rule ids, invalid patterns and duplicates are hard errors with every problem reported at once, plus a pointer to `devguard config init`.                                                              |

## 7. Implementation roadmap

1. Foundation: repository metadata, build, lint, tests, CLI shell, discovery. — done
2. Analysis engine: rule contract, registry, runner, snapshot. — done
3. Initial rules + tests. — done
4. CLI surface, reporters, exit codes. — done
5. Quality: fixtures, edge cases, performance test. — done (coverage thresholds are not enforced yet)
6. Open-source readiness: CI, changesets, templates, docs. — done
7. Configuration system: `devguard.config.json`, ignore paths and rules, rule options, `config init`,
   schema, docs. — done in 0.2.0
8. Release: package metadata and build verified; publishing is manual and requires maintainer approval. — prepared
