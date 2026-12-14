import { isComponentTagForImport } from '../analyzers/vueSfcAnalyzer';
import type { ComponentImport, ComponentTagUsage, EmitListener } from '../types';

export function matchingComponentTags(tags: ComponentTagUsage[], imported: ComponentImport): ComponentTagUsage[] {
  return tags.filter((tag) => isComponentTagForImport(tag.name, imported.localName));
}

export function matchingEmitListeners(
  listeners: EmitListener[],
  eventName: string,
  elementRange: { start: number; end: number },
): EmitListener[] {
  return listeners.filter((listener) => listener.eventName === eventName
    && listener.elementRange.start === elementRange.start
    && listener.elementRange.end === elementRange.end);
}
