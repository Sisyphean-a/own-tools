import * as path from 'node:path';
import { matchingPathMappings, type PathMapping } from './tsconfig';

export function moduleSourcePath(source: string): string {
  const delimiters = [source.indexOf('?'), source.indexOf('#')].filter((index) => index > 0);
  const end = delimiters.length > 0 ? Math.min(...delimiters) : source.length;
  return source.slice(0, end);
}

export function importSourceBases(
  importerFileName: string,
  workspacePath: string | undefined,
  source: string,
  mappings: PathMapping[],
): string[] {
  const moduleSource = moduleSourcePath(source);
  if (moduleSource.startsWith('.')) {
    return [path.resolve(path.dirname(importerFileName), moduleSource)];
  }

  if (!workspacePath) {
    return [];
  }

  const mapped = matchingPathMappings(moduleSource, mappings);
  if (moduleSource.startsWith('@/')) {
    return [path.resolve(workspacePath, 'src', moduleSource.slice(2)), ...mapped];
  }

  return mapped;
}

export function moduleFileCandidates(basePath: string, extensions: readonly string[]): string[] {
  if (path.extname(basePath)) {
    return [basePath];
  }

  return extensions.flatMap((extension) => [
    `${basePath}${extension}`,
    path.join(basePath, `index${extension}`),
  ]);
}
