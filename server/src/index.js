import express from 'express';
import cors from 'cors';
import { config } from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Load .env from the repo root (one level up from server/)
config({ path: resolve(__dirname, '../../.env') });
// Also try server/.env as fallback
config({ path: resolve(__dirname, '../.env') });

import searchRouter from './routes/search.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
const corsOptions = {
  origin: process.env.CLIENT_URL
    ? [process.env.CLIENT_URL, 'http://localhost:5173']
    : true, // allow all in dev
  methods: ['GET', 'POST'],
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));


// Request logger
app.use((req, _res, next) => {
  console.log(`\x1b[2m${new Date().toISOString()}\x1b[0m \x1b[35m→ ${req.method} ${req.path}\x1b[0m`);
  next();
});


// Routes
app.use('/api', searchRouter);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined,
  });
});

app.listen(PORT, () => {
  console.log(`\n🔍 Find That Book API running on http://localhost:${PORT}`);
  console.log(`   POST /api/search — find a book from a messy query\n`);
});

export default app;
