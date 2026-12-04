import { statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import type { AnalyzedImport } from '../../core/types';
import type { TsconfigResolverConfig } from '../typescript/tsconfig';
import type { ParsedImportRecord } from './parse-imports';

const BUILTINS: ReadonlySet<string> = new Set(builtinModules);

const VIRTUAL_PREFIXES = [
  'virtual:',
  'data:',
  'http:',
  'https:',
  'file:',
  'bun:',
  'deno:',
  'npm:',
  'jsr:',
  'astro:',
  '\0',
];

/**
 * Extensions probed for relative and aliased specifiers, in resolution order. Assets are included
 * because bundlers resolve `./styles.css` and `./icon.svg` imports successfully.
 */
const PROBE_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.d.ts',
  '.json',
  '.css',
  '.scss',
  '.sass',
  '.less',
  '.styl',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.vue',
  '.svelte',
  '.astro',
  '.mdx',
  '.wasm',
  '.graphql',
  '.gql',
  '.yml',
  '.yaml',
  '.html',
  '.txt',
  '.md',
];

const DEFAULT_COMPILER_OPTIONS: ts.CompilerOptions = {
  allowJs: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  resolveJsonModule: true,
};

export interface ResolverContext {
  root: string;
  workspacePackageNames: ReadonlySet<string>;
  /** Resolver configuration for the owning package, falling back to the root tsconfig. */
  resolverConfigFor(packageDirectory: string): TsconfigResolverConfig | null;
}

export function isBuiltinSpecifier(specifier: string): boolean {
  if (specifier.startsWith('node:')) return true;
  const base = specifier.split('/')[0] ?? specifier;
  return BUILTINS.has(specifier) || BUILTINS.has(base);
}

export function packageNameFromSpecifier(specifier: string): string {
  const parts = specifier.split('/');
  if (specifier.startsWith('@')) {
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return parts[0] ?? specifier;
}

export function matchPathPattern(pattern: string, specifier: string): string | null {
  if (!pattern.includes('*')) {
    return pattern === specifier ? '' : null;
  }

  const starIndex = pattern.indexOf('*');
  const prefix = pattern.slice(0, starIndex);
  const suffix = pattern.slice(starIndex + 1);

  if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) return null;
  if (specifier.length < prefix.length + suffix.length) return null;

  return specifier.slice(prefix.length, specifier.length - suffix.length);
}

function mapJsExtension(candidate: string): string {
  if (candidate.endsWith('.js')) return `${candidate.slice(0, -3)}.ts`;
  if (candidate.endsWith('.jsx')) return `${candidate.slice(0, -4)}.tsx`;
  if (candidate.endsWith('.mjs')) return `${candidate.slice(0, -4)}.mts`;
  if (candidate.endsWith('.cjs')) return `${candidate.slice(0, -4)}.cts`;
  return candidate;
}

/**
 * Classifies a specifier and resolves it when it points at project files.
 *
 * Bare specifiers are never resolved against `node_modules`: the point of `unresolved-import` is
 * project-internal mistakes, and an installation problem belongs to the package manager.
 */
export class ImportResolver {
  private readonly context: ResolverContext;
  private readonly fileCache = new Map<string, boolean>();
  private readonly resolutionCache = new Map<string, string | null>();

  constructor(context: ResolverContext) {
    this.context = context;
  }

  classify(
    record: ParsedImportRecord,
    containingFile: string,
    packageDirectory: string,
  ): AnalyzedImport {
    const base = {
      specifier: record.specifier,
      kind: record.kind,
      typeOnly: record.typeOnly,
      literal: record.literal,
      line: record.line,
      column: record.column,
    };

    if (!record.literal || record.specifier === null || record.specifier === '') {
      return { ...base, target: 'virtual', resolved: true };
    }

    const specifier = record.specifier;

    if (isBuiltinSpecifier(specifier)) {
      return { ...base, target: 'builtin', resolved: true };
    }

    if (VIRTUAL_PREFIXES.some((prefix) => specifier.startsWith(prefix))) {
      return { ...base, target: 'virtual', resolved: true };
    }

    // Package `imports` field (`#internal/...`): resolved by Node at runtime from package.json.
    if (specifier.startsWith('#')) {
      return { ...base, target: 'subpath-import', resolved: true };
    }

    if (
      specifier === '.' ||
      specifier === '..' ||
      specifier.startsWith('./') ||
      specifier.startsWith('../')
    ) {
      const resolvedPath = this.resolveRelative(specifier, containingFile, packageDirectory);
      return {
        ...base,
        target: 'relative',
        resolved: resolvedPath !== null,
        resolvedPath,
      };
    }

    if (path.isAbsolute(specifier)) {
      const resolvedPath = this.probe(path.join(this.context.root, specifier.replace(/^\/+/, '')));
      return {
        ...base,
        target: 'absolute',
        resolved: resolvedPath !== null,
        resolvedPath,
      };
    }

    if (this.matchesAlias(specifier, packageDirectory)) {
      const resolvedPath = this.resolveAlias(specifier, containingFile, packageDirectory);
      return {
        ...base,
        target: 'alias',
        resolved: resolvedPath !== null,
        resolvedPath,
      };
    }

    const packageName = packageNameFromSpecifier(specifier);
    if (this.context.workspacePackageNames.has(packageName)) {
      return { ...base, target: 'workspace', packageName, resolved: true };
    }

    return { ...base, target: 'bare', packageName, resolved: true };
  }

  private matchesAlias(specifier: string, packageDirectory: string): boolean {
    const config = this.context.resolverConfigFor(packageDirectory);
    if (!config) return false;

    if (config.paths) {
      for (const pattern of Object.keys(config.paths)) {
        if (matchPathPattern(pattern, specifier) !== null) return true;
      }
    }

    const baseUrl = config.compilerOptions.baseUrl;
    if (typeof baseUrl === 'string') {
      const candidate = path.resolve(baseUrl, specifier);
      if (this.probe(candidate)) return true;
    }

    return false;
  }

  private resolveRelative(
    specifier: string,
    containingFile: string,
    packageDirectory: string,
  ): string | null {
    const cacheKey = `relative\u0000${packageDirectory}\u0000${path.dirname(containingFile)}\u0000${specifier}`;
    const cached = this.resolutionCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const direct = path.resolve(path.dirname(containingFile), specifier);
    let resolved = this.probe(direct);

    if (!resolved) {
      const options =
        this.context.resolverConfigFor(packageDirectory)?.compilerOptions ??
        DEFAULT_COMPILER_OPTIONS;
      resolved =
        ts.resolveModuleName(specifier, containingFile, options, ts.sys).resolvedModule
          ?.resolvedFileName ?? null;
    }

    this.resolutionCache.set(cacheKey, resolved);
    return resolved;
  }

  private resolveAlias(
    specifier: string,
    containingFile: string,
    packageDirectory: string,
  ): string | null {
    const cacheKey = `alias\u0000${packageDirectory}\u0000${path.dirname(containingFile)}\u0000${specifier}`;
    const cached = this.resolutionCache.get(cacheKey);
    if (cached !== undefined) return cached;

    const config = this.context.resolverConfigFor(packageDirectory);

    if (config?.paths) {
      for (const [pattern, targets] of Object.entries(config.paths)) {
        const wildcard = matchPathPattern(pattern, specifier);
        if (wildcard === null) continue;

        for (const target of targets) {
          const substituted = target.includes('*') ? target.replace('*', wildcard) : target;
          const probed = this.probe(path.resolve(config.baseDirectory, substituted));
          if (probed) {
            this.resolutionCache.set(cacheKey, probed);
            return probed;
          }
        }
      }
    }

    const options = config?.compilerOptions ?? DEFAULT_COMPILER_OPTIONS;
    const tsResolved =
      ts.resolveModuleName(specifier, containingFile, options, ts.sys).resolvedModule
        ?.resolvedFileName ?? null;

    this.resolutionCache.set(cacheKey, tsResolved);
    return tsResolved;
  }

  private probe(candidate: string): string | null {
    const withSuffix = this.probeWithSuffixes(candidate);
    if (withSuffix) return withSuffix;

    const mapped = mapJsExtension(candidate);
    if (mapped !== candidate) {
      const mappedHit = this.probeWithSuffixes(mapped);
      if (mappedHit) return mappedHit;
    }

    for (const suffix of PROBE_SUFFIXES.slice(1)) {
      const indexFile = path.join(candidate, `index${suffix}`);
      if (this.isFile(indexFile)) return indexFile;
    }

    return null;
  }

  private probeWithSuffixes(candidate: string): string | null {
    for (const suffix of PROBE_SUFFIXES) {
      const value = suffix === '' ? candidate : `${candidate}${suffix}`;
      if (this.isFile(value)) return value;
    }
    return null;
  }

  private isFile(candidate: string): boolean {
    const cached = this.fileCache.get(candidate);
    if (cached !== undefined) return cached;

    let exists = false;
    try {
      exists = statSync(candidate).isFile();
    } catch {
      exists = false;
    }

    this.fileCache.set(candidate, exists);
    return exists;
  }
}
