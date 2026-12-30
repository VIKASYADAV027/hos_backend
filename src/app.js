import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { pingDatabase } from './config/db.js';
import { sendSuccess, sendError } from './utils/response.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import patientsRoutes from './modules/patients/patients.routes.js';
import relativesRoutes from './modules/relatives/relatives.routes.js';
import symptomsRoutes from './modules/symptoms/symptoms.routes.js';
import diagnosesRoutes from './modules/diagnoses/diagnoses.routes.js';
import productsRoutes from './modules/products/products.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';

const app = express();

// Security headers
app.use(helmet());

// CORS configuration
const allowedOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim());
app.use(
  cors({
    origin: allowedOrigins.includes('*') ? true : allowedOrigins,
    credentials: true,
  })
);

// Rate limiting
app.use(
  rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      return sendError(res, {
        statusCode: 429,
        message: 'Too many requests. Please try again later.',
      });
    },
  })
);

// Body parsing
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Request logging
if (env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
} else if (env.NODE_ENV === 'production') {
  app.use(morgan('combined'));
}

// Health check endpoint (pings Neon DB)
app.get('/health', async (_req, res) => {
  try {
    const db = await pingDatabase();
    return sendSuccess(res, {
      data: {
        status: 'ok',
        uptime_seconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        database: {
          status: 'connected',
          server_time: db.current_time,
        },
      },
    });
  } catch (error) {
    return sendError(res, {
      statusCode: 503,
      message: 'Database health check failed',
      errors: env.NODE_ENV === 'production' ? null : [{ detail: error.message }],
    });
  }
});

// API v1 routes
const api = express.Router();
api.use('/auth', authRoutes);
api.use('/users', usersRoutes);
api.use('/patients', patientsRoutes);
api.use('/relatives', relativesRoutes);
api.use('/symptoms', symptomsRoutes);
api.use('/diagnoses', diagnosesRoutes);
api.use('/products', productsRoutes);
api.use('/dashboard', dashboardRoutes);

app.use('/api/v1', api);

// 404 & centralized error handling (Express 5 natively forwards async errors)
app.use(notFound);
app.use(errorHandler);

export default app;
