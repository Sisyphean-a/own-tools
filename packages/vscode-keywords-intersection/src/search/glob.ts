/**
 * 把 VS Code 风格的 glob 编译为整段匹配的正则。
 * 支持 `**`、`*`、`?`，并让 `**\/` 同时匹配根目录和任意子目录。
 */
export function compileGlob(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, '/');
  let source = '';

  for (let index = 0; index < normalized.length; index++) {
    const current = normalized[index];

    if (current === '*') {
      if (normalized[index + 1] === '*') {
        index++;
        if (normalized[index + 1] === '/') {
          index++;
          source += '(?:.*/)?';
        } else {
          source += '.*';
        }
      } else {
        source += '[^/]*';
      }
      continue;
    }

    if (current === '?') {
      source += '[^/]';
      continue;
    }

    source += /[\\^$.|+()[\]{}]/.test(current) ? `\\${current}` : current;
  }

  return new RegExp(`^${source}$`);
}

export function isIgnoredPath(relativePath: string, patterns: readonly string[]): boolean {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
  return patterns.some((pattern) => compileGlob(pattern).test(normalized));
}
