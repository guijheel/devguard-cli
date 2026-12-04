import path from 'node:path';
import ts from 'typescript';
import type { ImportKind } from '../../core/types';
import { lineAndColumnAt, runPatternsInText } from '../../utils/text';

export interface ParsedImportRecord {
  specifier: string | null;
  kind: ImportKind;
  typeOnly: boolean;
  literal: boolean;
  /** 1-based. */
  line: number;
  /** 1-based. */
  column: number;
}

export interface ParsedFileImports {
  imports: ParsedImportRecord[];
  referenceTypes: string[];
  /** False when the regex fallback was used instead of the TypeScript parser. */
  parsed: boolean;
}

const PARSABLE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
]);

const IMPORT_LIKE = /\b(?:import|export|require)\b/;

const REFERENCE_TYPES = /^\s*\/\/\/\s*<reference\s+types\s*=\s*(?:"([^"]+)"|'([^']+)')/gm;

export function scriptKindFor(filePath: string): ts.ScriptKind {
  switch (path.extname(filePath).toLowerCase()) {
    case '.tsx':
      return ts.ScriptKind.TSX;
    case '.jsx':
      return ts.ScriptKind.JSX;
    case '.js':
    case '.mjs':
    case '.cjs':
      return ts.ScriptKind.JS;
    default:
      return ts.ScriptKind.TS;
  }
}

/**
 * Extracts every module reference from a file: static imports, re-exports, `import = require`,
 * `require()` calls, dynamic `import()` calls and `import('…')` types.
 *
 * A cheap pre-check skips files without any import-like token, which keeps large repositories fast
 * without losing accuracy: parsing only happens where a declaration can exist.
 */
export function parseFileImports(filePath: string, text: string): ParsedFileImports {
  const referenceTypes = parseReferenceTypes(text);

  if (!IMPORT_LIKE.test(text)) {
    return { imports: [], referenceTypes, parsed: true };
  }

  const extension = path.extname(filePath).toLowerCase();
  if (!PARSABLE_EXTENSIONS.has(extension)) {
    return { imports: parseWithRegex(text), referenceTypes, parsed: false };
  }

  try {
    const sourceFile = ts.createSourceFile(
      filePath,
      text,
      ts.ScriptTarget.Latest,
      false,
      scriptKindFor(filePath),
    );
    const imports: ParsedImportRecord[] = [];

    const push = (
      specifier: string | null,
      kind: ImportKind,
      typeOnly: boolean,
      literal: boolean,
      node: ts.Node,
    ): void => {
      const start = node.getStart(sourceFile);
      const position = sourceFile.getLineAndCharacterOfPosition(start);
      imports.push({
        specifier,
        kind,
        typeOnly,
        literal,
        line: position.line + 1,
        column: position.character + 1,
      });
    };

    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node)) {
        const moduleSpecifier = node.moduleSpecifier;
        if (ts.isStringLiteral(moduleSpecifier)) {
          push(moduleSpecifier.text, 'import', node.importClause?.isTypeOnly ?? false, true, node);
        }
      } else if (ts.isExportDeclaration(node)) {
        const moduleSpecifier = node.moduleSpecifier;
        if (moduleSpecifier && ts.isStringLiteral(moduleSpecifier)) {
          push(moduleSpecifier.text, 'export', node.isTypeOnly, true, node);
        }
      } else if (ts.isImportEqualsDeclaration(node)) {
        const reference = node.moduleReference;
        if (
          ts.isExternalModuleReference(reference) &&
          reference.expression &&
          ts.isStringLiteral(reference.expression)
        ) {
          push(reference.expression.text, 'require', node.isTypeOnly, true, node);
        }
      } else if (ts.isImportTypeNode(node)) {
        const argument = node.argument;
        if (ts.isLiteralTypeNode(argument) && ts.isStringLiteral(argument.literal)) {
          push(argument.literal.text, 'import', true, true, node);
        }
      } else if (ts.isCallExpression(node)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          const argument = node.arguments[0];
          if (
            argument &&
            (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))
          ) {
            push(argument.text, 'dynamic-import', false, true, node);
          } else {
            // Computed dynamic import: no static specifier exists, so nothing can be resolved.
            push(null, 'dynamic-import', false, false, node);
          }
        } else if (ts.isIdentifier(node.expression) && node.expression.text === 'require') {
          const argument = node.arguments[0];
          if (argument && ts.isStringLiteral(argument)) {
            push(argument.text, 'require', false, true, node);
          }
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
    imports.sort((left, right) => left.line - right.line || left.column - right.column);

    return { imports, referenceTypes, parsed: true };
  } catch {
    return { imports: parseWithRegex(text), referenceTypes, parsed: false };
  }
}

export function parseReferenceTypes(text: string): string[] {
  const referenceTypes: string[] = [];
  const pattern = new RegExp(REFERENCE_TYPES.source, REFERENCE_TYPES.flags);
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const value = match[1] ?? match[2];
    if (value) referenceTypes.push(value);
  }

  return [...new Set(referenceTypes)];
}

const FALLBACK_STATIC_PATTERN =
  /(?:^|[^\w$])(?:import|export)\s+(?:type\s+)?(?:[^'"\n]*?\sfrom\s*)?['"]([^'"\r\n]+)['"]/gm;
const FALLBACK_MULTILINE_PATTERN =
  /(?:^|[^\w$])(?:import|export)\s+(?:type\s+)?\{[^}]*\}\s*from\s*['"]([^'"\r\n]+)['"]/gm;
const FALLBACK_REQUIRE_PATTERN = /\brequire\s*\(\s*['"]([^'"\r\n]+)['"]\s*\)/gm;
const FALLBACK_DYNAMIC_PATTERN = /\bimport\s*\(\s*['"]([^'"\r\n]+)['"]\s*\)/gm;

/**
 * Regex extractor used for templates (`.vue`, `.svelte`, `.astro`, `.mdx`) and files above the size
 * limit. It only counts usage: findings that require certainty are never produced from this path.
 */
export function parseWithRegex(text: string): ParsedImportRecord[] {
  const matches = [
    ...runPatternsInText(text, [{ pattern: FALLBACK_STATIC_PATTERN, group: 1 }]),
    ...runPatternsInText(text, [{ pattern: FALLBACK_MULTILINE_PATTERN, group: 1 }]),
    ...runPatternsInText(text, [{ pattern: FALLBACK_REQUIRE_PATTERN, group: 1 }]),
    ...runPatternsInText(text, [{ pattern: FALLBACK_DYNAMIC_PATTERN, group: 1 }]),
  ];

  const seen = new Set<string>();
  const records: ParsedImportRecord[] = [];

  for (const match of matches) {
    const position = lineAndColumnAt(text, match.index);
    const key = `${position.line}:${position.column}:${match.value}`;
    if (seen.has(key)) continue;
    seen.add(key);

    records.push({
      specifier: match.value,
      kind: 'import',
      typeOnly: false,
      literal: true,
      line: position.line,
      column: position.column,
    });
  }

  records.sort((left, right) => left.line - right.line || left.column - right.column);
  return records;
}
