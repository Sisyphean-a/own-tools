const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const { createReportExporter } = require('./reportExporter');
const { createExportReportRunner } = require('./exportRunner');
const { createReportPanelController } = require('../ui/reportPanelController');
const { resolveReportRepoPaths } = require('./reportScope');
const { renderDailyReportHtml } = require('../ui/dailyReportView');
const { reportRuntimeError } = require('./runtimeErrors');

const REPORT_VIEW_TYPE = 'minimalTracker.dailyReport';
const REFRESH_INTERVAL_MS = 30_000;

function createFolderSelector(windowApi) {
  return async function selectFolder() {
    const defaultDownloadsDir = path.join(os.homedir(), 'Downloads');
    const uris = await windowApi.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      openLabel: '选择导出目录',
      defaultUri: vscode.Uri.file(defaultDownloadsDir)
    });
    return uris?.[0]?.fsPath ?? null;
  };
}

function createReportController(
  context,
  config,
  tracker,
  storage,
  gitDiffProvider,
  getCurrentPathRegistry
) {
  const reportExporter = createReportExporter();
  const selectFolder = createFolderSelector(vscode.window);
  const exportReport = createExportReportRunner({
    now: () => Date.now(),
    selectFolder,
    storage,
    reportExporter,
    showInfoMessage: (message) => vscode.window.showInformationMessage(message),
    showWarningMessage: (message) => vscode.window.showWarningMessage(message)
  });

  return createReportPanelController({
    vscode,
    context,
    reportViewType: REPORT_VIEW_TYPE,
    tracker,
    storage,
    exportReport,
    getCurrentBranchName: async (repoPath) => {
      try {
        return await gitDiffProvider.getCurrentBranch(repoPath);
      } catch (error) {
        reportRuntimeError('getCurrentBranch', error);
        return null;
      }
    },
    shouldFlushBeforeReport: config.shouldFlushBeforeReport,
    getReportRepoPaths: () => resolveReportRepoPaths(
      vscode.workspace.workspaceFolders,
      getCurrentPathRegistry()
    ),
    getExportDefaultsData: ({ periodType }) => storage.readReportData({ periodType }),
    renderDailyReportHtml,
    refreshIntervalMs: REFRESH_INTERVAL_MS,
    logError: reportRuntimeError
  });
}

module.exports = {
  createReportController,
  REPORT_VIEW_TYPE
};
