const DOCS_BASE = 'https://github.com/guijheel/devguard-cli/blob/main/docs/RULES.md';

/** Stable documentation anchor for a rule. Anchors match the section headings in docs/RULES.md. */
export function ruleDocsUrl(id: string): string {
  return `${DOCS_BASE}#${id}`;
}
