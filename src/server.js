// src/server.js
// ─────────────────────────────────────────────────────────────────
//  Main Express server entry point.
//
//  Security layers applied (in order):
//   1. helmet()         → Sets 15+ secure HTTP headers (XSS, clickjack, etc.)
//   2. cors()           → Strict origin whitelist — rejects unknown origins
//   3. express.json()   → Parses JSON body, enforces 10kb max size
//   4. globalLimiter    → Max 100 req per 15 min per IP (all routes)
//   5. requestLogger    → Logs every request and response for monitoring
//   6. /api routes      → aiLimiter + validateInput inside the route
// ─────────────────────────────────────────────────────────────────

require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const { globalLimiter } = require('./middleware/rateLimiter');
const { requestLogger } = require('./middleware/requestLogger');
const aiRoutes = require('./routes/ai');

const app = express();
// Trust Render's reverse proxy so rate limiting works correctly based on client IP
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;

// ── Trusted origins ────────────────────────────────────────────
//  Add your Vercel production URL here when you deploy.
//  Do NOT use wildcard (*) in production — that removes all CORS protection.
const ALLOWED_ORIGINS = [
  process.env.FRONTEND_ORIGIN || 'http://localhost:5173',  // primary (from .env)
  'http://localhost:5173',  // always allow local dev
  'http://localhost:4173',  // Vite preview mode
];

// Filter out duplicates
const uniqueOrigins = [...new Set(ALLOWED_ORIGINS.filter(Boolean))];

// ────────────────────────────────────────────────────────────────
//  SECURITY MIDDLEWARE STACK
// ────────────────────────────────────────────────────────────────

// 1. Helmet — sets secure HTTP response headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'"],
      objectSrc:  ["'none'"],
      upgradeInsecureRequests: [],
    }
  }
}));

// 2. CORS — only allow whitelisted origins
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g. curl, Postman) ONLY in development
    if (!origin) {
      if (process.env.NODE_ENV === 'production') {
        return callback(new Error('CORS: Requests with no origin are blocked in production.'), false);
      }
      return callback(null, true);
    }

    if (uniqueOrigins.includes(origin)) {
      return callback(null, true); // ✅ Allowed
    }

    // Allow Vercel production and AptiAnimate branch preview deployments only
    try {
      const url = new URL(origin);
      if (
        url.hostname === 'aptianimate.vercel.app' ||
        (url.hostname.startsWith('aptianimate-') && url.hostname.endsWith('.vercel.app'))
      ) {
        return callback(null, true);
      }
    } catch {
      // ignore URL parse errors
    }

    console.warn(`[CORS BLOCKED] Origin not allowed: ${origin}`);
    return callback(new Error(`CORS: Origin "${origin}" is not allowed.`), false);
  },
  methods: ['POST', 'GET', 'OPTIONS'],   // Only the methods we use
  allowedHeaders: ['Content-Type', 'Authorization'],      // Only the headers we need
  credentials: false                     // No cookies/sessions needed
}));

// 3. JSON body parser — limit payload to 1mb (supports compressed image Base64)
app.use(express.json({ limit: '1mb' }));

// 4. Global rate limiter — broad protection for all routes
const pollLimiter = require('express-rate-limit')({windowMs:60000,max:300,standardHeaders:true,legacyHeaders:false,message:{error:'Please retry grading status shortly.'}});
app.use((req,res,next) => {
  if (process.env.CODING_PROVIDER === 'onlinecompiler' && req.path.startsWith('/api/coding/') && req.headers.authorization) {
    if (req.path === '/api/coding/read') return pollLimiter(req,res,next);
    return next();
  }
  return globalLimiter(req,res,next);
});

// 5. Request logger — log all incoming traffic
app.use(requestLogger);

// ────────────────────────────────────────────────────────────────
//  ROUTES
// ────────────────────────────────────────────────────────────────

// Server-level timeout: 55 seconds max per request.
// Render's free tier has a ~60s hard limit on HTTP responses.
// By replying before that we avoid a silent 502/504 with no body.
app.use((req, res, next) => {
  res.setTimeout(55000, () => {
    if (!res.headersSent) {
      res.status(504).json({ success: false, error: 'The request timed out on the server. Please try again.' });
    }
  });
  next();
});

// Health check — used by Render to verify the server is alive
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime().toFixed(2) + 's'
  });
});

// AI routes — all under /api
if (process.env.CODING_PROVIDER === 'onlinecompiler') app.use('/api/coding', require('./routes/hostedCoding').router);
else if (process.env.NODE_ENV !== 'production') app.use('/api/coding', require('./routes/coding'));
app.use('/api', aiRoutes);

// ── 404 handler ────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Route not found.' });
});

// ── Global error handler ────────────────────────────────────────
app.use((err, req, res, next) => {
  // Handle CORS errors
  if (err.message && err.message.startsWith('CORS:')) {
    return res.status(403).json({ success: false, error: err.message });
  }

  // Handle JSON parse errors (malformed body)
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: 'Invalid JSON in request body.' });
  }

  // Handle payload too large
  if (err.status === 413) {
    return res.status(413).json({ success: false, error: 'Request body is too large. Max size is 1mb.' });
  }

  console.error('[UNHANDLED ERROR]', err);
  res.status(500).json({ success: false, error: 'An unexpected server error occurred.' });
});

// ────────────────────────────────────────────────────────────────
//  START SERVER
// ────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════╗');
  console.log(`║  AptitudeAnimate Backend                     ║`);
  console.log(`║  Running on http://localhost:${PORT}             ║`);
  console.log(`║  Allowed Origins: ${uniqueOrigins.length} configured           ║`);
  console.log(`║  Gemini Key: ${process.env.GEMINI_API_KEY ? '✅ Loaded' : '❌ MISSING — set .env'}         ║`);
  console.log('╚══════════════════════════════════════════════╝');
  console.log('');
  uniqueOrigins.forEach(o => console.log(`  ✅ Trusted origin: ${o}`));
  console.log('');
});
