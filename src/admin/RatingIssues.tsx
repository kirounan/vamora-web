import { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi, dateTime, message } from './api';
import { Notice } from './components';
import './rating-issues.css';

import type { Issue, useRatingIssues } from './useRatingIssues';

type Feed = ReturnType<typeof useRatingIssues>;

export function RatingAlert({ issues, offline }: Feed) {
  const count = issues?.length ?? 0;
  const missing = issues?.reduce((sum, item) => sum + item.missing, 0);
  if (!count && !offline) return null;
  return <div className="rating-alert" role="alert">
    <div>
      {count > 0 && <strong>{count} {count === 1 ? 'match needs' : 'matches need'} attention · {missing} missing ratings</strong>}
      {offline && <p>Rating status unavailable. Reconnecting…</p>}
    </div>
    <Link to="/admin/ratings/issues">Review issues →</Link>
  </div>;
}

export function RatingIssues({ issues, offline, refresh }: Feed) {
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  async function retry(issue: Issue) {
    setBusy(issue.id);
    setError('');
    setResult('');
    try {
      const response = await adminApi<{ status: string }>('/rating-issues/' + issue.id + '/retry', 'POST', {});
      setResult(response.status === 'busy' ? 'Recovery is already running.'
        : response.status === 'recovered' ? 'Ratings restored and achievements checked.'
        : 'This match no longer needs a retry.');
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy('');
      refresh();
    }
  }

  return <section className="rating-issues">
    <h1>Rating recovery</h1>
    {result && <p role="status">{result}</p>}
    {error && <Notice error>{error}</Notice>}
    {!offline && !issues && <p>Checking completed matches…</p>}
    {!offline && issues?.length === 0 && <p>No outstanding rating issues.</p>}
    {issues?.map(issue => <article key={issue.id}>
      <div>
        <small><bdi>{issue.competition}</bdi> · {dateTime(issue.endedAt)}</small>
        <h2><Link to={'/admin/matches/' + issue.id + '/ratings'}><bdi>{issue.home}</bdi> vs <bdi>{issue.away}</bdi></Link></h2>
        <p>{issue.missing} missing · {issue.reason}</p>
        <small>{issue.attempts} {issue.attempts === 1 ? 'attempt' : 'attempts'} · {issue.blocked ? 'Needs manual review'
          : issue.nextRetry && issue.attempts > 0
            ? 'Automatic retry after ' + dateTime(issue.nextRetry) : 'Automatic retry queued'}</small>
      </div>
      {!issue.blocked && <button className="admin-button primary" disabled={!!busy || offline}
        onClick={() => void retry(issue)}>{busy === issue.id ? 'Retrying…' : 'Retry now'}</button>}
    </article>)}
  </section>;
}
