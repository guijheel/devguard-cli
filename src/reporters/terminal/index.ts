import type { RuleIssue, ScanResult, Severity } from '../../core/types';
import { createColorizer, type Colorizer } from '../../utils/color';
import { formatLocation } from '../../utils/paths';

export interface TerminalReportOptions {
  color: boolean;
}

const SYMBOLS: Record<Severity, string> = {
  error: '✖',
  warning: '⚠',
  info: 'ℹ',
};

export function renderTerminalReport(result: ScanResult, options: TerminalReportOptions): string {
  const color = createColorizer(options.color);
  const lines: string[] = [];

  lines.push(
    `${color.bold('devguard')} ${result.tool.version} ${color.gray('·')} ${result.project.root}`,
  );
  lines.push(color.gray(describeProject(result)));
  if (result.config.file) {
    lines.push(color.gray(`config: ${result.config.file}`));
  }
  lines.push('');

  if (result.issues.length === 0) {
    lines.push(color.green('No issues found.'));
    lines.push('');
  } else {
    for (const issue of result.issues) {
      lines.push(...renderIssue(issue, color));
      lines.push('');
    }
  }

  if (result.notes.length > 0) {
    for (const note of result.notes) {
      lines.push(color.yellow(note));
    }
    lines.push('');
  }

  if (result.project.truncated) {
    lines.push(
      color.yellow(
        'Scan truncated: the file limit was reached, so unused dependency results were skipped.',
      ),
    );
    lines.push('');
  }

  lines.push(renderSummary(result, color));
  return lines.join('\n');
}

function describeProject(result: ScanResult): string {
  const parts: string[] = [];
  parts.push(
    result.project.packageManager === 'unknown'
      ? 'no lockfile detected'
      : result.project.packageManager,
  );
  parts.push(result.project.frameworks.join(' + '));
  parts.push(
    result.project.packageCount === 1 ? '1 package' : `${result.project.packageCount} packages`,
  );
  if (result.project.isMonorepo) parts.push('monorepo');
  parts.push(
    result.project.fileCount === 1 ? '1 file scanned' : `${result.project.fileCount} files scanned`,
  );
  return parts.join(' · ');
}

function severityLabel(severity: Severity): string {
  return `${SYMBOLS[severity]} ${severity}`;
}

function colorizeSeverity(color: Colorizer, severity: Severity, text: string): string {
  if (severity === 'error') return color.red(text);
  if (severity === 'warning') return color.yellow(text);
  return color.cyan(text);
}

function renderIssue(issue: RuleIssue, color: Colorizer): string[] {
  const lines: string[] = [];
  const location = issue.file
    ? formatLocation(issue.file, issue.line === undefined ? undefined : issue.line, issue.column)
    : null;

  const heading = [
    colorizeSeverity(color, issue.severity, severityLabel(issue.severity).padEnd(10)),
    color.bold(issue.ruleId),
    location ? color.gray(location) : '',
  ]
    .filter((part) => part !== '')
    .join('  ');

  lines.push(heading);

  for (const line of issue.message.split('\n')) {
    lines.push(`  ${line}`);
  }

  if (issue.details) {
    for (const line of issue.details.split('\n')) {
      lines.push(`  ${color.gray(line)}`);
    }
  }

  if (issue.recommendation) {
    for (const line of issue.recommendation.split('\n')) {
      lines.push(`  ${color.blue('→')} ${line}`);
    }
  }

  lines.push(`  ${color.gray(issue.docs)}`);
  return lines;
}

function renderSummary(result: ScanResult, color: Colorizer): string {
  if (result.issues.length === 0) {
    return color.green(`No issues (${formatDuration(result.durationMs)})`);
  }

  const parts: string[] = [];
  if (result.summary.error > 0) {
    parts.push(color.red(plural(result.summary.error, 'error')));
  }
  if (result.summary.warning > 0) {
    parts.push(color.yellow(plural(result.summary.warning, 'warning')));
  }
  if (result.summary.info > 0) {
    parts.push(color.cyan(plural(result.summary.info, 'info finding')));
  }

  return `${color.bold('Summary:')} ${parts.join(', ')} ${color.gray(`(${formatDuration(result.durationMs)})`)}`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${milliseconds} ms`;
  return `${(milliseconds / 1000).toFixed(1)} s`;
}
