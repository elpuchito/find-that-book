/**
 * Open Library API integration service.
 *
 * Searches for books using the Open Library Search API and fetches
 * detailed work/author information for candidate resolution.
 */

import axios from 'axios';
import { normalizeText } from '../utils/normalize.js';

const BASE_URL = 'https://openlibrary.org';
const COVERS_URL = 'https://covers.openlibrary.org';

/**
 * Search Open Library for books matching the extracted query fields.
 * Builds multiple query strategies to maximize recall.
 *
 * @param {{title: string|null, author: string|null, keywords: string[]}} extracted
 * @returns {Promise<object[]>} — raw search docs from Open Library
 */
export async function searchBooks(extracted) {
  const queries = buildSearchQueries(extracted);
  const allDocs = [];
  const seenKeys = new Set();

  for (const params of queries) {
    try {
      const response = await axios.get(`${BASE_URL}/search.json`, {
        params: { ...params, limit: 10 },
        timeout: 10000,
      });

      if (response.data && response.data.docs) {
        for (const doc of response.data.docs) {
          const key = doc.key; // e.g. /works/OL12345W
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            allDocs.push(doc);
          }
        }
      }
    } catch (err) {
      console.warn(`Open Library search failed for params ${JSON.stringify(params)}:`, err.message);
    }
  }

  return allDocs;
}

/**
 * Build an array of query-parameter objects for Open Library /search.json.
 * Multiple strategies to handle sparse/dense/ambiguous queries.
 *
 * @param {{title: string|null, author: string|null, keywords: string[]}} extracted
 * @returns {object[]}
 */
function buildSearchQueries(extracted) {
  const queries = [];

  const { title, author, keywords } = extracted;

  // Strategy 1: title + author (if both present)
  if (title && author) {
    queries.push({ title: title, author: author });
  }

  // Strategy 2: title only
  if (title) {
    queries.push({ title: title });
  }

  // Strategy 3: author only
  if (author) {
    queries.push({ author: author, sort: 'editions' });
  }

  // Strategy 4: general query with all fields combined
  const combinedParts = [title, author, ...keywords].filter(Boolean);
  if (combinedParts.length > 0) {
    queries.push({ q: combinedParts.join(' ') });
  }

  // Deduplicate identical query objects
  const seen = new Set();
  return queries.filter((q) => {
    const key = JSON.stringify(q);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Fetch detailed work information from Open Library.
 *
 * @param {string} workKey — e.g. "/works/OL12345W"
 * @returns {Promise<object|null>}
 */
export async function fetchWorkDetails(workKey) {
  try {
    const response = await axios.get(`${BASE_URL}${workKey}.json`, { timeout: 10000 });
    return response.data;
  } catch (err) {
    console.warn(`Failed to fetch work ${workKey}:`, err.message);
    return null;
  }
}

/**
 * Fetch author information from Open Library.
 *
 * @param {string} authorKey — e.g. "/authors/OL12345A"
 * @returns {Promise<object|null>}
 */
export async function fetchAuthorDetails(authorKey) {
  try {
    const response = await axios.get(`${BASE_URL}${authorKey}.json`, { timeout: 10000 });
    return response.data;
  } catch (err) {
    console.warn(`Failed to fetch author ${authorKey}:`, err.message);
    return null;
  }
}

/**
 * Normalize and enrich a raw search doc into a structured candidate.
 * Fetches additional work/author details to determine primary authors
 * vs. contributors.
 *
 * @param {object} doc — raw doc from /search.json
 * @returns {Promise<object>} — normalized candidate
 */
export async function enrichCandidate(doc) {
  const workKey = doc.key;
  const candidate = {
    title: doc.title || 'Unknown Title',
    normalizedTitle: normalizeText(doc.title || ''),
    authors: [],
    primaryAuthor: null,
    firstPublishYear: doc.first_publish_year || null,
    workKey: workKey,
    openLibraryUrl: `${BASE_URL}${workKey}`,
    coverId: doc.cover_i || null,
    coverUrl: doc.cover_i
      ? `${COVERS_URL}/b/id/${doc.cover_i}-M.jpg`
      : null,
    editionCount: doc.edition_count || 0,
    // Subtitle handling
    subtitle: doc.subtitle || null,
    alternativeTitles: [],
  };

  // Collect alternative titles for subtitle matching
  if (doc.title_suggest) {
    candidate.alternativeTitles.push(doc.title_suggest);
  }
  if (doc.subtitle) {
    candidate.alternativeTitles.push(`${doc.title}: ${doc.subtitle}`);
    candidate.alternativeTitles.push(doc.subtitle);
  }

  // Resolve authors: try to fetch work details for primary author info
  const workDetails = await fetchWorkDetails(workKey);

  if (workDetails && workDetails.authors) {
    // Work-level authors are primary authors
    const primaryAuthorKeys = workDetails.authors
      .map((a) => a.author?.key || a.key)
      .filter(Boolean);

    for (const authorKey of primaryAuthorKeys) {
      const authorDetails = await fetchAuthorDetails(authorKey);
      if (authorDetails) {
        candidate.authors.push({
          name: authorDetails.name || authorDetails.personal_name || 'Unknown',
          key: authorKey,
          role: 'primary',
        });
      }
    }
  }

  // Also include authors from search doc (may include contributors)
  if (doc.author_name && doc.author_key) {
    for (let i = 0; i < doc.author_name.length; i++) {
      const authorKey = `/authors/${doc.author_key[i]}`;
      const alreadyListed = candidate.authors.some((a) => a.key === authorKey);

      if (!alreadyListed) {
        candidate.authors.push({
          name: doc.author_name[i],
          key: authorKey,
          role: 'contributor', // Not in the canonical work record
        });
      }
    }
  }

  // Set primary author display name
  const primary = candidate.authors.find((a) => a.role === 'primary');
  candidate.primaryAuthor = primary ? primary.name : (candidate.authors[0]?.name || 'Unknown');
  candidate.author = candidate.primaryAuthor; // Convenience alias

  return candidate;
}

/**
 * Get the cover image URL for a given cover ID.
 *
 * @param {number|null} coverId
 * @param {'S'|'M'|'L'} size — S, M, or L
 * @returns {string|null}
 */
export function getCoverUrl(coverId, size = 'M') {
  if (!coverId) return null;
  return `${COVERS_URL}/b/id/${coverId}-${size}.jpg`;
}
