export interface TextRange {
  start: number;
  end: number;
}

export interface ComponentImport {
  localName: string;
  source: string;
  range: TextRange;
}

export interface ComponentTagUsage {
  name: string;
  range: TextRange;
  elementRange: TextRange;
}

export interface EmitListener {
  eventName: string;
  range: TextRange;
  elementRange: TextRange;
}

export interface VueFileIndex {
  lineStarts: Uint32Array;
  imports: ComponentImport[];
  componentTags: ComponentTagUsage[];
  emitListeners: EmitListener[];
}

export interface FunctionDeclarationTarget {
  name: string;
  range: TextRange;
}

export interface EmitEventTarget {
  eventName: string;
  range: TextRange;
}

export interface EmitEventLocations {
  declarations: TextRange[];
  calls: TextRange[];
}

export interface ParentEmitListenerTarget {
  eventName: string;
  componentImport: ComponentImport;
}
