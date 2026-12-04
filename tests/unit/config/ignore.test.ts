import { describe, expect, it } from 'vitest';
import { createPathMatcher, normalizeIgnorePattern } from '../../../src/core/config/ignore';
import { DevGuardError } from '../../../src/utils/errors';

function matcher(...patterns: string[]) {
  return createPathMatcher(patterns);
}

describe('normalizeIgnorePattern', () => {
  it('normalizes separators, leading ./ and trailing slashes', () => {
    expect(normalizeIgnorePattern('./src\\generated\\**')).toBe('src/generated/**');
    expect(normalizeIgnorePattern('build/')).toBe('build');
    expect(normalizeIgnorePattern('  dist/**  ')).toBe('dist/**');
  });

  it('rejects absolute paths, traversal, home directories and negation', () => {
    for (const pattern of [
      '/etc/passwd',
      'C:\\Windows\\**',
      '../outside/**',
      'src/../../x',
      '!keep/**',
      '~/secrets',
    ]) {
      expect(() => normalizeIgnorePattern(pattern), pattern).toThrow(DevGuardError);
    }
  });

  it('rejects empty patterns and the project root', () => {
    expect(() => normalizeIgnorePattern('   ')).toThrow(/must not be empty/);
    expect(() => normalizeIgnorePattern('.')).toThrow(/must name a file or directory/);
  });
});

describe('createPathMatcher', () => {
  it('matches nothing when no patterns are configured', () => {
    expect(matcher().matches('src/a.ts')).toBe(false);
  });

  it('treats a literal pattern as a file or directory prefix', () => {
    const paths = matcher('src/generated');

    expect(paths.matches('src/generated')).toBe(true);
    expect(paths.matches('src/generated/api.ts')).toBe(true);
    expect(paths.matches('src/generated/nested/deep.ts')).toBe(true);
    expect(paths.matches('src/generated-other/api.ts')).toBe(false);
    expect(paths.matches('src/lib/api.ts')).toBe(false);
  });

  it('supports ** globs', () => {
    const generated = matcher('src/generated/**');
    expect(generated.matches('src/generated')).toBe(true);
    expect(generated.matches('src/generated/a/b.ts')).toBe(true);
    expect(generated.matches('src/generatedx/a.ts')).toBe(false);

    const tests = matcher('**/*.test.ts');
    expect(tests.matches('index.test.ts')).toBe(true);
    expect(tests.matches('src/lib/thing.test.ts')).toBe(true);
    expect(tests.matches('src/lib/thing.ts')).toBe(false);
  });

  it('keeps * inside a single path segment', () => {
    const source = matcher('src/*.ts');
    expect(source.matches('src/a.ts')).toBe(true);
    expect(source.matches('src/lib/a.ts')).toBe(false);
  });

  it('matches ? as exactly one character', () => {
    const files = matcher('src/file?.ts');
    expect(files.matches('src/file1.ts')).toBe(true);
    expect(files.matches('src/file12.ts')).toBe(false);
  });

  it('is case-sensitive and accepts either path separator in the path', () => {
    const generated = matcher('src/Generated/**');
    expect(generated.matches('src/Generated/API.ts')).toBe(true);
    expect(generated.matches('src/generated/API.ts')).toBe(false);

    expect(matcher('src/**/*.ts').matches('src\\lib\\a.ts')).toBe(true);
  });

  it('never matches a path that escaped the project root', () => {
    expect(matcher('src').matches('../src/a.ts')).toBe(false);
    expect(matcher('src/**').matches('../src/a.ts')).toBe(false);
    // Traversal in the pattern itself is rejected before matching (see normalizeIgnorePattern).
    expect(() => normalizeIgnorePattern('../**')).toThrow();
  });

  it('handles a long chain of wildcards without pathological backtracking', () => {
    const start = Date.now();
    matcher('**/**/**/**/**/**/**/**/x.ts').matches('a/b/c/d/e/f/g/h/i/j/k/l.ts');
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
