import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';

import { env } from './config/env';
import { connectDB } from './config/db';
import { errorHandler, notFound } from './middleware/errorHandler';
import { startKeepAwake } from './services/keepAwake.service';

import authRoutes from './routes/auth.routes';
import habitRoutes from './routes/habit.routes';
import completionRoutes from './routes/completion.routes';
import goalRoutes from './routes/goal.routes';
import financeRoutes from './routes/finance.routes';
import tripRoutes from './routes/trip.routes';
import analyticsRoutes from './routes/analytics.routes';
import exportRoutes from './routes/export.routes';
import swotRoutes from './routes/swot.routes';
import taskRoutes from './routes/task.routes';
import targetRoutes from './routes/target.routes';
import assistantRoutes from './routes/assistant.routes';

const app = express();

// Trust proxy for Render / Vercel / reverse proxies (fixes express-rate-limit ERR_ERL_UNEXPECTED_X_FORWARDED_FOR)
app.set('trust proxy', 1);

// Security
app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  })
);

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500,
  message: 'Too many requests, please try again later.',
});
app.use('/api/', limiter);

// Credential endpoints — stricter limit against password guessing. Session checks
// (GET /api/auth/me on every page load) only fall under the general limit above.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many authentication attempts, please try again later.',
});
app.use(['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/auth/reset-password'], authLimiter);

// Logging
if (env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Health check — also the target of the keep-awake ping. Reports 503 when the
// database is unreachable so Render's health check can see it.
app.get('/health', (_, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/habits', habitRoutes);
app.use('/api/completions', completionRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/data', exportRoutes); // /api/data/export, /api/data/import
app.use('/api/swot', swotRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/targets', targetRoutes);
app.use('/api/assistant', assistantRoutes);

// 404
app.use(notFound);

// Error handler
app.use(errorHandler);

// Start
const PORT = parseInt(env.PORT);

const start = async () => {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`🚀 TickMark server running on http://localhost:${PORT}`);
    console.log(`📡 Environment: ${env.NODE_ENV}`);
    startKeepAwake();
  });
};

start();

export default app;
