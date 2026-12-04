import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { CONFIG_FILENAME, CONFIG_SCHEMA_URL, DEFAULT_CONFIG_CONTENT } from '../../core/config';
import { findProjectRoot } from '../../core/project-discovery';
import { createColorizer, shouldUseColor } from '../../utils/color';
import { toRelative } from '../../utils/paths';

export interface RawConfigInitOptions {
  force?: boolean;
  config?: string;
  color?: boolean;
}

export interface ConfigInitDependencies {
  stdout: { write(chunk: string): boolean; isTTY?: boolean };
  stderr: { write(chunk: string): boolean };
  /** Injected so that the interactive path is testable without a terminal. */
  isInteractive: boolean;
  confirm: (question: string) => Promise<boolean>;
  cwd: string;
}

export async function runConfigInitCommand(
  raw: RawConfigInitOptions = {},
  deps: ConfigInitDependencies = defaultDependencies(),
): Promise<number> {
  const root = findProjectRoot(deps.cwd);
  const target = raw.config ? path.resolve(deps.cwd, raw.config) : path.join(root, CONFIG_FILENAME);
  const displayPath = displayPathFor(root, target);

  if (existsSync(target) && raw.force !== true) {
    if (!deps.isInteractive) {
      deps.stderr.write(
        `devguard: ${displayPath} already exists. Re-run with --force to overwrite it.\n`,
      );
      return 2;
    }

    const confirmed = await deps.confirm(`${displayPath} already exists. Overwrite? (y/N) `);
    if (!confirmed) {
      deps.stdout.write('Aborted: the existing configuration was not changed.\n');
      return 2;
    }
  }

  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(DEFAULT_CONFIG_CONTENT, null, 2)}\n`, 'utf8');

  const color = createColorizer(raw.color !== false && shouldUseColor(deps.stdout));
  const lines: string[] = [];
  lines.push(`${color.green('Created')} ${displayPath}`);
  lines.push('');
  lines.push(color.bold('Available settings'));
  lines.push('  framework     "auto" detects the framework; or react, next, expo, node');
  lines.push('  severity      "info", "warning" or "error" — minimum severity to report');
  lines.push('  ignore        glob patterns relative to the project root, e.g. "src/generated/**"');
  lines.push('  ignoreRules   rule ids to skip, e.g. ["unused-script"]');
  lines.push('  rules         per-rule { enabled, severity, options }');
  lines.push(
    '                options: unused-dependency.ignore, oversized-dependency.thresholdBytes',
  );
  lines.push('');
  lines.push(
    color.gray(
      'Documentation: https://github.com/guijheel/devguard-cli/blob/main/docs/CONFIGURATION.md',
    ),
  );
  lines.push(color.gray(`Schema: ${CONFIG_SCHEMA_URL}`));

  deps.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

function displayPathFor(root: string, target: string): string {
  const relative = path.relative(root, target);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    return target.split(path.sep).join('/');
  }
  return toRelative(root, target);
}

function defaultDependencies(): ConfigInitDependencies {
  return {
    stdout: process.stdout,
    stderr: process.stderr,
    isInteractive: process.stdin.isTTY === true,
    cwd: process.cwd(),
    confirm: async (question: string): Promise<boolean> => {
      const interface_ = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        const answer = await interface_.question(question);
        return /^y(es)?$/i.test(answer.trim());
      } finally {
        interface_.close();
      }
    },
  };
}
