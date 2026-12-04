import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProject, fixtureProject, projectFiles } from '../helpers/project';

const CLI_PATH = path.resolve(process.cwd(), 'dist', 'cli', 'index.js');
const HAS_BUILD = existsSync(CLI_PATH);

function runCli(args: string[], cwd: string) {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });

  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

describe.skipIf(!HAS_BUILD)('built CLI', () => {
  it('prints the package version', () => {
    const result = runCli(['--version'], process.cwd());

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('exits 0 for a clean project', () => {
    const result = runCli(['scan', '--json'], fixtureProject('valid-next-app'));

    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout) as { issues: unknown[]; summary: { total: number } };
    expect(payload.issues).toEqual([]);
    expect(payload.summary.total).toBe(0);
  });

  it('exits 1 on errors and prints JSON when asked', () => {
    const result = runCli(['scan', '--json'], fixtureProject('invalid-node-app'));

    expect(result.status).toBe(1);
    const payload = JSON.parse(result.stdout) as { summary: { error: number } };
    expect(payload.summary.error).toBeGreaterThan(0);
  });

  it('fails on warnings only in CI mode', async () => {
    const project = await createProject(
      projectFiles({
        dependencies: { lodash: '^4.17.21' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    try {
      const normal = runCli(['scan', '--json'], project.root);
      expect(normal.status).toBe(0);
      const normalPayload = JSON.parse(normal.stdout) as {
        summary: { error: number; warning: number };
      };
      expect(normalPayload.summary.error).toBe(0);
      expect(normalPayload.summary.warning).toBe(1);

      const ci = runCli(['scan', '--json', '--ci'], project.root);
      expect(ci.status).toBe(1);
    } finally {
      await project.cleanup();
    }
  });

  it('lists the rule catalogue as JSON', () => {
    const result = runCli(['rules', '--json'], process.cwd());

    expect(result.status).toBe(0);
    const payload = JSON.parse(result.stdout) as {
      rules: Array<{ id: string; docs: string; severity: string }>;
    };
    expect(payload.rules.length).toBeGreaterThanOrEqual(10);
    expect(payload.rules.every((rule) => rule.docs.includes(`#${rule.id}`))).toBe(true);
  });

  it('renders the rules list for humans', () => {
    const result = runCli(['rules'], process.cwd());

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('devguard rules');
    expect(result.stdout).toContain('unused-dependency');
  });

  it('rejects a framework the project does not declare', () => {
    const result = runCli(['scan', '--framework', 'expo'], fixtureProject('valid-next-app'));

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('expo');
  });

  it('rejects unknown options with exit code 2', () => {
    const result = runCli(['scan', '--nope'], fixtureProject('valid-next-app'));
    expect(result.status).toBe(2);
  });

  it('rejects an invalid severity value', () => {
    const result = runCli(['scan', '--severity', 'loud'], fixtureProject('valid-next-app'));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('severity');
  });
});
