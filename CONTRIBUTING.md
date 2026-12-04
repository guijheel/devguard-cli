# Contributing to DevGuard CLI

Thanks for taking the time to contribute. DevGuard aims to be a tool people can trust, which means
a change is complete only when it is tested, documented and honest about its limits.

## Ground rules

1. Never add functionality that looks like it works but does not analyse anything.
2. Never add a test that always passes or does not assert behaviour.
3. Never claim a finding is reliable without a test proving the detection logic.
4. Never modify the project being scanned; DevGuard is read-only.
5. Never delete or install dependencies on behalf of the user.
6. Never print secrets or environment variable values.
7. Keep runtime dependencies minimal; justify any new one in the pull request.
8. Document every rule in `docs/RULES.md`, with its limits.
9. Prefer correctness and performance over feature count.
10. Keep the JSON contract backward compatible within a major version.

## Set up

```bash
pnpm install
```

Node.js 20 or newer and pnpm 9 are required.

## Checks

Run the same sequence CI runs:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

- `pnpm format` rewrites files with Prettier.
- `pnpm test:watch` runs Vitest in watch mode.
- `pnpm test:coverage` writes coverage to `coverage/`.
- CLI integration tests spawn `dist/cli/index.js`, so run `pnpm build` first when changing the CLI.

## Adding a rule

A rule is a module under `src/rules/<category>/`, registered in `src/rules/index.ts`.

1. Implement the rule contract from `src/core/types`:

   ```ts
   export const myRule: RuleDefinition = {
     id: 'my-rule', // kebab-case, stable, unique
     title: 'Short title',
     description: 'What it reports, in one or two sentences.',
     severity: 'warning', // info | warning | error
     category: 'dependencies', // dependencies | imports | scripts | typescript | metadata
     recommendation: 'What the user should do about it.',
     docs: ruleDocsUrl('my-rule'),
     run(context) {
       context.report({ file: 'package.json', message: '…' });
     },
   };
   ```

2. Use the snapshot (`context.project`) instead of reading files again. The snapshot is built once
   by `src/core/analyzer` and contains manifests, imports, resolutions, config text and tsconfigs.
3. Report locations relative to the project root; rules never emit absolute paths.
4. If a finding depends on something DevGuard cannot prove, lower the severity or skip the finding.
5. Add a section to `docs/RULES.md` with the exact heading ``## `my-rule` `` — the catalogue test
   checks it.
6. Add tests in `tests/unit/rules/` covering a positive case, a negative case, and an edge case
   (generated files, monorepos, tests, dynamic imports, truncation).
7. If the rule reads the file system itself, keep the lookup lazy, cached, and bounded.

## Test conventions

- Unit tests build throwaway projects in a temporary directory with `tests/helpers/project.ts`, so
  every test states the exact files it needs.
- Fixtures under `tests/fixtures/` are full projects for integration tests; they are excluded from
  scans of other projects and from ESLint.
- Assert behaviour ("this project produces this finding at this location"), not snapshots of
  terminal output, except where the report format is the feature.
- Clean up temporary directories in `finally` blocks.

## Commit and pull request conventions

- Keep pull requests focused; one rule or one fix per pull request.
- Write commit subjects in the imperative mood (`add unused-script rule`).
- Describe the finding, the detection logic, its limits and the tests in the pull request body.
- Add a changeset for user-visible changes: `pnpm changeset`.

## Release process

DevGuard uses changesets. A maintainer merges the release pull request created by the release
workflow, which versions the package, updates `CHANGELOG.md` and publishes to npm with provenance.
Nothing is published automatically when a regular pull request merges.

## Reporting issues

Use the issue templates. Include the DevGuard version, Node version, package manager, the exact
command, and the JSON output when possible. Do not paste `.env` contents or credentials.
