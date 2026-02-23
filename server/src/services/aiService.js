/**
 * AI Service — Extracts structured book search fields from messy text blobs
 * using Google Gemini (gemini-3-flash-preview).
 */

import { GoogleGenerativeAI } from '@google/generative-ai';

const EXTRACTION_PROMPT = `You are a library search assistant. Given a messy, plain-text query from a reader, extract structured search fields.

The query may contain:
- Just an author name (e.g. "dickens")
- Just a book title (e.g. "tale two cities")
- Both author and title with extra noise (e.g. "tolkien hobbit illustrated deluxe 1937")
- Partial or ambiguous names (e.g. "mark huckleberry", "austen bennet")
- Character names instead of titles (e.g. "bennet" for Pride and Prejudice)

Your job is to produce a JSON object with these fields:
- "title": the most likely book title (string or null if not identifiable)
- "author": the most likely author name (string or null if not identifiable)
- "keywords": an array of additional keywords/tokens that might help the search (can be empty)

Rules:
- Be generous in your interpretation — try to identify both title and author when possible
- For character names, infer the likely book title
- For partial names, expand to the most likely full name
- Keep the extracted fields clean and normalized (proper casing, full names when possible)
- Return ONLY valid JSON, no markdown, no explanation

Examples:
Query: "tolkien hobbit illustrated deluxe 1937"
Output: {"title": "The Hobbit", "author": "J.R.R. Tolkien", "keywords": ["illustrated", "deluxe", "1937"]}

Query: "mark huckleberry"
Output: {"title": "Adventures of Huckleberry Finn", "author": "Mark Twain", "keywords": []}

Query: "dickens"
Output: {"title": null, "author": "Charles Dickens", "keywords": []}

Query: "austen bennet"
Output: {"title": "Pride and Prejudice", "author": "Jane Austen", "keywords": ["bennet"]}

Query: "tale two cities"
Output: {"title": "A Tale of Two Cities", "author": "Charles Dickens", "keywords": []}
`;

/**
 * Create a Gemini client using the provided API key.
 *
 * @param {string} apiKey
 * @returns {import('@google/generative-ai').GenerativeModel}
 */
function createModel(apiKey) {
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({ model: 'gemini-3-flash-preview' });
}

/**
 * Extract structured search fields from a messy query blob.
 *
 * @param {string} query — the raw, messy user input
 * @param {string} apiKey — Gemini API key
 * @returns {Promise<{title: string|null, author: string|null, keywords: string[]}>}
 */
export async function extractQueryFields(query, apiKey) {
  if (!query || !query.trim()) {
    return { title: null, author: null, keywords: [] };
  }

  const model = createModel(apiKey);

  const result = await model.generateContent([
    EXTRACTION_PROMPT,
    `Query: "${query.trim()}"`,
  ]);

  const responseText = result.response.text().trim();

  // Strip markdown code fences if present
  const cleaned = responseText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    return {
      title: parsed.title || null,
      author: parsed.author || null,
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    };
  } catch {
    // If JSON parsing fails, try to extract fields heuristically from the query
    console.warn('AI response was not valid JSON, falling back to raw query:', cleaned);
    return fallbackExtraction(query);
  }
}

/**
 * Simple heuristic fallback when AI extraction fails.
 * Splits tokens and tries to guess title vs author.
 *
 * @param {string} query
 * @returns {{title: string|null, author: string|null, keywords: string[]}}
 */
function fallbackExtraction(query) {
  const tokens = query.trim().split(/\s+/);

  if (tokens.length === 1) {
    // Single token — could be author or title, return as both possibilities
    return {
      title: tokens[0],
      author: tokens[0],
      keywords: [],
    };
  }

  // Multiple tokens — return as keywords and let the search figure it out
  return {
    title: query.trim(),
    author: null,
    keywords: tokens,
  };
}

/**
 * Generate a short "why it matched" explanation for a candidate.
 *
 * @param {object} candidate — book candidate with title, author, etc.
 * @param {object} extracted — the extracted query fields
 * @param {string} apiKey — Gemini API key
 * @returns {Promise<string>}
 */
export async function generateExplanation(candidate, extracted, apiKey) {
  const model = createModel(apiKey);

  const prompt = `You are a library assistant. Given a search query and a book candidate, write a ONE-SENTENCE explanation of why this book matches the query. Be specific and cite concrete fields (title match, author match, etc.).

If the author listed is a contributor (illustrator, editor, adaptor) rather than the primary author, mention this distinction.

Search query fields: ${JSON.stringify(extracted)}
Book candidate: ${JSON.stringify({
    title: candidate.title,
    author: candidate.author,
    firstPublishYear: candidate.firstPublishYear,
    authorRole: candidate.authorRole || 'primary author',
  })}

Write ONLY the explanation sentence, nothing else.`;

  try {
    const result = await model.generateContent(prompt);
    return result.response.text().trim();
  } catch {
    // Fallback explanation
    const parts = [];
    if (candidate.titleMatchType) parts.push(`${candidate.titleMatchType} title match`);
    if (candidate.author) parts.push(`by ${candidate.author}`);
    return parts.length > 0
      ? `${parts.join('; ')}.`
      : 'Potential match based on search terms.';
  }
}
