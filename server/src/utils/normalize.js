/**
 * Text normalization utilities for Find That Book.
 *
 * Provides helpers to clean, normalize, and compare messy text blobs
 * against canonical book/author data from Open Library.
 */

/**
 * Normalize a text string for comparison:
 *  - Lowercase
 *  - Strip diacritics / accents
 *  - Remove punctuation (except spaces)
 *  - Collapse multiple spaces
 *  - Trim
 *
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  if (!text) return '';

  return text
    .toLowerCase()
    .normalize('NFD')                       // decompose diacritics
    .replace(/[\u0300-\u036f]/g, '')        // strip combining marks
    .replace(/[^\w\s]/g, ' ')              // punctuation → space
    .replace(/\s+/g, ' ')                  // collapse whitespace
    .trim();
}

/**
 * Tokenize a normalized string into a set of unique words.
 *
 * @param {string} text — should already be normalized
 * @returns {Set<string>}
 */
export function tokenize(text) {
  if (!text) return new Set();
  return new Set(text.split(/\s+/).filter(Boolean));
}

/**
 * Compute a token-overlap score between two strings (Jaccard-like).
 * Returns a value between 0 (no overlap) and 1 (identical token sets).
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function tokenOverlap(a, b) {
  const tokensA = tokenize(normalizeText(a));
  const tokensB = tokenize(normalizeText(b));

  if (tokensA.size === 0 && tokensB.size === 0) return 1;
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }

  const union = new Set([...tokensA, ...tokensB]).size;
  return intersection / union;
}

/**
 * Levenshtein edit-distance between two strings.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshteinDistance(a, b) {
  const na = normalizeText(a);
  const nb = normalizeText(b);

  if (na === nb) return 0;
  if (na.length === 0) return nb.length;
  if (nb.length === 0) return na.length;

  const matrix = [];

  for (let i = 0; i <= nb.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= na.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= nb.length; i++) {
    for (let j = 1; j <= na.length; j++) {
      const cost = nb[i - 1] === na[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,       // deletion
        matrix[i][j - 1] + 1,       // insertion
        matrix[i - 1][j - 1] + cost, // substitution
      );
    }
  }

  return matrix[nb.length][na.length];
}

/**
 * Normalized similarity score based on Levenshtein distance.
 * Returns a value between 0 (completely different) and 1 (identical).
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function similarityScore(a, b) {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1;
  return 1 - levenshteinDistance(a, b) / maxLen;
}

/**
 * Check whether `query` is a fuzzy substring of `target`.
 * Useful for partial name matching (e.g. "tolkien" in "J.R.R. Tolkien").
 *
 * @param {string} query
 * @param {string} target
 * @returns {boolean}
 */
export function fuzzyContains(query, target) {
  const nq = normalizeText(query);
  const nt = normalizeText(target);
  if (!nq) return true;
  if (!nt) return false;

  // Direct substring
  if (nt.includes(nq)) return true;

  // Token-level: every query token must appear as a significant substring
  // of some target token (at least 70% length overlap to avoid false positives)
  const queryTokens = tokenize(nq);
  const targetTokens = tokenize(nt);

  for (const qt of queryTokens) {
    let found = false;
    for (const tt of targetTokens) {
      if (tt.includes(qt) || qt.includes(tt)) {
        // Verify the overlap is significant — short coincidental substrings don't count
        const shorter = Math.min(qt.length, tt.length);
        const longer = Math.max(qt.length, tt.length);
        if (shorter / longer >= 0.7) {
          found = true;
          break;
        }
      }
    }
    if (!found) return false;
  }

  return true;
}
