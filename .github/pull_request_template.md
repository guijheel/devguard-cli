## Summary

<!-- What changes, and why. One or two sentences. -->

## Finding details

<!-- For a new rule or a change to a rule: what is reported, how it is detected, which cases must
stay silent. Skip this section for unrelated changes. -->

- Rule id:
- Default severity:
- Documentation section added to `docs/RULES.md`:

## Tests

<!-- Which tests cover the change: positive case, negative case, edge case. -->

## Checklist

- [ ] `pnpm typecheck` passes
- [ ] `pnpm lint` passes
- [ ] `pnpm test` passes
- [ ] `pnpm build` passes
- [ ] New or changed rules are documented in `docs/RULES.md`
- [ ] New findings are tested for false positives (generated files, tests, monorepos, dynamic imports)
- [ ] The scanned project is never modified by DevGuard
- [ ] No secrets, tokens or `.env` values appear in output or tests
- [ ] A changeset was added for user-visible changes (`pnpm changeset`)

## Linked issues

<!-- Closes #123 -->
