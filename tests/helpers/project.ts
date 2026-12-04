import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HELPERS_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));

export interface TempProject {
  root: string;
  cleanup(): Promise<void>;
}

/** Creates a throwaway project on disk; every test that needs files builds its own. */
export async function createProject(files: Record<string, string>): Promise<TempProject> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'devguard-'));

  for (const [relativePath, content] of Object.entries(files)) {
    const absolutePath = path.join(root, relativePath);
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content, 'utf8');
  }

  return {
    root,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}

export function fixtureProject(name: string): string {
  const root = path.resolve(HELPERS_DIRECTORY, '..', 'fixtures', name);
  if (!existsSync(path.join(root, 'package.json'))) {
    throw new Error(`Fixture "${name}" does not contain a package.json.`);
  }
  return root;
}

export function manifest(value: Record<string, unknown>): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export const COMPLETE_METADATA = {
  description: 'Test project.',
  license: 'MIT',
  keywords: ['test'],
  repository: 'https://example.com/test-project.git',
} as const;

export interface ProjectSpec {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  /** Extra `package.json` fields, merged last so they can override anything above. */
  packageJson?: Record<string, unknown>;
  /** Extra files, keyed by path relative to the project root. */
  files?: Record<string, string>;
  /** `compilerOptions` merged over strict defaults; `null` omits the tsconfig entirely. */
  tsconfig?: Record<string, unknown> | null;
}

export function projectFiles(spec: ProjectSpec = {}): Record<string, string> {
  const files: Record<string, string> = {};

  const manifestValue: Record<string, unknown> = {
    name: spec.name ?? 'test-project',
    version: '1.0.0',
    private: true,
    ...COMPLETE_METADATA,
    scripts: spec.scripts ?? { build: 'tsc -p tsconfig.json' },
    dependencies: spec.dependencies ?? {},
    devDependencies: spec.devDependencies ?? {},
    ...(spec.peerDependencies ? { peerDependencies: spec.peerDependencies } : {}),
    ...(spec.optionalDependencies ? { optionalDependencies: spec.optionalDependencies } : {}),
    ...spec.packageJson,
  };
  files['package.json'] = manifest(manifestValue);

  if (spec.tsconfig !== null) {
    files['tsconfig.json'] = `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          strict: true,
          ...spec.tsconfig,
        },
        include: ['src'],
      },
      null,
      2,
    )}\n`;
  }

  Object.assign(files, spec.files ?? {});
  return files;
}
