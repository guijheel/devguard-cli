import type { RuleDefinition } from '../../core/types';
import { containsScriptToken } from '../../utils/text';
import { ruleDocsUrl } from '../docs';
import { manifestRelativePath } from '../helpers/manifest';
import { buildScriptReferenceSources, isConventionalScriptName } from '../helpers/scripts';

export const unusedScriptRule: RuleDefinition = {
  id: 'unused-script',
  title: 'Unused npm script',
  description:
    'A package script is not referenced by any other script, CI workflow, Dockerfile or tool configuration.',
  severity: 'info',
  category: 'scripts',
  recommendation:
    'Remove the script when it is not run manually, or reference it from CI so that its purpose is discoverable.',
  docs: ruleDocsUrl('unused-script'),
  run(context) {
    for (const packageEntry of context.project.packages) {
      for (const [name, command] of Object.entries(packageEntry.scripts)) {
        if (isConventionalScriptName(name)) continue;

        const sources = buildScriptReferenceSources(context.project, packageEntry, name);
        if (containsScriptToken(sources.configText, name)) continue;
        if (containsScriptToken(sources.otherCommands, name)) continue;

        context.report({
          file: manifestRelativePath(packageEntry),
          packageName: name,
          message: `Script "${name}" is not referenced by any other script, CI workflow or configuration file.`,
          details: `Command: ${command}`,
        });
      }
    }
  },
};
