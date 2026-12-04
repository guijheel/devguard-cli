/**
 * Whole-token search used to decide whether a dependency or script is referenced somewhere.
 *
 * The token must not be preceded or followed by identifier characters, so `react` does not match
 * inside `react-dom` or `preact`. A trailing `/` is allowed because `react/jsx-runtime` is still a
 * reference to `react`.
 */
export function containsToken(haystack: string, token: string): boolean {
  if (!token) return false;
  try {
    return findToken(haystack, token) !== -1;
  } catch {
    return false;
  }
}

export function findToken(haystack: string, token: string): number {
  return haystack.search(tokenPattern(token));
}

/**
 * Stricter whole-token search for npm script names.
 *
 * A script named `deploy` must not be considered used because a command mentions
 * `deploy.mjs`, and `deploy` must not match inside `deploy:docs`: both are different commands.
 */
export function containsScriptToken(haystack: string, token: string): boolean {
  if (!token) return false;
  const escaped = escapeRegExp(token);
  try {
    return new RegExp(`(^|[^A-Za-z0-9_$@.:/-])${escaped}(?![A-Za-z0-9_$.:/-])`).test(haystack);
  } catch {
    return false;
  }
}

export function tokenPattern(token: string): RegExp {
  const escaped = escapeRegExp(token);
  return new RegExp(`(^|[^A-Za-z0-9_$@.-])${escaped}(?![A-Za-z0-9_$-])`);
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function runPatternsInText(
  text: string,
  patterns: Array<{ pattern: RegExp; group: number }>,
): Array<{ value: string; index: number }> {
  const results: Array<{ value: string; index: number }> = [];
  for (const { pattern, group } of patterns) {
    const global = new RegExp(
      pattern.source,
      pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
    );
    let match: RegExpExecArray | null;
    while ((match = global.exec(text)) !== null) {
      const value = match[group];
      if (value !== undefined && value !== '') {
        results.push({ value, index: match.index });
      }
      if (match[0].length === 0) global.lastIndex += 1;
    }
  }
  results.sort((a, b) => a.index - b.index);
  return results;
}

export function lineAndColumnAt(text: string, index: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lineStart = i + 1;
    }
  }
  return { line, column: index - lineStart + 1 };
}
