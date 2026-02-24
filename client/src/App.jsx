import { useState } from 'react';
import SearchBar from './components/SearchBar.jsx';
import ResultCard from './components/ResultCard.jsx';

const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api`
  : '/api';

export default function App() {
  const [isLoading, setIsLoading]   = useState(false);
  const [results, setResults]       = useState(null);   // null = no search yet
  const [error, setError]           = useState(null);
  const [lastQuery, setLastQuery]   = useState('');
  const [extracted, setExtracted]   = useState(null);

  async function handleSearch(query) {
    if (isLoading) return;

    setIsLoading(true);
    setError(null);
    setResults(null);
    setExtracted(null);
    setLastQuery(query);

    try {
      const res = await fetch(`${API_BASE}/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || `Server error: ${res.status}`);
      }

      setResults(data.results ?? []);
      setExtracted(data.extracted ?? null);
    } catch (err) {
      if (err.name === 'TypeError' && err.message.includes('fetch')) {
        setError('Cannot connect to the server. Make sure the backend is running on port 3001.');
      } else {
        setError(err.message);
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="app">
      {/* Hero header */}
      <header className="hero">
        <p className="hero-eyebrow">Library Discovery</p>
        <h1 className="hero-title">Find <em>That</em> Book</h1>
        <p className="hero-subtitle">
          Describe any book — messy, partial, or vague — and we'll find it.
        </p>
      </header>

      {/* Search */}
      <SearchBar onSearch={handleSearch} isLoading={isLoading} />

      {/* Results area */}
      <main className="container" style={{ flex: 1 }}>
        <div className="divider" />

        {/* Error */}
        {error && (
          <div className="error-banner" role="alert">
            <strong>Something went wrong</strong>
            {error}
          </div>
        )}

        {/* Loading */}
        {isLoading && (
          <div className="state-container" aria-live="polite" aria-busy="true">
            <div className="state-icon">🔍</div>
            <p className="state-title">Searching the stacks…</p>
            <p className="state-message">
              Parsing your query with AI, checking Open Library, ranking candidates.
            </p>
            <div className="loading-dots" aria-hidden="true">
              <div className="loading-dot" />
              <div className="loading-dot" />
              <div className="loading-dot" />
            </div>
          </div>
        )}

        {/* No results */}
        {!isLoading && results !== null && results.length === 0 && (
          <div className="state-container">
            <div className="state-icon">📭</div>
            <p className="state-title">No books found</p>
            <p className="state-message">
              Try a different query — add more details or check the spelling.
            </p>
          </div>
        )}

        {/* Results */}
        {!isLoading && results && results.length > 0 && (
          <>
            <div className="results-header">
              <p className="results-heading">Results for "{lastQuery}"</p>
              <span className="results-count">{results.length} found</span>
            </div>

            {extracted && (
              <p className="results-extracted">
                AI extracted →{' '}
                {extracted.title && <><strong>title:</strong> {extracted.title} </>}
                {extracted.author && <><strong>author:</strong> {extracted.author} </>}
                {extracted.keywords?.length > 0 && (
                  <><strong>keywords:</strong> {extracted.keywords.join(', ')}</>
                )}
              </p>
            )}

            <div className="results-list" role="list">
              {results.map((result, i) => (
                <ResultCard key={result.workKey ?? i} result={result} rank={i + 1} />
              ))}
            </div>
          </>
        )}

        {/* Initial empty state */}
        {!isLoading && results === null && !error && (
          <div className="state-container">
            <div className="state-icon">📚</div>
            <p className="state-title">What book are you thinking of?</p>
            <p className="state-message">
              Type the author, title, or anything you remember — even misspelled or incomplete.
            </p>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="footer">
        Powered by{' '}
        <a href="https://openlibrary.org" target="_blank" rel="noopener noreferrer">
          Open Library
        </a>{' '}
        &amp;{' '}
        <a href="https://ai.google.dev" target="_blank" rel="noopener noreferrer">
          Gemini AI
        </a>
      </footer>
    </div>
  );
}
