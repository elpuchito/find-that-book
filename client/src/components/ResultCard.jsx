const TIER_LABELS = {
  1: 'Exact match',
  2: 'Contributor match',
  3: 'Near match',
  4: 'Title match',
  5: 'Partial match',
  6: 'Author match',
  7: 'Keyword match',
};

export default function ResultCard({ result, rank }) {
  const { title, author, firstPublishYear, openLibraryUrl, coverUrl, explanation, matchTier, authors } = result;

  const primaryAuthors = authors?.filter((a) => a.role === 'primary') ?? [];
  const contributors  = authors?.filter((a) => a.role === 'contributor') ?? [];

  return (
    <article className="result-card" aria-label={`Result ${rank}: ${title}`}>
      {/* Cover image */}
      <div className="cover-wrapper">
        {coverUrl ? (
          <img
            className="cover-img"
            src={coverUrl}
            alt={`Cover of ${title}`}
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
              e.currentTarget.nextSibling.style.display = 'flex';
            }}
          />
        ) : null}
        <div className="cover-placeholder" style={{ display: coverUrl ? 'none' : 'flex' }}>
          📖
        </div>
      </div>

      {/* Body */}
      <div className="card-body">
        <div className="card-rank">
          #{rank} · {TIER_LABELS[matchTier] ?? 'Match'}
        </div>

        <h2 className="card-title" title={title}>{title}</h2>

        <p className="card-author">
          {primaryAuthors.length > 0
            ? primaryAuthors.map((a) => a.name).join(', ')
            : (author ?? 'Unknown Author')}
          {contributors.length > 0 && (
            <span className="contributor-pill">
              +{contributors.length} contributor{contributors.length > 1 ? 's' : ''}
            </span>
          )}
        </p>

        <div className="card-meta">
          {firstPublishYear && (
            <>
              <span>First published {firstPublishYear}</span>
              <span className="card-meta-sep">·</span>
            </>
          )}
          <a
            id={`result-link-${rank}`}
            className="card-link"
            href={openLibraryUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`View ${title} on Open Library`}
          >
            Open Library ↗
          </a>
        </div>

        {explanation && (
          <blockquote className="card-explanation">
            {explanation}
          </blockquote>
        )}
      </div>
    </article>
  );
}
