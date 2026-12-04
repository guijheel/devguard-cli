import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  runConfigInitCommand,
  type ConfigInitDependencies,
} from '../../../src/cli/commands/config';
import { DEFAULT_CONFIG_CONTENT } from '../../../src/core/config';
import { createProject, projectFiles, type TempProject } from '../../helpers/project';

const projects: TempProject[] = [];

afterEach(async () => {
  await Promise.all(projects.splice(0).map((entry) => entry.cleanup()));
});

async function setup(files: Record<string, string> = {}): Promise<TempProject> {
  const project = await createProject(projectFiles({ files }));
  projects.push(project);
  return project;
}

function fakeDependencies(
  root: string,
  overrides: Partial<ConfigInitDependencies> = {},
): { deps: ConfigInitDependencies; stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];

  const deps: ConfigInitDependencies = {
    cwd: root,
    isInteractive: false,
    stdout: {
      write: (chunk: string) => {
        stdout.push(chunk);
        return true;
      },
      isTTY: false,
    },
    stderr: {
      write: (chunk: string) => {
        stderr.push(chunk);
        return true;
      },
    },
    confirm: async () => false,
    ...overrides,
  };

  return { deps, stdout, stderr };
}

async function readConfig(root: string, relativePath = 'devguard.config.json'): Promise<unknown> {
  return JSON.parse(await readFile(path.join(root, relativePath), 'utf8')) as unknown;
}

describe('runConfigInitCommand', () => {
  it('creates devguard.config.json with the documented defaults', async () => {
    const project = await setup();
    const { deps, stdout, stderr } = fakeDependencies(project.root);

    expect(await runConfigInitCommand({}, deps)).toBe(0);

    expect(await readConfig(project.root)).toEqual(DEFAULT_CONFIG_CONTENT);
    expect(stdout.join('')).toContain('Created devguard.config.json');
    expect(stdout.join('')).toContain('Available settings');
    expect(stdout.join('')).toContain('thresholdBytes');
    expect(stderr.join('')).toBe('');
  });

  it('refuses to overwrite an existing file in a non-interactive environment', async () => {
    const project = await setup({ 'devguard.config.json': '{\n  "severity": "warning"\n}\n' });
    const { deps, stderr } = fakeDependencies(project.root);

    expect(await runConfigInitCommand({}, deps)).toBe(2);

    expect(stderr.join('')).toContain('already exists');
    expect(stderr.join('')).toContain('--force');
    expect(await readConfig(project.root)).toEqual({ severity: 'warning' });
  });

  it('overwrites an existing file with --force', async () => {
    const project = await setup({ 'devguard.config.json': '{"severity":"warning"}\n' });
    const { deps } = fakeDependencies(project.root);

    expect(await runConfigInitCommand({ force: true }, deps)).toBe(0);
    expect(await readConfig(project.root)).toEqual(DEFAULT_CONFIG_CONTENT);
  });

  it('asks before overwriting in an interactive terminal', async () => {
    const project = await setup({ 'devguard.config.json': '{"severity":"warning"}\n' });

    const accepted = fakeDependencies(project.root, {
      isInteractive: true,
      confirm: async () => true,
    });
    expect(await runConfigInitCommand({}, accepted.deps)).toBe(0);
    expect(await readConfig(project.root)).toEqual(DEFAULT_CONFIG_CONTENT);

    const declined = fakeDependencies(project.root, {
      isInteractive: true,
      confirm: async () => false,
    });
    await writeFileText(project.root, '{"severity":"error"}\n');
    expect(await runConfigInitCommand({}, declined.deps)).toBe(2);
    expect(declined.stdout.join('')).toContain('Aborted');
    expect(await readConfig(project.root)).toEqual({ severity: 'error' });
  });

  it('writes to an explicit path', async () => {
    const project = await setup();
    const { deps, stdout } = fakeDependencies(project.root);

    expect(await runConfigInitCommand({ config: 'config/devguard.json' }, deps)).toBe(0);

    expect(await readConfig(project.root, 'config/devguard.json')).toEqual(DEFAULT_CONFIG_CONTENT);
    expect(stdout.join('')).toContain('Created config/devguard.json');
  });
});

async function writeFileText(root: string, content: string): Promise<void> {
  await writeFile(path.join(root, 'devguard.config.json'), content, 'utf8');
}
