# Find That Book

A library discovery tool that accepts messy, plain-text queries and finds the most likely book using **AI-powered extraction** + **Open Library** search.

> _"tolkien hobbit illustrated deluxe 1937"_ → **The Hobbit** by J.R.R. Tolkien  
> _"mark huckleberry"_ → **Adventures of Huckleberry Finn** by Mark Twain  
> _"austen bennet"_ → **Pride and Prejudice** by Jane Austen

---

## Stack

| Layer     | Technology                                               |
| --------- | -------------------------------------------------------- |
| Backend   | Node.js 20 + Express                                     |
| AI        | Gemini (`gemini-3-flash-preview`)                        |
| Book Data | [Open Library API](https://openlibrary.org/dev/docs/api) |
| Frontend  | Vite + React 19                                          |
| Testing   | Vitest + Supertest                                       |

---

## Setup & Running

### 1. Clone and install

```bash
git clone <your-repo-url>
cd find-that-book

# Install server dependencies
cd server && npm install
cd ../client && npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env and set your Gemini API key
```

Get a free Gemini API key at [ai.google.dev](https://ai.google.dev/gemini-api/docs/api-key).

```
GEMINI_API_KEY=your-key-here
PORT=3001
```

### 3. Run

In two terminal windows:

```bash
# Terminal 1 — Backend
cd server && npm run dev

# Terminal 2 — Frontend
cd client && npm run dev
```

Open **http://localhost:5173**

### 4. Run tests

```bash
cd server
TMPDIR=$PWD/.tmp ./node_modules/.bin/vitest run
```

---

## Architecture

```
find-that-book/
├── server/
│   ├── src/
│   │   ├── index.js              # Express entry point
│   │   ├── routes/search.js      # POST /api/search
│   │   └── services/
│   │       ├── aiService.js      # Gemini AI extraction + explanations
│   │       ├── openLibraryService.js   # Open Library search + enrichment
│   │       ├── matchingService.js      # 7-tier matching hierarchy
│   │       └── rankingService.js       # Final ranking + fallback explanations
│   └── utils/
│       └── normalize.js          # Text normalization utilities
└── client/
    └── src/
        ├── App.jsx               # Root component + state machine
        └── components/
            ├── SearchBar.jsx     # Input + example chips
            └── ResultCard.jsx    # Book card with cover, explanation, link
```

### Request Pipeline

```
User query
    ↓
POST /api/search
    ↓
[1] Gemini: extract {title?, author?, keywords[]} from messy blob
    ↓
[2] Open Library /search.json — multi-strategy (title+author, title-only, author-only, combined)
    ↓
[3] Enrich top 15 candidates — fetch /works/{id}.json + /authors/{id}.json
    ↓
[4] Score & rank (7-tier matching hierarchy, de-duplicate by title+author)
    ↓
[5] Gemini: generate "why it matched" explanation per candidate
    ↓
JSON response: top 5 ordered candidates
```

---

## Matching Hierarchy

| Tier | Condition                                  | Signal Strength |
| ---- | ------------------------------------------ | --------------- |
| 1    | Exact/contained title + **primary** author | Strongest       |
| 2    | Exact/contained title + contributor author | High            |
| 3    | Near-match title + author                  | Medium          |
| 4    | Exact title only                           | Medium          |
| 5    | Near-match title only                      | Low             |
| 6    | Author-only fallback                       | Low             |
| 7    | Keyword match                              | Weakest         |

**Primary vs. contributor distinction**: Work records from `/works/{id}.json` yield the canonical primary authors. Authors appearing only in search docs (not the work record) are flagged as contributors (illustrators, editors, adaptors) and ranked lower.

---

## Design Decisions

- **Gemini over other models**: Free tier available, strong instruction-following, native JSON output support. Documented per assessment requirement.
- **Multi-strategy search**: Running title+author, title-only, author-only, and combined queries maximizes recall before ranking, rather than guessing the single best query upfront.
- **`gemini-3-flash-preview` for explanations**: A second AI pass generates short, grounded explanations citing concrete fields (title match type, author role), rather than generic text.
- **Fallback chain**: If Gemini fails — network error, quota, bad JSON — the system falls back to heuristic extraction, then deterministic explanations. The API never crashes.
- **No numeric confidence scores**: The tier + match score is used internally for ordering, but only a human-readable "match type" label is surfaced to the UI.

---

## Testing Strategy

60 tests across 5 test files — all mocked, no real API calls during testing.

| File                         | Coverage                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| `normalize.test.js`          | 24 tests: diacritics, punctuation, Levenshtein, token overlap, fuzzy contains       |
| `aiService.test.js`          | 9 tests: JSON parsing, markdown fences, fallback heuristics, explanation generation |
| `openLibraryService.test.js` | 10 tests: search dedup, work/author fetching, enrichment, cover URLs                |
| `matchingService.test.js`    | 10 tests: all 7 tiers, de-duplication, ranking, subtitle matching, popularity bonus |
| `search.integration.test.js` | 7 tests: validation, empty results, full happy path, AI fallback, missing API key   |

---

## API Reference

### `POST /api/search`

**Request**

```json
{ "query": "tolkien hobbit illustrated deluxe 1937" }
```

**Response**

```json
{
  "query": "tolkien hobbit illustrated deluxe 1937",
  "extracted": {
    "title": "The Hobbit",
    "author": "J.R.R. Tolkien",
    "keywords": ["illustrated", "deluxe", "1937"]
  },
  "results": [
    {
      "title": "The Hobbit",
      "author": "J.R.R. Tolkien",
      "firstPublishYear": 1937,
      "openLibraryUrl": "https://openlibrary.org/works/OL1W",
      "coverUrl": "https://covers.openlibrary.org/b/id/12345-M.jpg",
      "explanation": "Exact title match; Tolkien is primary author; Dixon listed as adaptor.",
      "matchTier": 1,
      "authors": [
        { "name": "J.R.R. Tolkien", "role": "primary" },
        { "name": "Charles Dixon", "role": "contributor" }
      ]
    }
  ]
}
```

---

## Future Improvements

Given more time I would:

1. **Caching layer** — Redis/in-memory cache for Open Library responses (rate limit-friendly, faster repeat queries)
2. **Streaming responses** — Stream results as each candidate is enriched rather than waiting for all 5
3. **User corrections** — "Not this book" feedback button to re-rank / exclude a result
4. **More metadata** — Subject/genre tags, Goodreads rating via ISBNs, Wikipedia summaries
5. **Better subtitle handling** — Index "The Hobbit, or There and Back Again" as two searchable titles
6. **Query type detection** — Distinguish ISBN, OLID, and free-text queries upfront before hitting Gemini
7. **E2E tests** — Playwright tests for the full browser flow
8. **Deployment** — Docker Compose (server + Nginx for client), deployed to Railway/Render
