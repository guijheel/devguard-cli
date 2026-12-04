import { DevGuardError } from '../../utils/errors';
import { escapeRegExp } from '../../utils/text';

/**
 * A matcher for the `ignore` configuration: POSIX-style glob patterns evaluated against paths
 * relative to the project root.
 *
 * The implementation is deliberately small and bounded: no third-party glob engine, no regular
 * expression backtracking on user input, and patterns that try to escape the project root are
 * rejected before any matching happens.
 */
export interface PathMatcher {
  readonly patterns: readonly string[];
  matches(relativePath: string): boolean;
}

const MAX_PATTERN_LENGTH = 512;
const MAX_PATTERN_SEGMENTS = 64;

interface CompiledPattern {
  source: string;
  segments: string[];
  hasMagic: boolean;
}

const segmentCache = new Map<string, RegExp>();

function invalid(pattern: string, reason: string): DevGuardError {
  return new DevGuardError('INVALID_CONFIG', `Ignore pattern "${pattern}" ${reason}`);
}

/**
 * Normalizes and validates one ignore pattern.
 *
 * Accepted forms: `src/generated/**`, `**\/*.test.ts`, `dist`, `src/generated` (a directory or file
 * plus everything below it). Backslashes are converted to `/` so the same configuration works on
 * Windows and Unix.
 */
export function normalizeIgnorePattern(pattern: string): string {
  const trimmed = pattern.trim();
  if (trimmed === '') throw invalid(pattern, 'must not be empty.');

  let value = trimmed.replace(/\\/g, '/');

  if (/^[A-Za-z]:\//.test(value)) {
    throw invalid(pattern, 'must be relative to the project root, not an absolute path.');
  }
  if (value.startsWith('/')) {
    throw invalid(pattern, 'must be relative to the project root, not an absolute path.');
  }
  if (value.startsWith('~')) {
    throw invalid(pattern, 'must be relative to the project root, not a home directory.');
  }
  if (value.startsWith('!')) {
    throw invalid(
      pattern,
      'uses negation, which is not supported. List the kept paths separately.',
    );
  }

  value = value.replace(/^\.\//, '').replace(/\/{2,}/g, '/');
  if (value.endsWith('/')) value = value.slice(0, -1);

  if (value === '' || value === '.') {
    throw invalid(pattern, 'must name a file or directory inside the project.');
  }
  if (value.length > MAX_PATTERN_LENGTH) {
    throw invalid(pattern, `is longer than ${MAX_PATTERN_LENGTH} characters.`);
  }

  const segments = value.split('/');
  if (segments.length > MAX_PATTERN_SEGMENTS) {
    throw invalid(pattern, `has more than ${MAX_PATTERN_SEGMENTS} path segments.`);
  }
  if (segments.some((segment) => segment === '..')) {
    throw invalid(pattern, 'must not contain "..". Ignored paths cannot leave the project root.');
  }
  if (segments.some((segment) => segment === '')) {
    throw invalid(pattern, 'contains an empty path segment.');
  }

  return value;
}

export function createPathMatcher(patterns: readonly string[]): PathMatcher {
  const compiled = patterns.map((pattern) => compilePattern(pattern));

  return {
    patterns: compiled.map((pattern) => pattern.source),
    matches(relativePath: string): boolean {
      if (compiled.length === 0) return false;

      const normalized = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
      if (normalized === '' || normalized === '.') return false;

      const pathSegments = normalized.split('/');
      return compiled.some((pattern) => matchesCompiled(pattern, pathSegments));
    },
  };
}

function compilePattern(pattern: string): CompiledPattern {
  const source = normalizeIgnorePattern(pattern);
  const segments = source.split('/');
  return {
    source,
    segments,
    hasMagic: segments.some((segment) => segment === '**' || /[*?]/.test(segment)),
  };
}

function matchesCompiled(pattern: CompiledPattern, pathSegments: string[]): boolean {
  if (!pattern.hasMagic) {
    const path = pathSegments.join('/');
    // A literal pattern matches the path itself and everything below it, so that
    // `ignore: ["src/generated"]` behaves like a directory exclusion.
    return path === pattern.source || path.startsWith(`${pattern.source}/`);
  }

  return matchSegments(pattern.segments, pathSegments, 0, 0, new Set<string>());
}

/**
 * Glob matching with `**` support and memoization.
 *
 * The visited-state set caps the work at O(pattern segments × path segments), so a crafted
 * pattern cannot trigger exponential backtracking.
 */
function matchSegments(
  pattern: string[],
  pathSegments: string[],
  patternIndex: number,
  pathIndex: number,
  visited: Set<string>,
): boolean {
  const key = `${patternIndex}:${pathIndex}`;
  if (visited.has(key)) return false;
  visited.add(key);

  if (patternIndex === pattern.length) return pathIndex === pathSegments.length;

  const segment = pattern[patternIndex] as string;

  if (segment === '**') {
    if (matchSegments(pattern, pathSegments, patternIndex + 1, pathIndex, visited)) return true;
    if (pathIndex < pathSegments.length) {
      return matchSegments(pattern, pathSegments, patternIndex, pathIndex + 1, visited);
    }
    return false;
  }

  if (pathIndex >= pathSegments.length) return false;
  if (!segmentMatches(segment, pathSegments[pathIndex] as string)) return false;

  return matchSegments(pattern, pathSegments, patternIndex + 1, pathIndex + 1, visited);
}

function segmentMatches(segment: string, value: string): boolean {
  if (!/[*?]/.test(segment)) return segment === value;

  let matcher = segmentCache.get(segment);
  if (!matcher) {
    const source = [...segment]
      .map((character) => {
        if (character === '*') return '[^/]*';
        if (character === '?') return '[^/]';
        return escapeRegExp(character);
      })
      .join('');
    matcher = new RegExp(`^${source}$`);
    segmentCache.set(segment, matcher);
  }

  return matcher.test(value);
}
