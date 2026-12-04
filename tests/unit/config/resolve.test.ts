import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveScanOptions } from '../../../src/core/analyzer/options';
import { resolveConfig } from '../../../src/core/config';
import type { ScanOptions } from '../../../src/core/types';
import { DevGuardError } from '../../../src/utils/errors';
import { createProject, manifest, projectFiles, type TempProject } from '../../helpers/project';

const projects: TempProject[] = [];

afterEach(async () => {
  await Promise.all(projects.splice(0).map((entry) => entry.cleanup()));
});

async function make(files: Record<string, string>): Promise<TempProject> {
  const created = await createProject(files);
  projects.push(created);
  return created;
}

async function resolve(
  files: Record<string, string>,
  options: ScanOptions = {},
  cwd?: string,
): Promise<Awaited<ReturnType<typeof resolveConfig>>> {
  const created = await make(files);
  return resolveConfig(
    resolveScanOptions({ cwd: cwd ? path.join(created.root, cwd) : created.root, ...options }),
  );
}

const CONFIG = 'devguard.config.json';

function configFile(value: Record<string, unknown>): string {
  return manifest(value);
}

describe('resolveConfig', () => {
  it('uses built-in defaults when no configuration exists', async () => {
    const config = await resolve(projectFiles());

    expect(config.file).toBeNull();
    expect(config.severity).toBe('info');
    expect(config.framework).toBeNull();
    expect(config.ignorePatterns).toEqual([]);
    expect(config.matcher.matches('src/index.ts')).toBe(false);
    expect(config.ignoredRules.size).toBe(0);
    expect(config.ruleSettings.get('unused-script')).toEqual({
      enabled: true,
      severity: null,
      options: {},
    });
  });

  it('discovers the configuration at the project root from a subdirectory', async () => {
    const config = await resolve(
      projectFiles({
        files: { [CONFIG]: configFile({ severity: 'warning' }), 'src/deep/file.ts': '' },
      }),
      {},
      'src/deep',
    );

    expect(config.file?.displayPath).toBe(CONFIG);
    expect(config.severity).toBe('warning');
  });

  it('uses an explicit configuration path', async () => {
    const config = await resolve(
      projectFiles({ files: { 'config/devguard.json': configFile({ severity: 'error' }) } }),
      { configPath: 'config/devguard.json' },
    );

    expect(config.file?.displayPath).toBe('config/devguard.json');
    expect(config.severity).toBe('error');
  });

  it('fails when the explicit configuration file does not exist', async () => {
    const created = await make(projectFiles());

    await expect(
      resolveConfig(resolveScanOptions({ cwd: created.root, configPath: 'missing.json' })),
    ).rejects.toMatchObject({ code: 'INVALID_CONFIG' });
    await expect(
      resolveConfig(resolveScanOptions({ cwd: created.root, configPath: 'missing.json' })),
    ).rejects.toThrow(/Configuration file not found/);
  });

  it('reports invalid JSON instead of ignoring the file', async () => {
    const created = await make(projectFiles({ files: { [CONFIG]: '{ "severity": "warning", }' } }));

    const scan = resolveConfig(resolveScanOptions({ cwd: created.root }));
    await expect(scan).rejects.toMatchObject({ code: 'INVALID_CONFIG' });
    await expect(scan).rejects.toThrow(/Unable to parse devguard\.config\.json/);
    await expect(scan).rejects.toThrow(/strict JSON/);
  });

  it('reports invalid properties with the file name', async () => {
    const created = await make(
      projectFiles({ files: { [CONFIG]: configFile({ ignoreRule: ['unused-script'] }) } }),
    );

    await expect(resolveConfig(resolveScanOptions({ cwd: created.root }))).rejects.toThrow(
      /Invalid configuration in devguard\.config\.json[\s\S]*"ignoreRule" is not a supported property/,
    );
  });

  it('gives CLI arguments precedence over the configuration file', async () => {
    const files = projectFiles({
      files: { [CONFIG]: configFile({ severity: 'warning', framework: 'next' }) },
    });

    const fromFile = await resolve(files);
    expect(fromFile.severity).toBe('warning');
    expect(fromFile.framework).toBe('next');

    const fromCli = await resolve(files, { minSeverity: 'error', framework: 'react' });
    expect(fromCli.severity).toBe('error');
    expect(fromCli.framework).toBe('react');
  });

  it('treats "framework": "auto" as detect automatically', async () => {
    const config = await resolve(
      projectFiles({ files: { [CONFIG]: configFile({ framework: 'auto' }) } }),
    );

    expect(config.framework).toBeNull();
  });

  it('merges ignore patterns from the file and the CLI without duplicates', async () => {
    const config = await resolve(
      projectFiles({
        files: { [CONFIG]: configFile({ ignore: ['src/generated/**', 'dist/**'] }) },
      }),
      { ignore: ['src/generated/**', '**/*.test.ts'] },
    );

    expect(config.ignorePatterns).toEqual(['src/generated/**', 'dist/**', '**/*.test.ts']);
    expect(config.matcher.matches('src/generated/api.ts')).toBe(true);
    expect(config.matcher.matches('src/lib/thing.test.ts')).toBe(true);
    expect(config.matcher.matches('src/index.ts')).toBe(false);
  });

  it('merges ignored rules from the file and the CLI', async () => {
    const config = await resolve(
      projectFiles({ files: { [CONFIG]: configFile({ ignoreRules: ['unused-script'] }) } }),
      { ignoreRules: ['oversized-dependency'] },
    );

    expect([...config.ignoredRules].sort()).toEqual(['oversized-dependency', 'unused-script']);
    expect(config.ruleSettings.get('unused-script')?.enabled).toBe(false);
    expect(config.ruleSettings.get('oversized-dependency')?.enabled).toBe(false);
    expect(config.ruleSettings.get('missing-dependency')?.enabled).toBe(true);
  });

  it('applies per-rule enabled, severity and options', async () => {
    const config = await resolve(
      projectFiles({
        files: {
          [CONFIG]: configFile({
            rules: {
              'duplicate-dependency': { enabled: false },
              'unused-dependency': {
                severity: 'error',
                options: { ignore: ['pino-pretty'] },
              },
            },
          }),
        },
      }),
    );

    expect(config.ruleSettings.get('duplicate-dependency')?.enabled).toBe(false);
    expect(config.ruleSettings.get('unused-dependency')?.severity).toBe('error');
    expect(config.ruleSettings.get('unused-dependency')?.options).toEqual({
      ignore: ['pino-pretty'],
    });
    expect(config.ruleSettings.get('missing-dependency')?.severity).toBeNull();
  });

  it('rejects unknown rule ids on the command line', async () => {
    const created = await make(projectFiles());

    await expect(
      resolveConfig(resolveScanOptions({ cwd: created.root, ignoreRules: ['unused-scripts'] })),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION' });
    await expect(
      resolveConfig(resolveScanOptions({ cwd: created.root, ignoreRules: ['unused-scripts'] })),
    ).rejects.toThrow(/unknown rule "unused-scripts"/);
  });

  it('labels ignore pattern errors by their source', async () => {
    const withFile = await make(
      projectFiles({ files: { [CONFIG]: configFile({ ignore: ['/etc/**'] }) } }),
    );

    await expect(resolveConfig(resolveScanOptions({ cwd: withFile.root }))).rejects.toMatchObject({
      code: 'INVALID_CONFIG',
    });

    const fromCli = await make(projectFiles());
    await expect(
      resolveConfig(resolveScanOptions({ cwd: fromCli.root, ignore: ['/etc/**'] })),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION' });
    await expect(
      resolveConfig(resolveScanOptions({ cwd: fromCli.root, ignore: ['/etc/**'] })),
    ).rejects.toThrow(/--ignore/);
  });

  it('has one configuration boundary per project: the nearest package.json', async () => {
    const monorepo = projectFiles({
      name: 'monorepo',
      files: {
        'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
        'pnpm-lock.yaml': '',
        [CONFIG]: configFile({ severity: 'warning', ignoreRules: ['unused-script'] }),
        'packages/app/package.json': manifest({ name: 'app', version: '1.0.0' }),
        'packages/app/devguard.config.json': configFile({ severity: 'error' }),
      },
    });

    const fromRoot = await resolve(monorepo);
    expect(fromRoot.file?.displayPath).toBe(CONFIG);
    expect(fromRoot.severity).toBe('warning');

    // Inside a workspace package the nearest package.json defines the boundary, so the root
    // configuration is not applied implicitly.
    const fromWorkspace = await resolve(monorepo, {}, 'packages/app');
    expect(fromWorkspace.file?.displayPath).toBe('devguard.config.json');
    expect(fromWorkspace.severity).toBe('error');
  });
});

describe('resolveScanOptions', () => {
  it('validates programmatic options', () => {
    expect(() => resolveScanOptions({ configPath: '   ' })).toThrow(DevGuardError);
    expect(() => resolveScanOptions({ ignore: 'src' as unknown as string[] })).toThrow(
      /ignore must be an array/,
    );
    expect(() => resolveScanOptions({ ignoreRules: [42] as unknown as string[] })).toThrow(
      /ignoreRules must be an array of strings/,
    );
  });

  it('keeps severity and framework unset so configuration can decide', () => {
    const resolved = resolveScanOptions();
    expect(resolved.minSeverity).toBeNull();
    expect(resolved.framework).toBeNull();
    expect(resolved.configPath).toBeNull();
    expect(resolved.ignore).toEqual([]);
    expect(resolved.ignoreRules).toEqual([]);
  });
});
