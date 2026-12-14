export interface ErrorLogger {
  error(message: string, error: unknown): void;
}

export async function runSafely(
  logger: ErrorLogger,
  action: string,
  operation: () => Promise<void>,
): Promise<void> {
  try {
    await operation();
  } catch (error) {
    logger.error(`${action} failed.`, error);
  }
}
