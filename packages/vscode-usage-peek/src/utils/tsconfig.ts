import * as path from 'node:path';
import * as ts from 'typescript';

export interface PathMapping {
  pattern: string;
  targets: string[];
  baseUrl: string;
}

export function readPathMappings(configFile: string): PathMapping[] {
  const host: ts.ParseConfigFileHost = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: () => undefined,
  };
  const parsed = ts.getParsedCommandLineOfConfigFile(configFile, {}, host);
  if (!parsed?.options.paths) {
    return [];
  }

  const baseUrl = parsed.options.baseUrl ?? path.dirname(configFile);
  return Object.entries(parsed.options.paths)
    .filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every((value) => typeof value === 'string'))
    .map(([pattern, targets]) => ({ pattern, targets, baseUrl }));
}

export function matchingPathMappings(importSource: string, mappings: PathMapping[]): string[] {
  const candidates: string[] = [];

  for (const mapping of mappings) {
    const wildcardIndex = mapping.pattern.indexOf('*');
    if (wildcardIndex < 0) {
      if (importSource === mapping.pattern) {
        candidates.push(...mapping.targets.map((target) => path.resolve(mapping.baseUrl, target)));
      }
      continue;
    }

    const prefix = mapping.pattern.slice(0, wildcardIndex);
    const suffix = mapping.pattern.slice(wildcardIndex + 1);
    if (!importSource.startsWith(prefix) || !importSource.endsWith(suffix)) {
      continue;
    }

    const value = importSource.slice(prefix.length, importSource.length - suffix.length);
    candidates.push(...mapping.targets.map((target) => path.resolve(mapping.baseUrl, target.replace('*', value))));
  }

  return candidates;
}
