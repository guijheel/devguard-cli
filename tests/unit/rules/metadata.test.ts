import { describe, expect, it } from 'vitest';
import { issuesOf, scanFiles } from '../../helpers/scan';
import { projectFiles } from '../../helpers/project';

describe('missing-package-metadata', () => {
  it('reports every missing field in a single finding', async () => {
    const result = await scanFiles(
      projectFiles({
        packageJson: {
          description: undefined,
          license: undefined,
          keywords: undefined,
          repository: undefined,
        },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    const issues = issuesOf(result, 'missing-package-metadata');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.severity).toBe('info');
    expect(issues[0]?.file).toBe('package.json');
    for (const field of ['description', 'license', 'repository', 'keywords']) {
      expect(issues[0]?.message).toContain(field);
    }
  });

  it('accepts complete metadata', async () => {
    const result = await scanFiles(
      projectFiles({
        packageJson: { private: false },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'missing-package-metadata')).toEqual([]);
  });

  it('checks name and version for publishable packages', async () => {
    const result = await scanFiles(
      projectFiles({
        packageJson: { private: false, version: undefined },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    const issues = issuesOf(result, 'missing-package-metadata');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('version');
  });
});
