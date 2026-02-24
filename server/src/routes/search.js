import { Router } from 'express';
import { extractQueryFields } from '../services/aiService.js';
import { searchBooks, enrichCandidate } from '../services/openLibraryService.js';
import { rankCandidates } from '../services/matchingService.js';
import { generateRankedResults } from '../services/rankingService.js';

const router = Router();

// ── Logging helpers ──────────────────────────────────────────
const cyan   = (s) => `\x1b[36m${s}\x1b[0m`;
const green  = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const dim    = (s) => `\x1b[2m${s}\x1b[0m`;
const bold   = (s) => `\x1b[1m${s}\x1b[0m`;

function log(step, msg, ms) {
  const time = ms !== undefined ? dim(` [${ms}ms]`) : '';
  console.log(`${dim(new Date().toISOString())} ${cyan(`[${step}]`)} ${msg}${time}`);
}

function elapsed(start) {
  return Math.round(performance.now() - start);
}

/**
 * POST /api/search
 */
router.post('/search', async (req, res, next) => {
  const reqStart = performance.now();

  try {
    const { query } = req.body;

    // ── Validate ─────────────────────────────────────────────
    if (!query || typeof query !== 'string') {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'query field is required and must be a string',
      });
    }

    const trimmedQuery = query.trim();

    if (trimmedQuery.length === 0) {
      return res.status(400).json({ error: 'Bad Request', message: 'query must not be empty' });
    }

    if (trimmedQuery.length > 500) {
      return res.status(400).json({ error: 'Bad Request', message: 'query must be 500 characters or less' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: 'Server Configuration Error',
        message: 'GEMINI_API_KEY is not set. See .env.example for setup.',
      });
    }

    console.log('');
    console.log(bold(`━━ Search request: "${trimmedQuery}" ━━`));

    // ── Step 1: AI Extraction ─────────────────────────────────
    let extracted;
    const t1 = performance.now();
    log('1/5', `Sending query to Gemini for extraction…`);

    try {
      extracted = await extractQueryFields(trimmedQuery, apiKey);
      log('1/5', green(`Extracted → title: "${extracted.title}", author: "${extracted.author}", keywords: [${extracted.keywords.join(', ')}]`), elapsed(t1));
    } catch (err) {
      log('1/5', yellow(`AI extraction failed (${err.message}), falling back to raw query`), elapsed(t1));
      extracted = { title: trimmedQuery, author: null, keywords: trimmedQuery.split(/\s+/) };
    }

    // ── Step 2: Open Library Search ───────────────────────────
    const t2 = performance.now();
    log('2/5', `Searching Open Library…`);
    const rawDocs = await searchBooks(extracted);
    log('2/5', green(`Found ${rawDocs.length} raw docs from Open Library`), elapsed(t2));

    if (rawDocs.length === 0) {
      log('2/5', yellow('No results found — returning empty'));
      return res.json({ query: trimmedQuery, extracted, results: [], message: 'No books found for this query. Try a different search.' });
    }

    // ── Step 3: Enrich top candidates ─────────────────────────
    const t3 = performance.now();
    const topDocs = rawDocs.slice(0, 8); // top 8 for speed
    log('3/5', `Enriching top ${topDocs.length} candidates (fetching work + author details)…`);
    const enriched = await Promise.all(topDocs.map(enrichCandidate));
    log('3/5', green(`Enriched ${enriched.length} candidates`), elapsed(t3));

    // ── Step 4: Score & Rank ──────────────────────────────────
    const t4 = performance.now();
    log('4/5', `Scoring and ranking candidates…`);
    const ranked = rankCandidates(enriched, extracted, 5);
    ranked.forEach((c, i) => {
      log('4/5', dim(`  #${i + 1} tier=${c.matchTier} score=${c.matchScore.toFixed(3)} → "${c.title}" by ${c.primaryAuthor}`));
    });
    log('4/5', green(`Ranked ${ranked.length} finalists`), elapsed(t4));

    // ── Step 5: Generate explanations ─────────────────────────
    const t5 = performance.now();
    log('5/5', `Generating AI explanations for ${ranked.length} results…`);
    const results = await generateRankedResults(ranked, extracted, apiKey);
    log('5/5', green(`Explanations done`), elapsed(t5));

    const total = elapsed(reqStart);
    console.log(green(bold(`✓ Done in ${total}ms — returning ${results.length} results`)));
    console.log('');

    return res.json({ query: trimmedQuery, extracted, results });

  } catch (err) {
    console.log(yellow(`✗ Request failed after ${elapsed(reqStart)}ms: ${err.message}`));
    next(err);
  }
});

export default router;

