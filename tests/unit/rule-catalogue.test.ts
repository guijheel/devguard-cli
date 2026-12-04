import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ruleIds, rules } from '../../src/rules';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOCS = readFileSync(path.join(PROJECT_ROOT, 'docs', 'RULES.md'), 'utf8');

describe('rule catalogue', () => {
  it('has unique ids', () => {
    expect(new Set(ruleIds).size).toBe(ruleIds.length);
  });

  it('documents every rule in docs/RULES.md', () => {
    for (const rule of rules) {
      expect(DOCS, `docs/RULES.md is missing a section for ${rule.id}`).toContain(
        `## \`${rule.id}\``,
      );
    }
  });

  it('links every rule to its documentation anchor', () => {
    for (const rule of rules) {
      expect(rule.docs).toContain(`#${rule.id}`);
      expect(rule.docs.startsWith('https://github.com/guijheel/devguard-cli/')).toBe(true);
    }
  });

  it('describes every rule', () => {
    for (const rule of rules) {
      expect(rule.title.length).toBeGreaterThan(0);
      expect(rule.description.length).toBeGreaterThan(40);
      expect(rule.recommendation.length).toBeGreaterThan(10);
    }
  });

  it('uses supported severities and categories', () => {
    const severities = new Set(['info', 'warning', 'error']);
    const categories = new Set(['dependencies', 'imports', 'scripts', 'typescript', 'metadata']);

    for (const rule of rules) {
      expect(severities.has(rule.severity)).toBe(true);
      expect(categories.has(rule.category)).toBe(true);
    }
  });

  it('covers every category with at least one rule', () => {
    const categories = new Set(rules.map((rule) => rule.category));
    expect([...categories].sort()).toEqual([
      'dependencies',
      'imports',
      'metadata',
      'scripts',
      'typescript',
    ]);
  });
});
