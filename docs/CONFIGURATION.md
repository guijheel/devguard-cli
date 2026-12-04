# Configuration

DevGuard works without configuration. `devguard.config.json` exists so that teams can exclude
generated code, silence a rule they disagree with and adjust thresholds without patching the tool.

```console
$ devguard config init
Created devguard.config.json

Available settings
  framework     "auto" detects the framework; or react, next, expo, node
  severity      "info", "warning" or "error" — minimum severity to report
  ignore        glob patterns relative to the project root, e.g. "src/generated/**"
  ignoreRules   rule ids to skip, e.g. ["unused-script"]
  rules         per-rule { enabled, severity, options }
                options: unused-dependency.ignore, oversized-dependency.thresholdBytes
```

The generated file equals the built-in defaults, so committing it changes nothing until a value is
edited:

```json
{
  "$schema": "https://raw.githubusercontent.com/guijheel/devguard-cli/main/schema/config.schema.json",
  "framework": "auto",
  "severity": "info",
  "ignore": [],
  "ignoreRules": [],
  "rules": {}
}
```

## File discovery

| Situation                      | Configuration used                                                   |
| ------------------------------ | -------------------------------------------------------------------- |
| No `devguard.config.json`      | Built-in defaults. Nothing is read, nothing is reported.             |
| `devguard.config.json` at root | Discovered automatically, once per scan.                             |
| `--config <path>`              | That file, resolved from the current directory. Overrides discovery. |
| Explicit path does not exist   | Error with exit code `2`; the scan does not run.                     |

The project root is the nearest directory with a `package.json`, walking up from the current
directory. Configuration discovery happens only there: DevGuard does not walk up past the project
root, and does not read configuration files from workspace packages.

### Monorepo boundaries

One project root, one configuration file. That keeps results reproducible: the same file drives
`devguard scan` in CI and on a laptop, regardless of which package directory it is run from.

- Running `devguard scan` at the monorepo root uses the root configuration for every workspace
  package.
- Running `devguard scan` inside `packages/app` treats `packages/app` as the project root, because
  its `package.json` is the nearest one. A root configuration is **not** applied implicitly; pass
  `--config ../../devguard.config.json` when a workspace package should inherit it.
- DevGuard never merges a root configuration with a package configuration. A merged file would be
  hard to predict and impossible to explain in a report.

## Precedence

```
built-in defaults  <  devguard.config.json  <  CLI arguments
```

CLI arguments always win. A flag also counts as "explicitly set" when its value happens to equal a
default: `--severity info` overrides `"severity": "error"` in the file.

| Setting          | Built-in default | Configuration file     | CLI                      |
| ---------------- | ---------------- | ---------------------- | ------------------------ |
| Minimum severity | `info`           | `severity`             | `--severity`             |
| Framework        | detect           | `framework`            | `--framework`            |
| Ignored paths    | none             | `ignore` (merged)      | `--ignore` (merged)      |
| Ignored rules    | none             | `ignoreRules` (merged) | `--ignore-rule` (merged) |
| Rule severity    | rule default     | `rules[id].severity`   | —                        |
| Rule enabled     | enabled          | `rules[id].enabled`    | `--ignore-rule` disables |
| Rule options     | rule default     | `rules[id].options`    | —                        |

Ignored paths and ignored rules are additive: a path or rule listed in the file and again on the
command line is deduplicated, never un-ignored.

## Reference

### `$schema`

Editor autocomplete and validation only. DevGuard accepts any string and ignores it.

### `framework`

`"auto"` (default) detects React, Next.js, Expo and Node.js from the manifests. Any other value
asserts a framework and fails with exit code `2` when the project does not declare it — the same
behaviour as `--framework`. Accepted values: `"auto"`, `"react"`, `"next"`, `"expo"`, `"node"`.

### `severity`

Minimum severity to report: `"info"`, `"warning"` or `"error"`. It filters the report; it does not
change how many findings exist. Exit codes are unaffected — run with `--ci` to fail on warnings.

### `ignore`

An array of glob patterns for paths DevGuard must not read. Patterns are relative to the project
root, and the same file works on Windows and Unix (backslashes are accepted and normalized).

| Pattern            | Matches                                                 |
| ------------------ | ------------------------------------------------------- |
| `dist`             | The file or directory `dist`, plus everything below it. |
| `src/generated/**` | `src/generated` and any depth below it.                 |
| `**/*.test.ts`     | Test files at any depth.                                |
| `src/*.ts`         | Direct `.ts` files in `src`, not subdirectories.        |
| `src/file?.ts`     | `file1.ts`, `fileA.ts`, but not `file10.ts`.            |

Semantics:

- `*` matches within one path segment, `**` matches any number of segments, `?` matches one
  character. Braces, extglobs and character classes are not supported.
- Matching is case-sensitive on every platform, so results are identical in CI and locally.
- Ignored directories are skipped **before** they are listed: nothing inside them is read or
  parsed, so ignoring a large directory also saves the walk.
- Patterns cannot leave the project root: absolute paths (`/etc/**`, `C:\Users\**`), `~`, `..`
  segments and negation (`!keep`) are rejected with a clear error instead of being silently
  ignored.
- An empty array means nothing is ignored.

Ignored paths are also excluded from dependency-usage evidence, which has one consequence:

> If ignored paths may contain source files (for example `src/generated/**`), `unused-dependency`
> is skipped for that scan and the report says so. A dependency imported only from an ignored file
> would otherwise be reported as unused.
>
> Build output directories (`dist`, `build`, `out`, `coverage`, `.next`, `.nuxt`, `.svelte-kit`,
> `.turbo`, `.cache`, `tmp`, `temp` and similar) are exempt: ignoring them never hides an import, so
> the rule still runs. `dist/**` and `coverage/**` are safe to ignore everywhere.

### `ignoreRules`

Rule ids that must not run. Equivalent to `"rules": { "<id>": { "enabled": false } }`, kept as a
short form for lists of rules. Unknown ids are an error; `devguard rules` prints the valid ones.

CLI equivalents: `--ignore-rule unused-script`, or comma-separated
`--ignore-rule unused-script,oversized-dependency`. The flag may be repeated.

### `rules`

Per-rule settings, keyed by rule id. Every rule id from `devguard rules` is accepted.

```json
{
  "rules": {
    "missing-dependency": { "severity": "error" },
    "unused-dependency": {
      "enabled": true,
      "severity": "warning",
      "options": { "ignore": ["pino-pretty"] }
    },
    "oversized-dependency": { "options": { "thresholdBytes": 2097152 } },
    "unused-script": { "enabled": false }
  }
}
```

- `enabled` (boolean): `false` prevents the rule from running.
- `severity` (`"info" | "warning" | "error"`): replaces the severity of **every** finding of that
  rule. Omitting it keeps the rule's own logic, including findings the rule deliberately downgrades
  (a missing dependency imported only from tests stays a warning).
- `options` (object): rule-specific values. Only the rules listed below accept options; passing
  options to any other rule is an error.

#### `unused-dependency.options.ignore`

Package names to treat as used, for packages that are loaded in a way static analysis cannot see
(CLI-selected plugins, runtime `require` of a configured name).

```json
{ "rules": { "unused-dependency": { "options": { "ignore": ["pino-pretty", "@scope/*"] } } } }
```

Exact names match one package; a trailing `/*` matches every package in a scope, but not nested
paths. Peer dependencies, optional dependencies and `workspace:` ranges are already exempt and do
not need to be listed here.

#### `oversized-dependency.options.thresholdBytes`

Size in bytes above which an installed dependency is reported. Integer between `1` and
`1073741824` (1 GiB); default `5242880` (5 MiB).

```json
{ "rules": { "oversized-dependency": { "options": { "thresholdBytes": 2097152 } } } }
```

## CLI reference

```bash
devguard scan --config ./config/devguard.json   # explicit file
devguard scan --ignore "src/generated/**"       # repeatable
devguard scan --ignore "dist/**" --ignore "**/*.snap"
devguard scan --ignore-rule unused-script
devguard scan --ignore-rule unused-script,oversized-dependency
devguard scan --severity warning                # overrides the file
devguard config init                            # write the defaults
devguard config init --force                    # overwrite an existing file
devguard config init --config config/devguard.json
```

`devguard config init` never overwrites silently: it asks for confirmation in an interactive
terminal, and in a non-interactive environment (CI, piped output) it refuses with exit code `2` and
tells you to pass `--force`.

## Validation

Configuration files must be strict JSON — no comments, no trailing commas, no JavaScript. DevGuard
parses the file with `JSON.parse` and validates it; it never imports or executes it.

Validation is strict on purpose: unknown properties, unknown rule ids, invalid severities, invalid
patterns and duplicate entries are all errors with exit code `2`, so a typo cannot silently disable
nothing. Every problem is reported at once, with the file name:

```console
$ devguard scan
devguard: Invalid configuration in devguard.config.json:
  - "ignoreRule" is not a supported property. Supported properties: $schema, framework, severity, ignore, ignoreRules, rules.
  - rules.unused-dependency.options.ignored is not supported. Allowed options: ignore.
  - "ignoreRules[0]" references unknown rule "unused-scripts". Run `devguard rules` to list valid rule ids.
Run `devguard config init` to generate a valid configuration.
```

## Editor autocomplete

The published schema lives at
[`schema/config.schema.json`](../schema/config.schema.json). Point `$schema` at it and editors
validate the file and complete rule ids as you type:

```json
{
  "$schema": "https://raw.githubusercontent.com/guijheel/devguard-cli/main/schema/config.schema.json"
}
```

If you vendor the schema locally (for example in an offline CI image), use a relative file URL:

```json
{ "$schema": "./schema/config.schema.json" }
```

VS Code can also map the file name without editing it:

```json
{
  "json.schemas": [
    {
      "fileMatch": ["devguard.config.json"],
      "url": "https://raw.githubusercontent.com/guijheel/devguard-cli/main/schema/config.schema.json"
    }
  ]
}
```

## Security

- The configuration file is data, never code: it is parsed as JSON and validated, not executed.
- It cannot make DevGuard read outside the project root: absolute paths, home directories and `..`
  segments are rejected.
- It cannot make DevGuard write, install or delete anything. `devguard scan` remains read-only; only
  `devguard config init` writes a file, and only where you ask it to.
- Ignore patterns are not a security boundary for scanned content: DevGuard never reads
  environment files, with or without configuration.

## Programmatic use

```ts
import { scan } from 'devguard-cli';

const result = await scan({
  cwd: process.cwd(),
  configPath: './config/devguard.json', // optional
  ignore: ['src/generated/**'], // merged with the file
  ignoreRules: ['unused-script'], // merged with the file
  minSeverity: 'warning', // overrides the file
});

console.log(result.config); // { file, ignorePatterns, ignoredRules }
console.log(result.notes); // explanations, e.g. why unused-dependency was skipped
```

`scan()` validates programmatic options the same way the CLI does: invalid values throw a
`DevGuardError` with code `INVALID_OPTION`, invalid files throw `INVALID_CONFIG`.
