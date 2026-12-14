const vscode = require('vscode');

const { createGitClient } = require('./core/gitClient');
const { createPathNormalizer } = require('./core/pathKey');
const { createGitDiffProvider } = require('./core/gitDiffProvider');
const { createTrackerConfigReader } = require('./core/trackerConfig');
const { createStorageRuntime } = require('./core/storageRuntime');
const { createTracker, createRuntimeTracking, registerEditorListeners, wireGitIntegration, buildPathRegistry, registerConfigurationReload } = require('./core/trackingRuntime');
const { createReportController, REPORT_VIEW_TYPE } = require('./core/reportRuntime');
const { registerExtensionCommands } = require('./core/extensionCommands');
const { listWorkspaceFolderPaths } = require('./core/workspaceTracking');

const REPORT_COMMAND_ID = 'minimalTracker.openDailyReport';
const MIGRATE_STORAGE_COMMAND_ID = 'minimalTracker.migrateLegacyStorageData';

let runtime = null;

async function activate(context) {
  const config = createTrackerConfigReader(vscode);
  const normalizer = createPathNormalizer();
  const gitClient = createGitClient();
  const pathRegistryDeps = { gitClient, normalizer };
  let currentPathRegistry = await buildPathRegistry(
    listWorkspaceFolderPaths(vscode.workspace.workspaceFolders),
    pathRegistryDeps
  );

  const storageRuntime = await createStorageRuntime(context, config);
  const gitDiffProvider = createGitDiffProvider(vscode, { gitClient, normalizer });
  const tracker = createTracker(storageRuntime.storage, gitDiffProvider);
  const reportPanelController = createReportController(
    context,
    config,
    tracker,
    storageRuntime.storage,
    gitDiffProvider,
    () => currentPathRegistry
  );
  const { runtimeTracker, fileActivityWatcher } = createRuntimeTracking(
    config,
    tracker,
    gitDiffProvider,
    currentPathRegistry,
    normalizer
  );

  registerExtensionCommands({
    vscode,
    context,
    reportCommandId: REPORT_COMMAND_ID,
    migrateCommandId: MIGRATE_STORAGE_COMMAND_ID,
    reportPanelController,
    migrateLegacyStorageData: storageRuntime.runLegacyMigration,
    storageRootPath: storageRuntime.storageRootPath,
    legacyStoragePath: storageRuntime.legacyStoragePath
  });
  await wireGitIntegration(context, runtimeTracker);
  registerEditorListeners(context, runtimeTracker);
  registerConfigurationReload(context, {
    getExcludeGlobs: config.getExcludeGlobs,
    runtimeTracker,
    fileActivityWatcher,
    pathRegistryDeps,
    onPathRegistryUpdated: (nextPathRegistry) => {
      currentPathRegistry = nextPathRegistry;
    }
  });
  context.subscriptions.push(fileActivityWatcher);
  runtime = Object.freeze({ tracker, reportPanelController });
}

async function deactivate() {
  if (!runtime) {
    return;
  }
  runtime.reportPanelController.dispose();
  await runtime.tracker.flushAll();
  runtime = null;
}

module.exports = {
  activate,
  deactivate
};
