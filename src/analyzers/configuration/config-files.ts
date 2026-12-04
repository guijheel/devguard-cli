import { readFile } from 'node:fs/promises';
import type { AnalyzedConfigFile } from '../../core/types';
import { mapWithConcurrency } from '../../utils/concurrency';
import type { WalkedFile } from '../imports/file-walker';

/** Config files are small; anything above this is generated or vendored and is not read. */
const MAX_CONFIG_BYTES = 512 * 1024;

/**
 * Reads the text of configuration files (tool configs, CI workflows, Dockerfiles).
 *
 * Rules search this text before declaring a dependency unused or a script dead: a package can be
 * perfectly used without ever being imported, for example an ESLint plugin referenced by shorthand.
 */
export async function collectConfigTexts(
  files: readonly WalkedFile[],
): Promise<AnalyzedConfigFile[]> {
  const configFiles = files.filter((file) => file.category === 'config');

  const texts = await mapWithConcurrency(configFiles, 16, async (file) => {
    try {
      const text = await readFile(file.absolutePath, 'utf8');
      if (text.length > MAX_CONFIG_BYTES) return null;
      return { relativePath: file.relativePath, text } satisfies AnalyzedConfigFile;
    } catch {
      return null;
    }
  });

  return texts.filter((entry): entry is AnalyzedConfigFile => entry !== null);
}
