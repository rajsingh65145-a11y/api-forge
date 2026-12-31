import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { logger } from './utils/logger';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info('APIForge server started', {
    path: `http://localhost:${env.PORT}`,
  });
});

let isShuttingDown = false;

async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info(`Graceful shutdown initiated (${signal})`);

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error('Error closing HTTP server', {
        errorName: closeErr.name,
        stack: closeErr.stack,
      });
    }

    try {
      await prisma.$disconnect();
      logger.info('Database connection closed');
      clearTimeout(forceExitTimer);
      process.exit(exitCode);
    } catch (disconnectErr) {
      logger.error('Error disconnecting Prisma during shutdown', {
        errorName: disconnectErr instanceof Error ? disconnectErr.name : 'Error',
        stack: disconnectErr instanceof Error ? disconnectErr.stack : undefined,
      });
      clearTimeout(forceExitTimer);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT', 0);
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM', 0);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    errorName: reason instanceof Error ? reason.name : 'UnhandledRejection',
    stack: reason instanceof Error ? reason.stack : undefined,
  });
  void shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', {
    errorName: err.name,
    stack: err.stack,
  });
  void shutdown('uncaughtException', 1);
});
