import 'dotenv/config';
import http from 'node:http';
import { createApp } from './app.js';
import { createLogger } from './common/logger.js';
import { loadConfig, redactDatabaseUrl } from './config/env.js';
import { createDatabaseClient } from './database/client.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger({
    level: config.logLevel,
    service: config.serviceName,
  });
  const database = createDatabaseClient(config.database, logger);

  const dbStatus = await database.checkConnection();
  if (dbStatus.connected) {
    logger.info('PostgreSQL connection verified', {
      database: redactDatabaseUrl(config.database.url),
      latencyMs: dbStatus.latencyMs,
    });
  } else {
    logger.warn('PostgreSQL is not currently reachable', {
      database: redactDatabaseUrl(config.database.url),
      error: dbStatus.error,
      requiredOnBoot: config.database.requiredOnBoot,
    });

    if (config.database.requiredOnBoot) {
      await database.close();
      throw new Error(`Database connection is required on boot: ${dbStatus.error ?? 'Unknown error'}`);
    }
  }

  const app = createApp({ config, logger, database });
  const server = http.createServer(app);

  let isShuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    logger.info('Shutdown signal received, closing server and resources', { signal });

    const forceExitTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit', {
        timeoutMs: config.shutdownTimeoutMs,
      });
      process.exit(1);
    }, config.shutdownTimeoutMs);
    forceExitTimer.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
      await database.close();
      clearTimeout(forceExitTimer);
      logger.info('Graceful shutdown completed');
      process.exit(0);
    } catch (error) {
      clearTimeout(forceExitTimer);
      logger.error('Error during graceful shutdown', { error });
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  server.on('error', async (error) => {
    logger.error('HTTP server failed to start', { error });
    await database.close();
    process.exit(1);
  });

  server.listen(config.port, config.host, () => {
    logger.info('Backend server started', {
      host: config.host,
      port: config.port,
      environment: config.nodeEnv,
      apiPrefix: config.apiPrefix,
      healthUrl: `http://${config.host}:${config.port}/health`,
      readinessUrl: `http://${config.host}:${config.port}/health/ready`,
    });
  });
}

bootstrap().catch((error) => {
  process.stderr.write(`Fatal startup error: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
