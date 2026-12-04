# DevGuard CLI

A read-only audit for JavaScript and TypeScript projects: unused dependencies, undeclared
imports, broken relative paths, dead npm scripts, TypeScript configuration risks and incomplete
package metadata.

```console
$ devguard scan
devguard 0.2.0 · /home/me/app
pnpm · next + react · 1 package · 184 files scanned

✖ error     missing-dependency  src/api/validate.ts:3:1
  "zod" is imported but is not declared in package.json.
  Imported from:
    - src/api/validate.ts:3:1
  → Add "zod" to "dependencies" in package.json, or remove the import.

⚠ warning   unused-dependency  package.json
  "left-pad" is declared in devDependencies but is never imported or referenced by scripts, configuration or CI.
  → Confirm the package is not used through reflection or by a tool, then remove it with your package manager.

Summary: 1 error, 1 warning (412 ms)
```

DevGuard never modifies the project it inspects. It reads `package.json`, source files, tsconfig
files and tool configuration; it does not install, resolve or download anything.

> **Status:** 0.2.0. The CLI, all twelve rules, the configuration system, tests and release
> automation are in place. The package is not published to npm yet — the maintainers publish it
> manually from a release pull request.

## Install

```bash
# once published
pnpm add -D devguard-cli

# from a clone, right now
pnpm install
pnpm build
node dist/cli/index.js scan
```

## Usage

```bash
devguard scan                          # human-readable report
devguard scan --json                   # machine-readable report
devguard scan --severity warning       # hide informational findings
devguard scan --framework next         # assert the framework; fails if the project disagrees
devguard scan --ci                     # fail on warnings as well as errors
devguard scan --ignore "src/gen/**"    # skip paths (repeatable)
devguard scan --ignore-rule unused-script  # skip rules (comma-separated or repeated)
devguard scan --config ./config/devguard.json  # explicit configuration file
devguard config init                   # write devguard.config.json with defaults
devguard rules                         # list rules
devguard rules --json                  # rule catalogue as JSON
devguard --version
```

## Configuration

`devguard.config.json` is optional. When present at the project root it can ignore generated
paths, skip rules, override severities and tune thresholds:

```json
{
  "$schema": "https://raw.githubusercontent.com/guijheel/devguard-cli/main/schema/config.schema.json",
  "framework": "auto",
  "severity": "warning",
  "ignore": ["src/generated/**", "dist/**", "coverage/**"],
  "ignoreRules": ["unused-script"],
  "rules": {
    "unused-dependency": { "severity": "warning", "options": { "ignore": ["pino-pretty"] } },
    "oversized-dependency": { "options": { "thresholdBytes": 2097152 } }
  }
}
```

Precedence is `built-in defaults < devguard.config.json < CLI arguments`, and the file is validated
strictly — unknown properties, unknown rule ids and invalid patterns fail the scan with exit code
`2` instead of being silently ignored. Configuration is read once from the nearest project root;
run from a monorepo root to configure every workspace package, or pass `--config` explicitly from a
package. The JSON Schema in [`schema/config.schema.json`](schema/config.schema.json) powers editor
autocomplete.

See [`docs/CONFIGURATION.md`](docs/CONFIGURATION.md) for every option, the glob semantics, monorepo
boundaries and examples.

### What is scanned

- the project root is the nearest directory with a `package.json`, walking up from the current
  directory;
- npm, pnpm, yarn and bun workspaces are detected (`pnpm-workspace.yaml`, `workspaces`), and every
  workspace package is analysed with its own manifest and tsconfig;
- React, Next.js, Expo and Node.js projects are recognised across every workspace manifest;
- `node_modules`, build output, caches and test-data directories (`fixtures`, `__fixtures__`,
  `__snapshots__`) are skipped, and `ignore` patterns are applied before a directory is listed, so
  ignored trees are never read;
- `devguard.config.json` is discovered at the project root, or supplied with `--config`;
- files above the size limit are still counted for dependency usage, but never used to claim that
  a dependency is unused.

### Exit codes

| Code | Meaning                                                                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`  | No findings at or above the failure threshold.                                                                                                                            |
| `1`  | Findings at or above the failure threshold: errors by default, errors and warnings with `--ci`.                                                                           |
| `2`  | Usage error (unknown option, unknown framework, invalid severity, unknown rule id, invalid ignore pattern), invalid configuration, no project found, or internal failure. |

`--severity` filters what is printed; it does not change the failure threshold, so
`--severity error` can report no errors and still exit `0` while warnings exist.

## Rules

| Rule                                  | Severity | What it finds                                                                                       |
| ------------------------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `missing-dependency`                  | error    | An import of a package that the owning `package.json` does not declare.                             |
| `unresolved-import`                   | error    | A relative, absolute or aliased import that points at no file.                                      |
| `unused-dependency`                   | warning  | A dependency that is never imported and never referenced by scripts, configs or CI.                 |
| `duplicate-dependency`                | warning  | The same package in `dependencies` and `devDependencies`, or conflicting ranges across a workspace. |
| `oversized-dependency`                | info     | An installed dependency above the size threshold.                                                   |
| `computed-dynamic-import`             | info     | A dynamic `import()` whose specifier is an expression.                                              |
| `unused-script`                       | info     | An npm script that no script, CI workflow or config references.                                     |
| `typescript-strict-disabled`          | warning  | A tsconfig without `strict`.                                                                        |
| `typescript-missing-tsconfig`         | warning  | TypeScript sources without any tsconfig.                                                            |
| `typescript-unresolved-paths`         | warning  | A `paths` alias whose target does not exist.                                                        |
| `typescript-legacy-module-resolution` | warning  | Modern `module` with `node10`/`classic` resolution.                                                 |
| `missing-package-metadata`            | info     | Missing `description`, `license`, `repository`, `keywords` (and `name`/`version` when publishable). |

Each rule documents its detection logic and its limits in [`docs/RULES.md`](docs/RULES.md).

### Why some things are not reported

Static analysis cannot see everything, so DevGuard only reports what it can establish:

- peer and optional dependencies are never called unused;
- `workspace:` dependencies are skipped;
- framework-required packages (`react`, `react-dom`, `next`, `expo`, `react-native`),
  `typescript`, auto-included `@types` packages and packages that ship a `bin` are treated as
  used;
- `unused-dependency` stays silent when the scan hit the file limit, and also when ignore patterns
  may exclude source files (for example `src/generated/**`). Ignoring only build output such as
  `dist/**` or `coverage/**` keeps the rule running. The report explains when the rule was skipped;
- generated files (`@generated` header, `generated/` directories, `*.min.js`) cannot produce
  missing-import or unresolved-import findings, though their imports still count as usage;
- environment files are never read, so reports cannot contain their values.

## JSON output

```json
{
  "tool": { "name": "devguard", "version": "0.2.0" },
  "project": {
    "root": "/home/me/app",
    "packageManager": "pnpm",
    "frameworks": ["next", "react"],
    "isMonorepo": false,
    "packageCount": 1,
    "fileCount": 184,
    "truncated": false,
    "ignoredSourceCount": 0
  },
  "config": {
    "file": "devguard.config.json",
    "ignorePatterns": 2,
    "ignoredRules": ["unused-script"]
  },
  "notes": [],
  "issues": [
    {
      "ruleId": "missing-dependency",
      "severity": "error",
      "title": "Missing dependency",
      "category": "dependencies",
      "message": "\"zod\" is imported but is not declared in package.json.",
      "recommendation": "Add \"zod\" to \"dependencies\" in package.json, or remove the import.",
      "docs": "https://github.com/guijheel/devguard-cli/blob/main/docs/RULES.md#missing-dependency",
      "file": "src/api/validate.ts",
      "line": 3,
      "column": 1,
      "packageName": "zod"
    }
  ],
  "summary": { "error": 1, "warning": 0, "info": 0, "total": 1 },
  "durationMs": 412
}
```

The JSON shape is stable within a major version. New optional fields may appear in a minor
release.

## Programmatic API

```ts
import { scan, rules } from 'devguard-cli';

const result = await scan({
  cwd: process.cwd(),
  configPath: './devguard.config.json', // optional; discovered at the root by default
  ignore: ['src/generated/**'], // merged with the configuration file
  ignoreRules: ['unused-script'], // merged with the configuration file
  minSeverity: 'warning', // overrides the configuration file
  maxFiles: 20_000,
  oversizedDependencyBytes: 5 * 1024 * 1024,
});

console.log(result.config); // { file, ignorePatterns, ignoredRules }
console.log(result.notes); // e.g. why unused-dependency was skipped

for (const issue of result.issues) {
  console.log(issue.severity, issue.ruleId, issue.message);
}

console.log(rules.map((rule) => rule.id));
```

## Development

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

The full verification sequence used by CI is `pnpm format:check && pnpm lint && pnpm typecheck &&
pnpm build && pnpm test`. The CLI tests run against `dist/`, so build before testing when you
change the CLI.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the pipeline, design decisions and risks,
and [`CONTRIBUTING.md`](CONTRIBUTING.md) for the rule-authoring workflow.

## Limitations

- Static analysis only: reflection, runtime paths and shell commands outside `package.json` are
  invisible.
- Yarn PnP is detected as yarn but not modelled; resolution findings in PnP-only setups may be
  incomplete.
- JavaScript modules with syntax the TypeScript parser rejects fall back to a regex extractor.
- Dependency sizes are measured on the current machine, only when `node_modules` exists.
- Configuration is discovered only at the nearest project root (the nearest `package.json`). A
  root configuration is not inherited implicitly by workspace packages; pass `--config` when a
  package should use it.

## Releasing

Releases are managed with [changesets](https://github.com/changesets/changesets). Merging a release
pull request is the only action that publishes to npm; nothing is published automatically on
`main` outside of that pull request.

## Contributing

[`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to add a rule, run the checks and propose a
change. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Report vulnerabilities privately through GitHub Security Advisories; see
[`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE)
