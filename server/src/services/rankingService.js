/**
 * Ranking Service — Orchestrates AI-powered re-ranking and explanation generation
 * for the final ordered list of book candidates.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';

function createModel(apiKey) {
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
}

/**
 * Generate explanations for ALL candidates in a SINGLE Gemini call,
 * then return the final ranked list.
 *
 * @param {object[]} rankedCandidates
 * @param {{title, author, keywords}} extracted
 * @param {string} apiKey
 * @returns {Promise<object[]>}
 */
export async function generateRankedResults(rankedCandidates, extracted, apiKey) {
  // Build a compact representation of each candidate for the batch prompt
  const candidateSummaries = rankedCandidates.map((c, i) => ({
    index: i + 1,
    title: c.title,
    primaryAuthor: c.primaryAuthor || c.author,
    firstPublishYear: c.firstPublishYear,
    authorRole: c.authorRole || 'primary',
    titleMatchType: c.titleMatchType,
    authorMatchType: c.authorMatchType,
  }));

  const prompt = `You are a library assistant. For each book candidate below, write ONE concise sentence explaining why it matches the search query. Be specific — mention title match, author match, or contributor role as relevant. If an author is a contributor (illustrator, editor, adaptor) not the primary author, mention it.

Search query fields: ${JSON.stringify(extracted)}

Candidates:
${candidateSummaries.map((c) => `${c.index}. "${c.title}" by ${c.primaryAuthor} (${c.firstPublishYear ?? 'unknown year'}, author role: ${c.authorRole})`).join('\n')}

Return a JSON array with ${rankedCandidates.length} strings, one per candidate, in the same order.
Example format: ["Explanation for #1.", "Explanation for #2.", ...]
Return ONLY the JSON array, no markdown, no extra text.`;

  let explanations = [];

  try {
    const model = createModel(apiKey);
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim()
      .replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();

    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      explanations = parsed;
    }
  } catch (err) {
    console.warn('Batch explanation failed, using fallbacks:', err.message);
  }

  return rankedCandidates.map((candidate, i) => ({
    title: candidate.title,
    author: candidate.primaryAuthor || candidate.author || 'Unknown',
    firstPublishYear: candidate.firstPublishYear,
    openLibraryUrl: candidate.openLibraryUrl,
    workKey: candidate.workKey,
    coverUrl: candidate.coverUrl,
    explanation: explanations[i] || buildFallbackExplanation(candidate, extracted),
    matchTier: candidate.matchTier,
    authors: (candidate.authors || []).map((a) => ({ name: a.name, role: a.role })),
  }));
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
