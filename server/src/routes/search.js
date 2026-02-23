import { Router } from 'express';
import { extractQueryFields } from '../services/aiService.js';
import { searchBooks, enrichCandidate } from '../services/openLibraryService.js';
import { rankCandidates } from '../services/matchingService.js';
import { generateRankedResults } from '../services/rankingService.js';

const router = Router();

/**
 * POST /api/search
 *
 * Body: { "query": "tolkien hobbit illustrated deluxe 1937" }
 *
 * Returns an ordered list of up to 5 book candidates with explanations.
 */
router.post('/search', async (req, res, next) => {
  try {
    const { query } = req.body;

    // Validate input
    if (!query || typeof query !== 'string') {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'query field is required and must be a string',
      });
    }

    const trimmedQuery = query.trim();

    if (trimmedQuery.length === 0) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'query must not be empty',
      });
    }

    if (trimmedQuery.length > 500) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'query must be 500 characters or less',
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: 'Server Configuration Error',
        message: 'GEMINI_API_KEY is not set. See .env.example for setup.',
      });
    }

    // Step 1: AI extraction — parse messy query into structured fields
    let extracted;
    try {
      extracted = await extractQueryFields(trimmedQuery, apiKey);
    } catch (err) {
      console.warn('AI extraction failed, using raw query fallback:', err.message);
      extracted = { title: trimmedQuery, author: null, keywords: trimmedQuery.split(/\s+/) };
    }

    // Step 2: Search Open Library
    const rawDocs = await searchBooks(extracted);

    if (rawDocs.length === 0) {
      return res.json({
        query: trimmedQuery,
        extracted,
        results: [],
        message: 'No books found for this query. Try a different search.',
      });
    }

    // Step 3: Enrich top candidates (fetch work/author details)
    // Limit enrichment to top 15 docs to avoid too many API calls
    const topDocs = rawDocs.slice(0, 15);
    const enriched = await Promise.all(topDocs.map(enrichCandidate));

    // Step 4: Score and rank candidates
    const ranked = rankCandidates(enriched, extracted, 5);

    // Step 5: Generate AI explanations and build final response
    const results = await generateRankedResults(ranked, extracted, apiKey);

    return res.json({
      query: trimmedQuery,
      extracted,
      results,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
