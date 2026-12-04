import { describe, expect, it } from 'vitest';
import { createProject, projectFiles } from '../helpers/project';
import { scanRoot } from '../helpers/scan';

const FILE_COUNT = 1_200;

describe('performance', () => {
  it(`scans ${FILE_COUNT} files with bounded time and memory`, async () => {
    const files: Record<string, string> = {};
    for (let index = 0; index < FILE_COUNT; index += 1) {
      files[`src/modules/module-${index}.ts`] = [
        "import { z } from 'zod';",
        `export const schema${index} = z.object({ id: z.number() });`,
      ].join('\n');
    }

    const project = await createProject(
      projectFiles({
        dependencies: { zod: '^3.23.8' },
        files,
      }),
    );

    try {
      const heapBefore = process.memoryUsage().heapUsed;
      const startedAt = performance.now();
      const result = await scanRoot(project.root);
      const durationMs = performance.now() - startedAt;
      const heapDeltaMb = (process.memoryUsage().heapUsed - heapBefore) / (1024 * 1024);

      console.log(
        `[perf] ${result.project.fileCount} files scanned in ${durationMs.toFixed(0)} ms, heap +${heapDeltaMb.toFixed(1)} MB`,
      );

      expect(result.project.fileCount).toBe(FILE_COUNT);
      expect(result.project.truncated).toBe(false);
      expect(result.summary.error).toBe(0);
      expect(result.summary.warning).toBe(0);
      expect(durationMs).toBeLessThan(30_000);
      expect(heapDeltaMb).toBeLessThan(256);
    } finally {
      await project.cleanup();
    }
  }, 120_000);
});
