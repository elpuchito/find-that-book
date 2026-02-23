import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// Mock all external service dependencies
vi.mock('../src/services/aiService.js', () => ({
  extractQueryFields: vi.fn(),
  generateExplanation: vi.fn(),
}));

vi.mock('../src/services/openLibraryService.js', () => ({
  searchBooks: vi.fn(),
  enrichCandidate: vi.fn(),
}));

vi.mock('../src/services/rankingService.js', () => ({
  generateRankedResults: vi.fn(),
}));

import { extractQueryFields } from '../src/services/aiService.js';
import { searchBooks, enrichCandidate } from '../src/services/openLibraryService.js';
import { generateRankedResults } from '../src/services/rankingService.js';
import searchRouter from '../src/routes/search.js';

// Build a minimal test app
function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api', searchRouter);
  app.use((err, _req, res, _next) => {
    res.status(500).json({ error: err.message });
  });
  return app;
}

const mockCandidate = {
  title: 'The Hobbit',
  normalizedTitle: 'the hobbit',
  authors: [{ name: 'J.R.R. Tolkien', role: 'primary' }],
  primaryAuthor: 'J.R.R. Tolkien',
  firstPublishYear: 1937,
  workKey: '/works/OL1W',
  openLibraryUrl: 'https://openlibrary.org/works/OL1W',
  coverId: 12345,
  coverUrl: 'https://covers.openlibrary.org/b/id/12345-M.jpg',
  editionCount: 500,
  alternativeTitles: [],
};

const mockResult = {
  title: 'The Hobbit',
  author: 'J.R.R. Tolkien',
  firstPublishYear: 1937,
  openLibraryUrl: 'https://openlibrary.org/works/OL1W',
  coverUrl: 'https://covers.openlibrary.org/b/id/12345-M.jpg',
  explanation: 'Exact title match; Tolkien is primary author.',
  matchTier: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  // Set a mock API key
  process.env.GEMINI_API_KEY = 'test-key';
});

describe('POST /api/search', () => {
  it('returns 400 for missing query', async () => {
    const app = buildApp();
    const res = await request(app).post('/api/search').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Bad Request');
  });

  it('returns 400 for empty query', async () => {
    const app = buildApp();
    const res = await request(app).post('/api/search').send({ query: '   ' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for query over 500 chars', async () => {
    const app = buildApp();
    const res = await request(app).post('/api/search').send({ query: 'a'.repeat(501) });
    expect(res.status).toBe(400);
  });

  it('returns empty results array when Open Library finds nothing', async () => {
    extractQueryFields.mockResolvedValue({ title: 'Nonexistent', author: null, keywords: [] });
    searchBooks.mockResolvedValue([]);

    const app = buildApp();
    const res = await request(app).post('/api/search').send({ query: 'aaaaabbbbbccccc' });

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([]);
    expect(res.body.message).toContain('No books found');
  });

  it('returns ordered results for a valid query', async () => {
    extractQueryFields.mockResolvedValue({
      title: 'The Hobbit',
      author: 'Tolkien',
      keywords: [],
    });
    searchBooks.mockResolvedValue([{ key: '/works/OL1W', title: 'The Hobbit' }]);
    enrichCandidate.mockResolvedValue(mockCandidate);
    generateRankedResults.mockResolvedValue([mockResult]);

    const app = buildApp();
    const res = await request(app)
      .post('/api/search')
      .send({ query: 'tolkien hobbit' });

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(1);
    expect(res.body.results[0].title).toBe('The Hobbit');
    expect(res.body.results[0].author).toBe('J.R.R. Tolkien');
    expect(res.body.results[0].explanation).toBeTruthy();
    expect(res.body.extracted.title).toBe('The Hobbit');
  });

  it('falls back gracefully if AI extraction fails', async () => {
    extractQueryFields.mockRejectedValue(new Error('AI API down'));
    searchBooks.mockResolvedValue([{ key: '/works/OL1W', title: 'The Hobbit' }]);
    enrichCandidate.mockResolvedValue(mockCandidate);
    generateRankedResults.mockResolvedValue([mockResult]);

    const app = buildApp();
    const res = await request(app)
      .post('/api/search')
      .send({ query: 'tolkien hobbit' });

    expect(res.status).toBe(200);
    // Fallback extracted uses raw query as title
    expect(res.body.extracted.title).toBe('tolkien hobbit');
  });

  it('returns 500 if GEMINI_API_KEY is not set', async () => {
    delete process.env.GEMINI_API_KEY;

    const app = buildApp();
    const res = await request(app).post('/api/search').send({ query: 'tolkien' });

    expect(res.status).toBe(500);
    expect(res.body.error).toContain('Configuration Error');
  });
});
