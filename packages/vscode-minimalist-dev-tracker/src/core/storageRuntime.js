const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('./sqliteDatabase');
const { createStorage } = require('./storage');
const { resolveStorageRootPath } = require('./storagePathResolver');
const { migrateLegacyStorageData } = require('./storageMigration');
const { createStorageBootstrapper } = require('./extensionRuntime');

const DEFAULT_SHARED_STORAGE_DIR_NAME = '.minimalist-dev-tracker';

function createLegacyMigrationRunner(storageRootPath, legacyStoragePath) {
  const sourceDirs = [...new Set([storageRootPath, legacyStoragePath].filter(Boolean))];
  return async function runLegacyMigration() {
    const summary = {
      importedSessions: 0,
      skippedSessions: 0,
      ignoredExistingSessions: 0
    };

    for (const sourceDir of sourceDirs) {
      const current = await migrateLegacyStorageData({
        sourceDir,
        targetDir: storageRootPath
      });
      summary.importedSessions += current.importedSessions;
      summary.skippedSessions += current.skippedSessions;
      summary.ignoredExistingSessions += current.ignoredExistingSessions;
    }

    return summary;
  };
}

async function readStorageSnapshot(storageRootPath) {
  const database = await openDatabase(path.join(storageRootPath, 'storage.db'));
  try {
    return {
      legacyImportCompletedAt: database.getMeta('legacy_import_completed_at'),
      sessionCount: database.prepare('SELECT COUNT(*) AS count FROM sessions').get().count
    };
  } finally {
    database.close();
  }
}

async function createStorageRuntime(context, config) {
  const defaultSharedStoragePath = path.join(os.homedir(), DEFAULT_SHARED_STORAGE_DIR_NAME);
  const storageRootPath = resolveStorageRootPath({
    sharedStoragePath: config.getSharedStoragePath(),
    defaultStoragePath: context.globalStorageUri.fsPath,
    defaultSharedStoragePath
  });
  const legacyStoragePath = context.globalStorageUri.fsPath;
  const runLegacyMigration = createLegacyMigrationRunner(storageRootPath, legacyStoragePath);
  const bootstrapStorage = createStorageBootstrapper({
    storageRootPath,
    legacyStoragePath,
    migrationSourceDirs: [storageRootPath, legacyStoragePath],
    readStorageSnapshot: () => readStorageSnapshot(storageRootPath),
    migrateLegacyStorageData,
    createStorage
  });

  return {
    legacyStoragePath,
    runLegacyMigration,
    storage: await bootstrapStorage(),
    storageRootPath
  };
}

module.exports = {
  createStorageRuntime
};
