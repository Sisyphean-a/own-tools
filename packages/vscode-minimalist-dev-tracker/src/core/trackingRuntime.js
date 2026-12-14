const vscode = require('vscode');
const { createPathRegistry } = require('./pathRegistry');
const { createTimeTracker } = require('./timeTracker');
const { createWorktreeDiscovery } = require('./worktreeDiscovery');
const { createCommitWatcher } = require('./commitWatcher');
const { createRuntimeTracker } = require('./runtimeTracker');
const { createFileActivityWatcher } = require('./fileActivityWatcher');
const { createTrackedRuntimeReloader } = require('./extensionRuntime');
const { listWorkspaceFolderPaths, resolveWorkspaceAllowedPaths } = require('./workspaceTracking');
const { reportRuntimeError } = require('./runtimeErrors');

const EXCLUDE_GLOBS_KEY = 'minimalTracker.fileWatch.excludeGlobs';

function createTracker(storage, gitDiffProvider) {
  return createTimeTracker({
    now: () => Date.now(),
    getDiff: (repoPath, input) => gitDiffProvider.getDiff(repoPath, input),
    getCommitDiff: (repoPath, commitHash, input) => gitDiffProvider.getCommitDiff(repoPath, commitHash, input),
    getBranch: (repoPath) => gitDiffProvider.getCurrentBranch(repoPath),
    isUntrackedFile: (repoPath, fsPath) => gitDiffProvider.isUntrackedFile(repoPath, fsPath),
    onSessionFinalized: async (session) => {
      try {
        await storage.appendSession(session);
      } catch (error) {
        console.error('[minimal-tracker] failed to persist session', error);
      }
    }
  });
}

function registerEditorListeners(context, runtimeTracker) {
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => runtimeTracker.recordEditorActivity(event.document)),
    vscode.window.onDidChangeActiveTextEditor((editor) => editor && runtimeTracker.recordEditorActivity(editor.document)),
    vscode.window.onDidChangeTextEditorSelection((event) => runtimeTracker.recordEditorActivity(event.textEditor.document))
  );
}

async function wireGitIntegration(context, runtimeTracker) {
  const gitExtension = vscode.extensions.getExtension('vscode.git');
  if (!gitExtension) {
    return;
  }

  const git = gitExtension.isActive
    ? gitExtension.exports.getAPI(1)
    : (await gitExtension.activate()).getAPI(1);

  const registerRepository = (repo) => runtimeTracker.registerRepository({
    repo,
    subscriptions: context.subscriptions
  });

  git.repositories.forEach(registerRepository);
  context.subscriptions.push(git.onDidOpenRepository(registerRepository));
}

async function buildPathRegistry(trackedPaths, input) {
  const discovery = createWorktreeDiscovery({
    execGit: (args) => input.gitClient.run(args),
    normalizer: input.normalizer
  });
  const result = await resolveWorkspaceAllowedPaths(trackedPaths, discovery);
  result.errors.forEach((error) => {
    console.error('[minimal-tracker] tracked path resolve error', error);
  });
  return createPathRegistry(result.allowedPaths, {
    normalizer: input.normalizer
  });
}

function registerConfigurationReload(context, input) {
  const reloadTrackedRuntime = createTrackedRuntimeReloader({
    loadTrackingRoots: () => listWorkspaceFolderPaths(vscode.workspace.workspaceFolders),
    loadExcludeGlobs: input.getExcludeGlobs,
    buildPathRegistry: (trackingRoots) => buildPathRegistry(trackingRoots, input.pathRegistryDeps),
    onPathRegistryUpdated: input.onPathRegistryUpdated,
    runtimeTracker: input.runtimeTracker,
    fileActivityWatcher: input.fileActivityWatcher
  });

  const reload = () => {
    Promise.resolve()
      .then(() => reloadTrackedRuntime())
      .catch((error) => reportRuntimeError('reloadTrackedRuntime', error));
  };

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(EXCLUDE_GLOBS_KEY)) {
        reload();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(reload)
  );
}

function createRuntimeTracking(config, tracker, gitDiffProvider, pathRegistry, normalizer) {
  let runtimeTrackerRef = null;
  const commitWatcher = createCommitWatcher({
    normalizer,
    onCommit: (repoPath, commitHash) => {
      if (!runtimeTrackerRef) {
        throw new Error('runtime tracker not initialized before commit callback');
      }
      runtimeTrackerRef.handleCommit(repoPath, commitHash);
    }
  });
  runtimeTrackerRef = createRuntimeTracker({
    pathRegistry,
    activityTracker: tracker,
    gitDiffProvider,
    commitWatcher,
    logError: reportRuntimeError
  });
  return {
    fileActivityWatcher: createFileActivityWatcher({
      vscode,
      roots: pathRegistry.getAllowedRoots(),
      excludeGlobs: config.getExcludeGlobs(),
      onFileActivity: (fsPath) => runtimeTrackerRef.recordPathActivity(fsPath),
      logError: reportRuntimeError
    }),
    runtimeTracker: runtimeTrackerRef
  };
}

module.exports = {
  buildPathRegistry,
  createRuntimeTracking,
  createTracker,
  registerConfigurationReload,
  registerEditorListeners,
  wireGitIntegration
};
