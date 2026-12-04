import { describe, expect, it } from 'vitest';
import { parseFileImports } from '../../src/analyzers/imports/parse-imports';

describe('parseFileImports', () => {
  it('extracts static, type-only, require, dynamic and re-export specifiers', () => {
    const source = [
      "import { a } from 'alpha';",
      "import type { B } from 'beta';",
      "export { c } from 'gamma';",
      "const d = require('delta');",
      "const e = import('epsilon');",
      "type F = import('zeta').Z;",
    ].join('\n');

    const result = parseFileImports('/project/src/file.ts', source);

    expect(result.parsed).toBe(true);
    expect(result.imports.map((record) => record.specifier)).toEqual([
      'alpha',
      'beta',
      'gamma',
      'delta',
      'epsilon',
      'zeta',
    ]);
    expect(result.imports.map((record) => record.line)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.imports[1]?.typeOnly).toBe(true);
    expect(result.imports[4]?.kind).toBe('dynamic-import');
  });

  it('records computed dynamic imports without a specifier', () => {
    const result = parseFileImports(
      '/project/src/loader.ts',
      'export function load(name: string): unknown {\n  return import(name);\n}\n',
    );

    const dynamic = result.imports.filter((record) => record.kind === 'dynamic-import');
    expect(dynamic).toHaveLength(1);
    expect(dynamic[0]?.specifier).toBeNull();
    expect(dynamic[0]?.literal).toBe(false);
  });

  it('ignores import-like text inside comments and strings', () => {
    const source = [
      "// import fake from 'nope';",
      'const text = "import other from \'nope2\'";',
      'export const value = 1;',
    ].join('\n');

    const result = parseFileImports('/project/src/file.ts', source);
    expect(result.imports).toHaveLength(0);
  });

  it('collects triple-slash type references', () => {
    const result = parseFileImports(
      '/project/src/file.ts',
      '/// <reference types="node" />\nexport const x = 1;\n',
    );
    expect(result.referenceTypes).toEqual(['node']);
  });

  it('falls back to regex parsing for template files', () => {
    const result = parseFileImports(
      '/project/src/Widget.vue',
      "<script setup>\nimport { ref } from 'vue';\n</script>\n",
    );

    expect(result.parsed).toBe(false);
    expect(result.imports).toHaveLength(1);
    expect(result.imports[0]?.specifier).toBe('vue');
  });

  it('reports 1-based positions', () => {
    const result = parseFileImports('/project/src/file.ts', "\n\nimport 'side-effect';");
    expect(result.imports[0]).toMatchObject({ line: 3, column: 1 });
  });

  it('returns no imports for files without import-like tokens', () => {
    const result = parseFileImports('/project/src/file.ts', 'export const answer = 42;\n');
    expect(result.imports).toEqual([]);
    expect(result.parsed).toBe(true);
  });
});
