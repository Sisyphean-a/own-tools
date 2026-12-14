import * as vscode from 'vscode';
import { findFunctionDeclarationAt } from '../analyzers/typescriptAnalyzer';
import { findVueLookupTargetAt } from '../analyzers/vueSfcAnalyzer';
import { ComponentSearchService } from '../services/componentSearchService';
import { ReferenceService } from '../services/referenceService';
import { Logger } from '../utils/logger';
import { presentDefinitionLocations } from '../utils/referencePresentation';

export interface UsagePeekSettings {
  enabled: boolean;
  functionsEnabled: boolean;
  componentsEnabled: boolean;
  emitsEnabled: boolean;
  vueEnabled: boolean;
  excludeDeclaration: boolean;
  excludeImports: boolean;
  showStatusMessage: boolean;
  singleResultBehavior: 'goto' | 'peek';
}

export class ReverseDefinitionProvider implements vscode.DefinitionProvider {
  constructor(
    private readonly references: ReferenceService,
    private readonly components: ComponentSearchService,
    private readonly logger: Logger,
    private readonly settings: () => UsagePeekSettings,
  ) {}

  async provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ): Promise<vscode.Definition | undefined> {
    const settings = this.settings();
    if (!settings.enabled || token.isCancellationRequested) {
      return undefined;
    }

    try {
      const locations = await this.findUsages(document, position, settings, token);
      if (token.isCancellationRequested) {
        return undefined;
      }

      const definition = await presentDefinitionLocations(
        locations,
        settings.singleResultBehavior,
        (results) => vscode.commands.executeCommand(
          'editor.action.showReferences',
          document.uri,
          position,
          results,
        ),
      );
      if (definition) {
        return definition;
      }

      if (locations && settings.showStatusMessage) {
        void vscode.window.setStatusBarMessage('Usage Peek: 未找到使用位置', 3500);
      }

      return undefined;
    } catch (error) {
      this.logger.error(`Lookup failed at ${document.fileName}:${position.line + 1}:${position.character + 1}.`, error);
      return undefined;
    }
  }

  async findUsages(
    document: vscode.TextDocument,
    position: vscode.Position,
    settings = this.settings(),
    token?: vscode.CancellationToken,
  ): Promise<vscode.Location[] | undefined> {
    const source = document.getText();
    const offset = document.offsetAt(position);

    if ((document.languageId === 'typescript' || document.languageId === 'typescriptreact') && settings.functionsEnabled) {
      const target = findFunctionDeclarationAt(source, document.fileName, offset);
      if (target) {
        return this.references.findFunctionUsages(
          document,
          position,
          target,
          settings.excludeDeclaration,
          settings.excludeImports,
          token,
        );
      }
    }

    if (document.languageId !== 'vue' || !settings.vueEnabled) {
      return undefined;
    }

    const target = findVueLookupTargetAt(source, offset, {
      emitsEnabled: settings.emitsEnabled,
      functionsEnabled: settings.functionsEnabled,
      componentsEnabled: settings.componentsEnabled,
    });
    if (target.parentListener) {
      return this.components.findChildEmitTargets(
        document.uri,
        target.parentListener.componentImport,
        target.parentListener.eventName,
        token,
      );
    }

    if (target.emitEvent) {
      return this.components.findEmitListeners(document.uri, target.emitEvent.eventName, token);
    }

    if (target.function) {
      return this.references.findFunctionUsages(
        document,
        position,
        target.function,
        settings.excludeDeclaration,
        settings.excludeImports,
        token,
      );
    }

    if (target.componentEntry) {
      return this.components.findComponentUsages(document.uri, token);
    }

    return undefined;
  }
}
