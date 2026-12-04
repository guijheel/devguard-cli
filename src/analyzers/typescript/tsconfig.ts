import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { TsconfigInfo, TsconfigPathMapping } from '../../core/types';
import { toRelative } from '../../utils/paths';

export interface TsconfigResolverConfig {
  compilerOptions: ts.CompilerOptions;
  /** Directory `paths` targets are resolved against: `baseUrl`, otherwise the tsconfig directory. */
  baseDirectory: string;
  configDirectory: string;
  paths: Record<string, string[]> | null;
}

export interface LoadedTsconfig {
  info: TsconfigInfo;
  resolver: TsconfigResolverConfig;
}

const TSCONFIG_FILENAMES = ['tsconfig.json', 'tsconfig.build.json', 'jsconfig.json'];

export function findTsconfigPath(directory: string): string | null {
  for (const filename of TSCONFIG_FILENAMES) {
    const absolutePath = path.join(directory, filename);
    if (existsSync(absolutePath)) return absolutePath;
  }
  return null;
}

/**
 * Loads a tsconfig, following `extends` chains and JSON comments through the TypeScript parser, so
 * that inherited `strict`, `module`, `moduleResolution` and `paths` settings are not missed.
 */
export function loadTsconfig(absolutePath: string, root: string): LoadedTsconfig | null {
  let read: ReturnType<typeof ts.readConfigFile>;
  try {
    read = ts.readConfigFile(absolutePath, (file) => ts.sys.readFile(file));
  } catch {
    return null;
  }
  if (read.error || read.config == null) return null;

  const configDirectory = path.dirname(absolutePath);
  let parsed: ts.ParsedCommandLine;
  try {
    parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, configDirectory);
  } catch {
    return null;
  }

  const options = parsed.options;
  const paths = normalizePaths(options.paths);
  const baseUrl = typeof options.baseUrl === 'string' ? options.baseUrl : null;
  const baseDirectory = baseUrl ?? configDirectory;

  const info: TsconfigInfo = {
    absolutePath,
    relativePath: toRelative(root, absolutePath),
    strict: options.strict === true,
    moduleName: enumName(ts.ModuleKind as unknown as Record<string, unknown>, options.module),
    moduleResolutionName:
      enumName(
        ts.ModuleResolutionKind as unknown as Record<string, unknown>,
        options.moduleResolution,
      )?.toLowerCase() ?? null,
    baseUrl,
    paths,
    types: Array.isArray(options.types)
      ? options.types.filter((entry): entry is string => typeof entry === 'string')
      : null,
    pathMappings: buildPathMappings(paths, baseDirectory),
  };

  return {
    info,
    resolver: { compilerOptions: options, baseDirectory, configDirectory, paths },
  };
}

function enumName(enumObject: Record<string, unknown>, value: number | undefined): string | null {
  if (value === undefined) return null;
  const name = enumObject[String(value)];
  return typeof name === 'string' ? name : null;
}

function normalizePaths(value: unknown): Record<string, string[]> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;

  const paths: Record<string, string[]> = {};
  for (const [alias, targets] of Object.entries(value)) {
    if (!Array.isArray(targets)) continue;
    const strings = targets.filter((target): target is string => typeof target === 'string');
    if (strings.length > 0) paths[alias] = strings;
  }
  return Object.keys(paths).length > 0 ? paths : null;
}

function buildPathMappings(
  paths: Record<string, string[]> | null,
  baseDirectory: string,
): TsconfigPathMapping[] {
  if (!paths) return [];

  return Object.entries(paths).map(([alias, targets]) => ({
    alias,
    targets,
    resolvedTargets: targets.map((target) => {
      const absolutePath = path.resolve(baseDirectory, target);
      return { target, absolutePath, exists: targetExists(absolutePath) };
    }),
  }));
}

function targetExists(absoluteWithWildcard: string): boolean {
  if (!absoluteWithWildcard.includes('*')) return pathExists(absoluteWithWildcard);

  const prefix = absoluteWithWildcard.slice(0, absoluteWithWildcard.indexOf('*'));
  const directory = prefix.endsWith(path.sep) ? prefix : path.dirname(prefix);
  return pathExists(directory);
}

function pathExists(candidate: string): boolean {
  try {
    statSync(candidate);
    return true;
  } catch {
    return false;
  }
}
