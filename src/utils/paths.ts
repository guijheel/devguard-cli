import path from 'node:path';

/** Converts a path to POSIX separators so that reports are stable across platforms. */
export function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

/** A path relative to the project root, POSIX-style. The root itself becomes `.`. */
export function toRelative(root: string, absolutePath: string): string {
  const relative = path.relative(root, absolutePath);
  if (relative === '') return '.';
  return toPosix(relative);
}

/** True when `child` is inside `parent` (or is `parent`). */
export function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function formatLocation(file: string, line?: number, column?: number): string {
  if (line === undefined) return file;
  if (column === undefined) return `${file}:${line}`;
  return `${file}:${line}:${column}`;
}

export function humanBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
}
