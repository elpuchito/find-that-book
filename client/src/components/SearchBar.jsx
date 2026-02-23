const EXAMPLES = [
  'tolkien hobbit illustrated deluxe 1937',
  'mark huckleberry',
  'austen bennet',
  'dickens',
  'twilight meyer',
];

export default function SearchBar({ onSearch, isLoading }) {
  function handleSubmit(e) {
    e.preventDefault();
    const query = e.target.elements.query.value.trim();
    if (query) onSearch(query);
  }

  function handleExample(example) {
    document.getElementById('main-search-input').value = example;
    onSearch(example);
  }

  return (
    <section className="search-section">
      <div className="container">
        <form className="search-form" onSubmit={handleSubmit} role="search">
          <div className="search-input-wrapper">
            <input
              id="main-search-input"
              name="query"
              className="search-input"
              type="text"
              placeholder="e.g. tolkien hobbit, mark huckleberry, austen bennet…"
              aria-label="Search for a book"
              autoComplete="off"
              disabled={isLoading}
            />
            <button
              id="search-submit-btn"
              className="search-button"
              type="submit"
              disabled={isLoading}
              aria-label="Search"
            >
              {isLoading ? 'Searching…' : 'Find Book'}
            </button>
          </div>

          <div className="search-examples" role="list" aria-label="Example queries">
            <span className="example-label">Try:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                className="example-chip"
                role="listitem"
                onClick={() => handleExample(ex)}
                aria-label={`Search for ${ex}`}
              >
                {ex}
              </button>
            ))}
          </div>
        </form>
      </div>
    </section>
  );
}
