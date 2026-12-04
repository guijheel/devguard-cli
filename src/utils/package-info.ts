import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TOOL_NAME = 'devguard';
export const PACKAGE_NAME = 'devguard-cli';

let cachedVersion: string | null = null;

/**
 * Reads the version from the closest `package.json` that belongs to this CLI.
 *
 * The module can be executed from `src/` (tests, `tsup --watch`) or `dist/`, so candidate
 * locations are probed instead of assuming a fixed depth.
 */
export function getVersion(): string {
  if (cachedVersion) return cachedVersion;

  for (const relative of ['../package.json', '../../package.json', '../../../package.json']) {
    try {
      const manifestPath = fileURLToPath(new URL(relative, import.meta.url));
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        name?: string;
        version?: string;
      };
      if (manifest.version && manifest.name === PACKAGE_NAME) {
        cachedVersion = manifest.version;
        return cachedVersion;
      }
    } catch {
      // Try the next candidate.
    }
  }

  cachedVersion = '0.0.0-dev';
  return cachedVersion;
}
