import { useEffect, useState } from 'react';
import { adminApi } from './api';

export interface Issue {
  id: string;
  competition: string;
  home: string;
  away: string;
  endedAt: string;
  missing: number;
  attempts: number;
  reason: string;
  nextRetry: string | null;
  blocked: boolean;
}

export function useRatingIssues(session: string | null) {
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [revision, setRevision] = useState(0);


  useEffect(() => {
    if (!session) return;
    let active = true;
    let timer: number;
    async function load() {
      try {
        const result = await adminApi<Issue[]>('/rating-issues');
        if (!active) return;
        if (!Array.isArray(result)) throw new Error('Invalid rating status');
        setIssues(result);
        setOffline(false);
      } catch {
        if (active) setOffline(true);
      } finally {
        if (active) timer = window.setTimeout(load, 30000);
      }
    }
    void load();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [session, revision]);

  return { issues, offline, refresh: () => setRevision(value => value + 1) };
}
