import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from 'axios';

vi.mock('axios');

import {
  searchBooks,
  fetchWorkDetails,
  fetchAuthorDetails,
  enrichCandidate,
  getCoverUrl,
} from '../src/services/openLibraryService.js';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('searchBooks', () => {
  it('searches with title + author and deduplicates results', async () => {
    const mockDoc = {
      key: '/works/OL1W',
      title: 'The Hobbit',
      author_name: ['J.R.R. Tolkien'],
      first_publish_year: 1937,
    };

    axios.get.mockResolvedValue({
      data: { docs: [mockDoc] },
    });

    const results = await searchBooks({
      title: 'The Hobbit',
      author: 'Tolkien',
      keywords: [],
    });

    // Should have called Open Library multiple times (different strategies)
    expect(axios.get).toHaveBeenCalled();
    // But results should be deduplicated
    expect(results.length).toBe(1);
    expect(results[0].title).toBe('The Hobbit');
  });

  it('handles empty extracted fields', async () => {
    const results = await searchBooks({ title: null, author: null, keywords: [] });
    expect(results).toEqual([]);
  });

  it('handles API errors gracefully', async () => {
    axios.get.mockRejectedValue(new Error('Network error'));

    const results = await searchBooks({
      title: 'The Hobbit',
      author: null,
      keywords: [],
    });
    // Should return empty rather than throwing
    expect(results).toEqual([]);
  });
});

describe('fetchWorkDetails', () => {
  it('fetches work data', async () => {
    axios.get.mockResolvedValue({ data: { title: 'The Hobbit', authors: [] } });

    const result = await fetchWorkDetails('/works/OL1W');
    expect(result.title).toBe('The Hobbit');
  });

  it('returns null on error', async () => {
    axios.get.mockRejectedValue(new Error('404'));
    const result = await fetchWorkDetails('/works/OL999W');
    expect(result).toBeNull();
  });
});

describe('fetchAuthorDetails', () => {
  it('fetches author data', async () => {
    axios.get.mockResolvedValue({ data: { name: 'J.R.R. Tolkien' } });

    const result = await fetchAuthorDetails('/authors/OL1A');
    expect(result.name).toBe('J.R.R. Tolkien');
  });

  it('returns null on error', async () => {
    axios.get.mockRejectedValue(new Error('500'));
    const result = await fetchAuthorDetails('/authors/OL999A');
    expect(result).toBeNull();
  });
});

describe('enrichCandidate', () => {
  it('enriches a doc with work and author details', async () => {
    const doc = {
      key: '/works/OL1W',
      title: 'The Hobbit',
      first_publish_year: 1937,
      cover_i: 12345,
      author_name: ['J.R.R. Tolkien'],
      author_key: ['OL1A'],
      edition_count: 500,
    };

    // Mock work details
    axios.get.mockImplementation((url) => {
      if (url.includes('/works/')) {
        return Promise.resolve({
          data: {
            title: 'The Hobbit',
            authors: [{ author: { key: '/authors/OL1A' } }],
          },
        });
      }
      if (url.includes('/authors/')) {
        return Promise.resolve({
          data: { name: 'J.R.R. Tolkien', key: '/authors/OL1A' },
        });
      }
      return Promise.reject(new Error('unexpected'));
    });

    const candidate = await enrichCandidate(doc);
    expect(candidate.title).toBe('The Hobbit');
    expect(candidate.primaryAuthor).toBe('J.R.R. Tolkien');
    expect(candidate.firstPublishYear).toBe(1937);
    expect(candidate.coverUrl).toContain('12345');
    expect(candidate.openLibraryUrl).toContain('/works/OL1W');
    expect(candidate.authors[0].role).toBe('primary');
  });
});

describe('getCoverUrl', () => {
  it('builds cover URL', () => {
    expect(getCoverUrl(12345, 'L')).toBe(
      'https://covers.openlibrary.org/b/id/12345-L.jpg',
    );
  });

  it('returns null for missing cover', () => {
    expect(getCoverUrl(null)).toBeNull();
  });
});
