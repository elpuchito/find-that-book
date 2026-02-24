/**
 * Matching Service — Implements the matching hierarchy for ranking
 * book candidates against extracted query fields.
 *
 * Hierarchy (strongest → weakest):
 * 1. Exact/normalized title + primary author match
 * 2. Exact/normalized title + contributor-only author
 * 3. Near-match title + author match
 * 4. Author-only fallback → top works by that author
 */

import {
  normalizeText,
  tokenOverlap,
  similarityScore,
  fuzzyContains,
} from '../utils/normalize.js';

/**
 * Match tier constants (lower = better match).
 */
export const MATCH_TIER = {
  EXACT_TITLE_PRIMARY_AUTHOR: 1,
  EXACT_TITLE_CONTRIBUTOR_AUTHOR: 2,
  NEAR_TITLE_AUTHOR: 3,
  EXACT_TITLE_ONLY: 4,
  NEAR_TITLE_ONLY: 5,
  AUTHOR_FALLBACK: 6,
  KEYWORD_MATCH: 7,
};

/**
 * Score a single candidate against the extracted query fields.
 *
 * @param {object} candidate — enriched candidate from openLibraryService
 * @param {{title: string|null, author: string|null, keywords: string[]}} extracted
 * @returns {object} — candidate with added matchTier, matchScore, titleMatchType, authorMatchType
 */
export function scoreCandidate(candidate, extracted) {
  const result = {
    ...candidate,
    matchTier: MATCH_TIER.KEYWORD_MATCH,
    matchScore: 0,
    titleMatchType: null,
    authorMatchType: null,
  };

  const { title: queryTitle, author: queryAuthor } = extracted;

  // --- Title matching ---
  let titleMatch = 'none';
  let titleScore = 0;

  if (queryTitle) {
    const normQuery = normalizeText(queryTitle);
    const normTitle = candidate.normalizedTitle || normalizeText(candidate.title);

    // Check all title variants (main title + alternatives/subtitles)
    const allTitles = [
      normTitle,
      ...((candidate.alternativeTitles || []).map(normalizeText)),
    ];

    for (const nt of allTitles) {
      // Exact match
      if (nt === normQuery) {
        titleMatch = 'exact';
        titleScore = 1.0;
        break;
      }

      // Containment (query is a substring of title or vice versa)
      if (nt.includes(normQuery) || normQuery.includes(nt)) {
        const containmentScore = Math.min(normQuery.length, nt.length) / Math.max(normQuery.length, nt.length);
        if (containmentScore > titleScore) {
          titleMatch = 'contained';
          titleScore = containmentScore * 0.95;
        }
      }

      // Token overlap
      const overlap = tokenOverlap(normQuery, nt);
      if (overlap > 0.6 && overlap > titleScore) {
        titleMatch = 'near';
        titleScore = overlap * 0.9;
      }

      // Levenshtein similarity
      const sim = similarityScore(normQuery, nt);
      if (sim > 0.65 && sim * 0.85 > titleScore) {
        titleMatch = titleMatch === 'none' ? 'near' : titleMatch;
        titleScore = Math.max(titleScore, sim * 0.85);
      }
    }
  }

  result.titleMatchType = titleMatch;

  // --- Author matching ---
  let authorMatch = 'none';
  let authorScore = 0;
  let authorRole = null;

  if (queryAuthor && candidate.authors && candidate.authors.length > 0) {
    const normQueryAuthor = normalizeText(queryAuthor);

    for (const auth of candidate.authors) {
      const normAuthName = normalizeText(auth.name);

      // Exact match
      if (normAuthName === normQueryAuthor) {
        authorMatch = 'exact';
        authorScore = 1.0;
        authorRole = auth.role;
        break;
      }

      // Fuzzy contains (e.g. "tolkien" in "J.R.R. Tolkien")
      if (fuzzyContains(normQueryAuthor, normAuthName)) {
        const fuzScore = 0.9;
        if (fuzScore > authorScore) {
          authorMatch = 'fuzzy';
          authorScore = fuzScore;
          authorRole = auth.role;
        }
      }

      // Token overlap
      const overlap = tokenOverlap(normQueryAuthor, normAuthName);
      if (overlap > 0.4 && overlap * 0.8 > authorScore) {
        authorMatch = 'partial';
        authorScore = overlap * 0.8;
        authorRole = auth.role;
      }
    }
  }

  result.authorMatchType = authorMatch;
  result.authorRole = authorRole;

  // --- Determine match tier ---
  const hasTitle = titleMatch !== 'none';
  const hasAuthor = authorMatch !== 'none';
  const isPrimaryAuthor = authorRole === 'primary';
  const isTitleExact = titleMatch === 'exact' || titleMatch === 'contained';

  if (isTitleExact && hasAuthor && isPrimaryAuthor) {
    result.matchTier = MATCH_TIER.EXACT_TITLE_PRIMARY_AUTHOR;
  } else if (isTitleExact && hasAuthor && !isPrimaryAuthor) {
    result.matchTier = MATCH_TIER.EXACT_TITLE_CONTRIBUTOR_AUTHOR;
  } else if (hasTitle && hasAuthor) {
    result.matchTier = MATCH_TIER.NEAR_TITLE_AUTHOR;
  } else if (isTitleExact) {
    result.matchTier = MATCH_TIER.EXACT_TITLE_ONLY;
  } else if (hasTitle) {
    result.matchTier = MATCH_TIER.NEAR_TITLE_ONLY;
  } else if (hasAuthor) {
    result.matchTier = MATCH_TIER.AUTHOR_FALLBACK;
  }

  // Combined score: weighted by tier
  const tierWeight = 1 - (result.matchTier - 1) * 0.12;
  result.matchScore = (titleScore * 0.6 + authorScore * 0.4) * tierWeight;

  // Bonus for edition count (popularity signal)
  if (candidate.editionCount > 100) {
    result.matchScore += 0.05;
  } else if (candidate.editionCount > 50) {
    result.matchScore += 0.02;
  }

  return result;
}

/**
 * Score and rank a list of candidates.
 * De-duplicate by normalized title + primary author.
 * Return the top N candidates ordered by matchTier (asc) then matchScore (desc).
 *
 * @param {object[]} candidates
 * @param {{title: string|null, author: string|null, keywords: string[]}} extracted
 * @param {number} topN
 * @returns {object[]}
 */
export function rankCandidates(candidates, extracted, topN = 5) {
  // Score all candidates
  const scored = candidates.map((c) => scoreCandidate(c, extracted));

  // De-duplicate: for exact/contained title matches, group by normalized title alone
  // (collapses adaptations like "The Hobbit by Charles Dixon" into the canonical edition)
  // For near/fuzzy matches keep title+author to avoid over-collapsing different books
  const seen = new Map();
  for (const c of scored) {
    const isTitleExact = c.titleMatchType === 'exact' || c.titleMatchType === 'contained';
    const normTitle = c.normalizedTitle || normalizeText(c.title);
    const key = isTitleExact
      ? normTitle   // deduplicate adaptations of same title
      : `${normTitle}||${normalizeText(c.primaryAuthor || '')}`;

    const existing = seen.get(key);
    if (!existing || c.matchTier < existing.matchTier ||
        (c.matchTier === existing.matchTier && c.matchScore > existing.matchScore)) {
      seen.set(key, c);
    }
  }


  const deduped = Array.from(seen.values());

  // Sort: matchTier ascending, then matchScore descending
  deduped.sort((a, b) => {
    if (a.matchTier !== b.matchTier) return a.matchTier - b.matchTier;
    return b.matchScore - a.matchScore;
  });

  return deduped.slice(0, topN);
}
