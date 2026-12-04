import type { AnalyzedPackage, ProjectInfo } from '../../core/types';

/**
 * Script names that are meaningful on their own or are run by npm itself.
 *
 * `npm run build` is a documented entry point of almost every repository and is frequently invoked
 * by a human rather than by CI, so reporting it as unused would be noise. The rule targets
 * auxiliary scripts (`deploy:staging`, `seed:db`, …) that nothing references.
 */
const CONVENTIONAL_SCRIPTS: ReadonlySet<string> = new Set([
  'build',
  'clean',
  'dev',
  'format',
  'install',
  'lint',
  'pack',
  'postinstall',
  'preinstall',
  'prepare',
  'prepack',
  'prepublish',
  'prepublishOnly',
  'postpack',
  'preview',
  'publish',
  'release',
  'restart',
  'start',
  'stop',
  'test',
  'typecheck',
  'version',
  'watch',
]);

export function isConventionalScriptName(name: string): boolean {
  if (CONVENTIONAL_SCRIPTS.has(name)) return true;
  if (name.startsWith('pre') && CONVENTIONAL_SCRIPTS.has(name.slice(3))) return true;
  if (name.startsWith('post') && CONVENTIONAL_SCRIPTS.has(name.slice(4))) return true;
  return false;
}

export interface ScriptReferenceSources {
  /** Text of every configuration file in the repository (CI workflows included). */
  configText: string;
  /** Commands of every script in every package, without the script being examined. */
  otherCommands: string;
}

export function buildScriptReferenceSources(
  project: ProjectInfo,
  packageEntry: AnalyzedPackage,
  scriptName: string,
): ScriptReferenceSources {
  const configParts: string[] = [];
  for (const config of project.configFiles) configParts.push(config.text);

  const commandParts: string[] = [];
  for (const pkg of project.packages) {
    for (const [name, command] of Object.entries(pkg.scripts)) {
      if (pkg.directory === packageEntry.directory && name === scriptName) continue;
      commandParts.push(command);
    }
  }

  return {
    configText: configParts.join('\n'),
    otherCommands: commandParts.join('\n'),
  };
}
