/**
 * Ranking Service — Orchestrates AI-powered re-ranking and explanation generation
 * for the final ordered list of book candidates.
 */

import { generateExplanation } from './aiService.js';

/**
 * Generate explanations for each candidate and return the final ranked list.
 *
 * @param {object[]} rankedCandidates — already scored/sorted by matchingService
 * @param {{title: string|null, author: string|null, keywords: string[]}} extracted
 * @param {string} apiKey — Gemini API key
 * @returns {Promise<object[]>} — candidates with explanations
 */
export async function generateRankedResults(rankedCandidates, extracted, apiKey) {
  const results = [];

  for (const candidate of rankedCandidates) {
    let explanation;

    try {
      explanation = await generateExplanation(candidate, extracted, apiKey);
    } catch {
      explanation = buildFallbackExplanation(candidate, extracted);
    }

    results.push({
      title: candidate.title,
      author: candidate.primaryAuthor || candidate.author || 'Unknown',
      firstPublishYear: candidate.firstPublishYear,
      openLibraryUrl: candidate.openLibraryUrl,
      workKey: candidate.workKey,
      coverUrl: candidate.coverUrl,
      explanation,
      matchTier: candidate.matchTier,
      authors: (candidate.authors || []).map((a) => ({
        name: a.name,
        role: a.role,
      })),
    });
  }

  return results;
}

/**
 * Build a deterministic fallback explanation when AI is unavailable.
 *
 * @param {object} candidate
 * @param {{title: string|null, author: string|null, keywords: string[]}} extracted
 * @returns {string}
 */
function buildFallbackExplanation(candidate, extracted) {
  const parts = [];

  // Title match info
  if (candidate.titleMatchType === 'exact') {
    parts.push('Exact title match');
  } else if (candidate.titleMatchType === 'contained') {
    parts.push('Title contains search term');
  } else if (candidate.titleMatchType === 'near') {
    parts.push('Near title match');
  }

  // Author info
  if (candidate.authorMatchType && candidate.authorMatchType !== 'none') {
    const primary = candidate.authors?.find((a) => a.role === 'primary');
    const contributor = candidate.authors?.find((a) => a.role === 'contributor');

    if (primary && candidate.authorRole === 'primary') {
      parts.push(`${primary.name} is the primary author`);
    } else if (contributor && candidate.authorRole === 'contributor') {
      parts.push(`${contributor.name} listed as contributor`);
    } else if (candidate.primaryAuthor) {
      parts.push(`by ${candidate.primaryAuthor}`);
    }
  }

  // Publish year
  if (candidate.firstPublishYear) {
    parts.push(`first published ${candidate.firstPublishYear}`);
  }

  return parts.length > 0 ? `${parts.join('; ')}.` : 'Potential match based on search terms.';
}
