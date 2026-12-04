import type {
  ProjectInfo,
  ResolvedScanOptions,
  RuleContext,
  RuleDefinition,
  RuleIssue,
  RuleIssueInput,
} from '../types';
import type { RuleSettings } from '../config/types';
import { rules } from '../../rules';

/**
 * Runs every enabled rule sequentially against the same snapshot and collects their findings.
 *
 * Settings come from the configuration layer: a disabled rule is never executed, and a configured
 * severity replaces the severity of every finding the rule would have produced.
 */
export async function runRules(
  project: ProjectInfo,
  options: ResolvedScanOptions,
  definitions: readonly RuleDefinition[] = rules,
  settings?: ReadonlyMap<string, RuleSettings>,
): Promise<RuleIssue[]> {
  const issues: RuleIssue[] = [];

  for (const rule of definitions) {
    const setting = settings?.get(rule.id);
    if (setting && !setting.enabled) continue;

    const context: RuleContext = {
      project,
      options,
      ruleOptions: setting?.options ?? {},
      report: (input: RuleIssueInput) => {
        issues.push(toIssue(rule, input, setting));
      },
    };

    await rule.run(context);
  }

  return issues;
}

function toIssue(
  rule: RuleDefinition,
  input: RuleIssueInput,
  setting: RuleSettings | undefined,
): RuleIssue {
  return {
    ruleId: rule.id,
    severity: setting?.severity ?? input.severity ?? rule.severity,
    title: rule.title,
    category: rule.category,
    message: input.message,
    recommendation: input.recommendation ?? rule.recommendation,
    docs: rule.docs,
    file: input.file,
    line: input.line,
    column: input.column,
    details: input.details,
    packageName: input.packageName,
  };
}
