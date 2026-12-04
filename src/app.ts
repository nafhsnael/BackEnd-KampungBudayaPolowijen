import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rootRouter from './routes';
import { globalErrorHandler } from './middlewares/error.middleware';
import { ForbiddenError, NotFoundError } from './errors/app.error';
import { envConfig } from './config/env.config';
import { apiRateLimiter, authRateLimiter } from './middlewares/rate-limit.middleware';
import {
  requestContextMiddleware,
  requestLoggerMiddleware,
} from './middlewares/request-context.middleware';
import pool from './config/database';

const app: Application = express();

const DEFAULT_ALLOWED_ORIGINS = [
  'https://front-end-kampung-budaya-polowijen-e6ndn6jz.vercel.app',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:8080',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
];

const allowedOrigins = Array.from(
  new Set([...DEFAULT_ALLOWED_ORIGINS, ...(envConfig.CORS_ORIGINS ?? [])])
);
const isLocalWebOrigin = (origin: string): boolean =>
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

app.set('trust proxy', envConfig.TRUST_PROXY_HOPS);

app.use(requestContextMiddleware);
app.use(requestLoggerMiddleware);
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || isLocalWebOrigin(origin)) {
      callback(null, true);
      return;
    }
    callback(new ForbiddenError('Origin is not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['X-Request-ID'],
  optionsSuccessStatus: 204,
}));
app.use('/api', apiRateLimiter);
app.use('/api/auth/register', authRateLimiter);
app.use('/api/auth/login', authRateLimiter);
app.use('/api/auth/admin/login', authRateLimiter);
app.use('/api/auth/google', authRateLimiter);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '64kb' }));

const healthCheck = (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    status: 'OK',
    message: 'Backend Service is healthy and operational',
    timestamp: new Date().toISOString(),
  });
};

app.get(['/', '/api', '/health'], healthCheck);

app.get('/api/health', async (_req: Request, res: Response): Promise<void> => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Database health check failed:', error);
    res.status(503).json({
      ok: false,
      error: 'Database connection failed',
    });
  }
});

app.use('/api', rootRouter);

app.use((_req: Request, _res: Response, next) => {
  next(new NotFoundError('Requested API endpoint does not exist'));
});

app.use(globalErrorHandler);

export default app;
