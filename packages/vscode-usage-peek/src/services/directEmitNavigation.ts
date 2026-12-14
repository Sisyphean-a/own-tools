import { findVueEmitEventLocations } from '../analyzers/vueSfcAnalyzer';
import type { EmitEventLocations, TextRange } from '../types';

export function selectChildEmitTargetRanges(locations: EmitEventLocations): TextRange[] {
  return locations.declarations.length > 0 ? locations.declarations : locations.calls;
}

export function findChildEmitTargetRanges(source: string, eventName: string): TextRange[] {
  return selectChildEmitTargetRanges(findVueEmitEventLocations(source, eventName));
}
