import * as vscode from 'vscode';
import type { TextRange } from '../types';
import { lineAndCharacterAtLineStarts } from './text';

export function locationFromLineStarts(uri: vscode.Uri, lineStarts: Uint32Array, range: TextRange): vscode.Location {
  const start = lineAndCharacterAtLineStarts(lineStarts, range.start);
  const end = lineAndCharacterAtLineStarts(lineStarts, range.end);
  return new vscode.Location(
    uri,
    new vscode.Range(
      new vscode.Position(start.line, start.character),
      new vscode.Position(end.line, end.character),
    ),
  );
}

export function locationKey(location: vscode.Location): string {
  const { start, end } = location.range;
  return `${location.uri.toString()}:${start.line}:${start.character}:${end.line}:${end.character}`;
}
