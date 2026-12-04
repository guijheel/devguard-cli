const ANSI = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  blue: '\u001b[34m',
  magenta: '\u001b[35m',
  cyan: '\u001b[36m',
  gray: '\u001b[90m',
} as const;

export interface Colorizer {
  enabled: boolean;
  bold(text: string): string;
  dim(text: string): string;
  red(text: string): string;
  green(text: string): string;
  yellow(text: string): string;
  blue(text: string): string;
  cyan(text: string): string;
  gray(text: string): string;
}

function wrap(enabled: boolean, code: string, text: string): string {
  return enabled ? `${code}${text}${ANSI.reset}` : text;
}

export function createColorizer(enabled: boolean): Colorizer {
  return {
    enabled,
    bold: (text) => wrap(enabled, ANSI.bold, text),
    dim: (text) => wrap(enabled, ANSI.dim, text),
    red: (text) => wrap(enabled, ANSI.red, text),
    green: (text) => wrap(enabled, ANSI.green, text),
    yellow: (text) => wrap(enabled, ANSI.yellow, text),
    blue: (text) => wrap(enabled, ANSI.blue, text),
    cyan: (text) => wrap(enabled, ANSI.cyan, text),
    gray: (text) => wrap(enabled, ANSI.gray, text),
  };
}

/** Color output is enabled only for TTYs, and can be disabled with `NO_COLOR` or `--no-color`. */
export function shouldUseColor(stream: { isTTY?: boolean } = process.stdout): boolean {
  if (process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== '') return false;
  if (process.env.FORCE_COLOR === '1') return true;
  return stream.isTTY === true;
}
