import * as vscode from "vscode";
import { ResourceCommands } from "./commands";
import { Logger } from "../../logger";
import type { FeatureActivationResult, FeatureModule } from "../../types/feature";
import { isFeatureEnabled } from "../../utils/config";

export const resourceManagerModule: FeatureModule = {
  name: "resourceManager",
  activationStrategy: "command",
  commandTriggers: [
    "fusi-tools.copyName",
    "fusi-tools.copyRelativeName",
    "fusi-tools.copyCodeReference",
    "fusi-tools.generateTree",
    "fusi-tools.copyFile",
    "fusi-tools.customCopy",
  ],
  activate,
};

function activate(context: vscode.ExtensionContext): FeatureActivationResult {
  if (!isFeatureEnabled("resourceManager")) {
    return { success: true, disabled: true };
  }

  Logger.info("Activating Resource Manager...");

  context.subscriptions.push(
    vscode.commands.registerCommand(
      "fusi-tools.copyName",
      (uri: vscode.Uri) => {
        ResourceCommands.copyName(uri);
      },
    ),
    vscode.commands.registerCommand(
      "fusi-tools.copyRelativeName",
      (uri: vscode.Uri) => {
        ResourceCommands.copyRelativeName(uri);
      },
    ),
    vscode.commands.registerCommand(
      "fusi-tools.copyCodeReference",
      () => {
        ResourceCommands.copyCodeReference();
      },
    ),
    vscode.commands.registerCommand(
      "fusi-tools.generateTree",
      (uri: vscode.Uri) => {
        ResourceCommands.generateTree(uri);
      },
    ),
    vscode.commands.registerCommand(
      "fusi-tools.copyFile",
      (uri: vscode.Uri) => {
        ResourceCommands.copyFile(uri);
      },
    ),
    vscode.commands.registerCommand(
      "fusi-tools.customCopy",
      (uri: vscode.Uri) => {
        ResourceCommands.customCopy(uri);
      },
    ),
  );

  Logger.info("Resource Manager activated.");
  return { success: true, disabled: false };
}
