import { describe, it, expect, vi } from 'vitest';

// Mock the @google/generative-ai module
vi.mock('@google/generative-ai', () => {
  return {
    GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
      getGenerativeModel: vi.fn().mockReturnValue({
        generateContent: vi.fn(),
      }),
    })),
  };
});

import { extractQueryFields, generateExplanation } from '../src/services/aiService.js';
import { GoogleGenerativeAI } from '@google/generative-ai';

/**
 * Helper to set up the mock to return a specific AI response text.
 */
function mockAIResponse(text) {
  const mockModel = {
    generateContent: vi.fn().mockResolvedValue({
      response: { text: () => text },
    }),
  };
  GoogleGenerativeAI.mockImplementation(() => ({
    getGenerativeModel: () => mockModel,
  }));
  return mockModel;
}

describe('extractQueryFields', () => {
  it('returns empty fields for empty query', async () => {
    const result = await extractQueryFields('', 'fake-key');
    expect(result).toEqual({ title: null, author: null, keywords: [] });
  });

  it('returns empty fields for null query', async () => {
    const result = await extractQueryFields(null, 'fake-key');
    expect(result).toEqual({ title: null, author: null, keywords: [] });
  });

  it('parses a clean JSON response with title and author', async () => {
    mockAIResponse('{"title": "The Hobbit", "author": "J.R.R. Tolkien", "keywords": ["illustrated"]}');

    const result = await extractQueryFields('tolkien hobbit illustrated', 'fake-key');
    expect(result.title).toBe('The Hobbit');
    expect(result.author).toBe('J.R.R. Tolkien');
    expect(result.keywords).toContain('illustrated');
  });

  it('handles JSON wrapped in markdown code fences', async () => {
    mockAIResponse('```json\n{"title": "1984", "author": "George Orwell", "keywords": []}\n```');

    const result = await extractQueryFields('orwell 1984', 'fake-key');
    expect(result.title).toBe('1984');
    expect(result.author).toBe('George Orwell');
  });

  it('handles author-only extraction', async () => {
    mockAIResponse('{"title": null, "author": "Charles Dickens", "keywords": []}');

    const result = await extractQueryFields('dickens', 'fake-key');
    expect(result.title).toBeNull();
    expect(result.author).toBe('Charles Dickens');
  });

  it('falls back to heuristic when AI returns invalid JSON', async () => {
    mockAIResponse('I think you mean The Hobbit by Tolkien');

    const result = await extractQueryFields('tolkien hobbit', 'fake-key');
    // Fallback should set title to the raw query and keywords to tokens
    expect(result.title).toBe('tolkien hobbit');
    expect(result.keywords).toContain('tolkien');
    expect(result.keywords).toContain('hobbit');
  });

  it('falls back for single-token query when AI fails', async () => {
    mockAIResponse('not valid json at all');

    const result = await extractQueryFields('dickens', 'fake-key');
    // Single token fallback: sets both title and author to the token
    expect(result.title).toBe('dickens');
    expect(result.author).toBe('dickens');
  });
});

describe('generateExplanation', () => {
  it('returns a generated explanation', async () => {
    mockAIResponse('Exact title match; Tolkien is the primary author.');

    const explanation = await generateExplanation(
      { title: 'The Hobbit', author: 'J.R.R. Tolkien', firstPublishYear: 1937 },
      { title: 'The Hobbit', author: 'Tolkien', keywords: [] },
      'fake-key',
    );
    expect(explanation).toBe('Exact title match; Tolkien is the primary author.');
  });

  it('returns fallback explanation when AI fails', async () => {
    const mockModel = {
      generateContent: vi.fn().mockRejectedValue(new Error('API Error')),
    };
    GoogleGenerativeAI.mockImplementation(() => ({
      getGenerativeModel: () => mockModel,
    }));

    const explanation = await generateExplanation(
      { title: 'The Hobbit', author: 'J.R.R. Tolkien', titleMatchType: 'Exact' },
      { title: 'The Hobbit', author: 'Tolkien', keywords: [] },
      'fake-key',
    );
    expect(explanation).toContain('Exact title match');
    expect(explanation).toContain('J.R.R. Tolkien');
  });
});
