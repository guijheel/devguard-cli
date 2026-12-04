import type { Severity } from '../../core/types';
import { rules } from '../../rules';
import { createColorizer, shouldUseColor } from '../../utils/color';
import { getVersion, TOOL_NAME } from '../../utils/package-info';

export interface RawRulesOptions {
  json?: boolean;
  color?: boolean;
}

export interface RulesStreams {
  stdout: { write(chunk: string): boolean; isTTY?: boolean };
}

const SYMBOLS: Record<Severity, string> = {
  error: '✖',
  warning: '⚠',
  info: 'ℹ',
};

export function runRulesCommand(
  raw: RawRulesOptions,
  streams: RulesStreams = { stdout: process.stdout },
): number {
  if (raw.json === true) {
    const payload = {
      tool: { name: TOOL_NAME, version: getVersion() },
      rules: rules.map((rule) => ({
        id: rule.id,
        title: rule.title,
        description: rule.description,
        severity: rule.severity,
        category: rule.category,
        recommendation: rule.recommendation,
        docs: rule.docs,
      })),
    };
    streams.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return 0;
  }

  const color = createColorizer(raw.color !== false && shouldUseColor(streams.stdout));
  const idWidth = Math.max(...rules.map((rule) => rule.id.length));
  const categoryWidth = Math.max(...rules.map((rule) => rule.category.length));

  const lines: string[] = [];
  lines.push(`${color.bold('devguard rules')} ${color.gray(`(${rules.length})`)}`);
  lines.push('');

  for (const rule of rules) {
    const label = `${SYMBOLS[rule.severity]} ${rule.severity}`.padEnd(10);
    const colored =
      rule.severity === 'error'
        ? color.red(label)
        : rule.severity === 'warning'
          ? color.yellow(label)
          : color.cyan(label);
    lines.push(
      `  ${rule.id.padEnd(idWidth)}  ${colored}  ${rule.category.padEnd(categoryWidth)}  ${rule.title}`,
    );
  }

  lines.push('');
  lines.push(
    color.gray(
      'Run `devguard scan` to see findings, or `devguard rules --json` for the full catalogue.',
    ),
  );

  streams.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}
