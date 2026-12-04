// src/routes/ai.js
// ─────────────────────────────────────────────────────────────────
//  AI route definitions.
//
//  POST /api/generate
//    → aiLimiter middleware       (15 req / 10 min per IP)
//    → validateInput middleware   (checks length, injection, type)
//    → generateExplanation        (calls Gemini, returns JSON)
// ─────────────────────────────────────────────────────────────────

const express = require('express');
const router = express.Router();
router.use('/meetings', require('./meetings'));

const { generateExplanation, analyzeResume } = require('../controllers/aiController');
const { validateInput, validateResumeInput } = require('../middleware/inputValidator');
const { aiLimiter, resumeLimiter } = require('../middleware/rateLimiter');

// POST /api/generate
// Accepts: { question: "string", image?: "data:image/...;base64,..." }
// Returns: { success: true, data: { ...parsedQuestion } }
//       OR: { success: false, error: "string" }
router.post('/generate', aiLimiter, validateInput, generateExplanation);

// POST /api/analyze-resume
// Accepts: { text: "string" }
// Returns: { success: true, data: { ...parsedAnalysis } }
router.post('/analyze-resume', resumeLimiter, validateResumeInput, analyzeResume);


module.exports = router;
