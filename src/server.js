import app from './app.js';
import { env } from './config/env.js';
import { pool } from './config/db.js';

const server = app.listen(env.PORT, () => {
  console.log(
    JSON.stringify({
      level: 'info',
      message: 'Hospital Management System API started',
      environment: env.NODE_ENV,
      port: env.PORT,
      url: `http://localhost:${env.PORT}`,
    })
  );
});

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(
    JSON.stringify({
      level: 'info',
      message: `Received ${signal}. Shutting down gracefully...`,
    })
  );

  server.close(async () => {
    try {
      await pool.end();
      console.log(JSON.stringify({ level: 'info', message: 'Database pool closed.' }));
      process.exit(0);
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'error',
          message: 'Error closing database pool',
          error: error.message,
        })
      );
      process.exit(1);
    }
  });

  // Force exit after 10 seconds if connections hang
  setTimeout(() => {
    console.error(JSON.stringify({ level: 'error', message: 'Forced shutdown after timeout.' }));
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
