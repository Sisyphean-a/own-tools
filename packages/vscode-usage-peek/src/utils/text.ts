import type { TextRange } from '../types';

export function containsOffset(range: TextRange, offset: number): boolean {
  return offset >= range.start && offset < range.end;
}

export function lineStartOffsets(source: string): Uint32Array {
  const starts = [0];

  for (let index = 0; index < source.length; index += 1) {
    if (source.charCodeAt(index) === 10) {
      starts.push(index + 1);
    }
  }

  return Uint32Array.from(starts);
}

export function offsetAtLineAndCharacter(lineStarts: Uint32Array, line: number, character: number): number {
  const safeLine = Math.max(0, Math.min(line, lineStarts.length - 1));
  return lineStarts[safeLine] + Math.max(0, character);
}

export function lineAndCharacterAtLineStarts(lineStarts: Uint32Array, offset: number): { line: number; character: number } {
  const safeOffset = Math.max(0, offset);
  let low = 0;
  let high = lineStarts.length;

  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (lineStarts[middle] <= safeOffset) {
      low = middle;
    } else {
      high = middle;
    }
  }

  return { line: low, character: safeOffset - lineStarts[low] };
}

export function normalizeComponentName(name: string): string {
  return name.replace(/[-_]/g, '').toLowerCase();
}
