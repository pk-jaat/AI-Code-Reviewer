'use strict';

const express        = require('express');
const morgan         = require('morgan');
const webhookRoutes  = require('./routes/webhook.routes');
const errorHandler   = require('./middleware/errorHandler');
const requestLogger  = require('./middleware/requestLogger');
const notFound       = require('./middleware/notFound');
const logger         = require('./utils/logger');

const app = express();

// ─── Global Middleware ────────────────────────────────────────────────────────

// HTTP request logging (dev: colorised, prod: combined)
app.use(morgan(
  process.env.NODE_ENV === 'production' ? 'combined' : 'dev',
  { stream: { write: (msg) => logger.http(msg.trim()) } }
));

// Custom structured request logger
app.use(requestLogger);

// IMPORTANT: Raw body buffer must be preserved for HMAC signature verification.
// express.json() discards the raw body, so we capture it here before parsing.
app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  },
}));

app.use(express.urlencoded({ extended: true }));

// Security headers (lightweight, no helmet dependency)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

// ─── Routes ──────────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/webhooks', webhookRoutes);

// ─── Error Handling ───────────────────────────────────────────────────────────

app.use(notFound);
app.use(errorHandler);

module.exports = app;
