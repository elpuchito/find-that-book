import { describe, it, expect } from 'vitest';
import { scoreCandidate, rankCandidates, MATCH_TIER } from '../src/services/matchingService.js';

/**
 * Helper to create a minimal candidate object.
 */
function makeCandidate(overrides = {}) {
  return {
    title: 'The Hobbit',
    normalizedTitle: 'the hobbit',
    authors: [{ name: 'J.R.R. Tolkien', key: '/authors/OL1A', role: 'primary' }],
    primaryAuthor: 'J.R.R. Tolkien',
    firstPublishYear: 1937,
    workKey: '/works/OL1W',
    openLibraryUrl: 'https://openlibrary.org/works/OL1W',
    coverId: 12345,
    coverUrl: 'https://covers.openlibrary.org/b/id/12345-M.jpg',
    editionCount: 500,
    alternativeTitles: ['The Hobbit, or There and Back Again'],
    ...overrides,
  };
}

describe('scoreCandidate', () => {
  it('assigns tier 1 for exact title + primary author', () => {
    const candidate = makeCandidate();
    const result = scoreCandidate(candidate, {
      title: 'The Hobbit',
      author: 'Tolkien',
      keywords: [],
    });

    expect(result.matchTier).toBe(MATCH_TIER.EXACT_TITLE_PRIMARY_AUTHOR);
    expect(result.titleMatchType).toBe('exact');
    expect(result.authorMatchType).not.toBe('none');
  });

  it('assigns tier 2 for exact title + contributor author', () => {
    const candidate = makeCandidate({
      authors: [
        { name: 'J.R.R. Tolkien', key: '/authors/OL1A', role: 'primary' },
        { name: 'Charles Dixon', key: '/authors/OL2A', role: 'contributor' },
      ],
    });

    const result = scoreCandidate(candidate, {
      title: 'The Hobbit',
      author: 'Dixon',
      keywords: [],
    });

    expect(result.matchTier).toBe(MATCH_TIER.EXACT_TITLE_CONTRIBUTOR_AUTHOR);
  });

  it('assigns tier 3 for near title + author match', () => {
    // "Silmarilion" (misspelling) ≈ "The Silmarillion" — Levenshtein near-match only
    const candidate = makeCandidate({
      title: 'The Silmarillion',
      normalizedTitle: 'the silmarillion',
      alternativeTitles: [], // clear default hobbit alternates
    });

    const result = scoreCandidate(candidate, {
      title: 'Silmarilion',
      author: 'Tolkien',
      keywords: [],
    });

    // Near Levenshtein match on title + fuzzy author → tier 3
    expect(result.matchTier).toBe(MATCH_TIER.NEAR_TITLE_AUTHOR);
  });

  it('assigns tier 4 for exact title only (no author query)', () => {
    const candidate = makeCandidate();

    const result = scoreCandidate(candidate, {
      title: 'The Hobbit',
      author: null,
      keywords: [],
    });

    expect(result.matchTier).toBe(MATCH_TIER.EXACT_TITLE_ONLY);
  });

  it('assigns tier 6 for author-only fallback', () => {
    const candidate = makeCandidate();

    const result = scoreCandidate(candidate, {
      title: null,
      author: 'Tolkien',
      keywords: [],
    });

    expect(result.matchTier).toBe(MATCH_TIER.AUTHOR_FALLBACK);
  });

  it('gives higher score for popular books (edition count bonus)', () => {
    const popular = makeCandidate({ editionCount: 200 });
    const obscure = makeCandidate({ editionCount: 5, title: 'The Hobbit', normalizedTitle: 'the hobbit' });

    const scorePopular = scoreCandidate(popular, { title: 'The Hobbit', author: null, keywords: [] });
    const scoreObscure = scoreCandidate(obscure, { title: 'The Hobbit', author: null, keywords: [] });

    expect(scorePopular.matchScore).toBeGreaterThan(scoreObscure.matchScore);
  });

  it('matches subtitle/alternative titles', () => {
    const candidate = makeCandidate({
      alternativeTitles: ['The Hobbit, or There and Back Again', 'There and Back Again'],
    });

    const result = scoreCandidate(candidate, {
      title: 'There and Back Again',
      author: null,
      keywords: [],
    });

    // Should match via alternative titles
    expect(result.titleMatchType).not.toBe('none');
    expect(result.matchTier).toBeLessThanOrEqual(MATCH_TIER.NEAR_TITLE_ONLY);
  });
});

describe('rankCandidates', () => {
  it('sorts by tier then score, returns top N', () => {
    const candidates = [
      makeCandidate({ title: 'Some Other Book', normalizedTitle: 'some other book', primaryAuthor: 'Nobody' }),
      makeCandidate(),
      makeCandidate({ title: 'The Hobbit Illustrated', normalizedTitle: 'the hobbit illustrated' }),
    ];

    const ranked = rankCandidates(candidates, {
      title: 'The Hobbit',
      author: 'Tolkien',
      keywords: [],
    }, 3);

    // The exact match should be first
    expect(ranked[0].title).toBe('The Hobbit');
    expect(ranked[0].matchTier).toBe(MATCH_TIER.EXACT_TITLE_PRIMARY_AUTHOR);
  });

  it('de-duplicates candidates with same title + author', () => {
    const candidates = [
      makeCandidate({ workKey: '/works/OL1W' }),
      makeCandidate({ workKey: '/works/OL2W' }), // same title+author, different work key
      makeCandidate({ title: 'A Different Book', normalizedTitle: 'a different book', primaryAuthor: 'Other Author' }),
    ];

    const ranked = rankCandidates(candidates, {
      title: 'The Hobbit',
      author: 'Tolkien',
      keywords: [],
    }, 5);

    // Should be deduplicated to 2 unique title+author combos
    expect(ranked.length).toBe(2);
  });

  it('limits results to topN', () => {
    const candidates = Array.from({ length: 10 }, (_, i) =>
      makeCandidate({
        title: `Book ${i}`,
        normalizedTitle: `book ${i}`,
        workKey: `/works/OL${i}W`,
        primaryAuthor: `Author ${i}`,
      }),
    );

    const ranked = rankCandidates(candidates, { title: 'Book', author: null, keywords: [] }, 3);
    expect(ranked.length).toBe(3);
  });
});
