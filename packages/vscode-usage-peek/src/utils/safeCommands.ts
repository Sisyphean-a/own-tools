import { runSafely, type ErrorLogger } from './safeAction';

export interface CommandHandlers {
  showUsages(): Promise<void>;
  showComponentUsages(): Promise<void>;
  showEmitListeners(): Promise<void>;
  clearCache(): Promise<void>;
  openLogs(): Promise<void>;
}

export interface CommandRegistrar<T> {
  registerCommand(command: string, callback: () => Promise<void>): T;
}

export function registerSafeCommands<T>(
  registrar: CommandRegistrar<T>,
  logger: ErrorLogger,
  handlers: CommandHandlers,
): T[] {
  return [
    registrar.registerCommand('usagePeek.showUsages', () => runSafely(logger, 'Show usages', handlers.showUsages)),
    registrar.registerCommand('usagePeek.showComponentUsages', () => runSafely(logger, 'Show component usages', handlers.showComponentUsages)),
    registrar.registerCommand('usagePeek.showEmitListeners', () => runSafely(logger, 'Show emit listeners', handlers.showEmitListeners)),
    registrar.registerCommand('usagePeek.clearCache', () => runSafely(logger, 'Clear cache', handlers.clearCache)),
    registrar.registerCommand('usagePeek.openLogs', () => runSafely(logger, 'Open logs', handlers.openLogs)),
  ];
}
