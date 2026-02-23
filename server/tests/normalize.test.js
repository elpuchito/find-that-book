import { describe, it, expect } from 'vitest';
import {
  normalizeText,
  tokenize,
  tokenOverlap,
  levenshteinDistance,
  similarityScore,
  fuzzyContains,
} from '../src/utils/normalize.js';

describe('normalizeText', () => {
  it('lowercases and trims', () => {
    expect(normalizeText('  Hello World  ')).toBe('hello world');
  });

  it('strips diacritics', () => {
    expect(normalizeText('Brontë')).toBe('bronte');
    expect(normalizeText('García Márquez')).toBe('garcia marquez');
  });

  it('removes punctuation', () => {
    expect(normalizeText("It's a test! Isn't it?")).toBe('it s a test isn t it');
  });

  it('collapses whitespace', () => {
    expect(normalizeText('the   hobbit   or   there')).toBe('the hobbit or there');
  });

  it('handles empty / null / undefined', () => {
    expect(normalizeText('')).toBe('');
    expect(normalizeText(null)).toBe('');
    expect(normalizeText(undefined)).toBe('');
  });
});

describe('tokenize', () => {
  it('splits normalized text into unique tokens', () => {
    expect(tokenize('the hobbit the')).toEqual(new Set(['the', 'hobbit']));
  });

  it('returns empty set for empty input', () => {
    expect(tokenize('')).toEqual(new Set());
  });
});

describe('tokenOverlap', () => {
  it('returns 1 for identical strings', () => {
    expect(tokenOverlap('The Hobbit', 'the hobbit')).toBe(1);
  });

  it('returns 0 for completely different strings', () => {
    expect(tokenOverlap('apple', 'banana')).toBe(0);
  });

  it('returns partial overlap', () => {
    const score = tokenOverlap('tolkien hobbit', 'the hobbit');
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(1);
  });

  it('handles both empty', () => {
    expect(tokenOverlap('', '')).toBe(1);
  });

  it('handles one empty', () => {
    expect(tokenOverlap('hello', '')).toBe(0);
  });
});

describe('levenshteinDistance', () => {
  it('returns 0 for identical normalized strings', () => {
    expect(levenshteinDistance('Tolkien', 'tolkien')).toBe(0);
  });

  it('computes correct distance', () => {
    expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
  });

  it('handles empty strings', () => {
    expect(levenshteinDistance('', 'hello')).toBe(5);
    expect(levenshteinDistance('hello', '')).toBe(5);
    expect(levenshteinDistance('', '')).toBe(0);
  });
});

describe('similarityScore', () => {
  it('returns 1 for identical strings', () => {
    expect(similarityScore('Tolkien', 'tolkien')).toBe(1);
  });

  it('returns 0 for completely different equal-length strings', () => {
    // "abc" vs "xyz" → distance 3, maxLen 3 → 0
    expect(similarityScore('abc', 'xyz')).toBe(0);
  });

  it('returns value between 0 and 1 for similar strings', () => {
    const score = similarityScore('Hobbit', 'Hobbt');
    expect(score).toBeGreaterThan(0.5);
    expect(score).toBeLessThan(1);
  });

  it('handles both empty', () => {
    expect(similarityScore('', '')).toBe(1);
  });
});

describe('fuzzyContains', () => {
  it('matches exact substring', () => {
    expect(fuzzyContains('tolkien', 'J.R.R. Tolkien')).toBe(true);
  });

  it('matches partial tokens', () => {
    expect(fuzzyContains('austen', 'Jane Austen')).toBe(true);
  });

  it('returns false for non-matching', () => {
    expect(fuzzyContains('rowling', 'J.R.R. Tolkien')).toBe(false);
  });

  it('empty query matches anything', () => {
    expect(fuzzyContains('', 'anything')).toBe(true);
  });

  it('non-empty query does not match empty target', () => {
    expect(fuzzyContains('test', '')).toBe(false);
  });
});
