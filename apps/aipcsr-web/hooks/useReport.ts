import { useState, useEffect, useCallback, useRef } from 'react';
import { isAxiosError } from 'axios';
import { api } from '@/lib/api-client';
import { Report } from '@/types';
import { usePolling } from './usePolling';
import { mapApiError } from '@/lib/error-mapper';

const PAGE_SIZE = 50;

function isCanceled(err: unknown): boolean {
  return isAxiosError(err) && err.code === 'ERR_CANCELED';
}

export function useReport(scanId: string, poll = true) {
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(PAGE_SIZE);
  const requestSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const fetchReport = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeq.current;
    const encodedId = encodeURIComponent(scanId);
    try {
      let combined: Report | null = null;
      for (let skip = 0; skip < loaded.current; skip += 1000) {
        const limit = Math.min(1000, loaded.current - skip);
        const data = await api.get<Report | null>(`/report/${encodedId}?skip=${skip}&limit=${limit}`, controller.signal);
        if (seq !== requestSeq.current) return;
        if (!data) {
          combined = null;
          break;
        }
        combined = combined
          ? { ...data, vulnerabilities: [...(combined.vulnerabilities || []), ...(data.vulnerabilities || [])] }
          : data;
        if ((combined.vulnerabilities?.length || 0) >= (data.pagination?.total ?? data.vulnerabilities_count)) break;
      }
      if (seq !== requestSeq.current) return;
      setReport(combined);
      setError(null);
    } catch (err: unknown) {
      if (isCanceled(err) || seq !== requestSeq.current) return;
      setError(mapApiError(err));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [scanId]);

  useEffect(() => {
    loaded.current = PAGE_SIZE;
    void Promise.resolve().then(() => {
      setReport(null);
      setError(null);
      setLoading(true);
      return fetchReport();
    });
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchReport]);

  const loadMore = async () => {
    if (loadingMore || !report) return;
    setLoadingMore(true);
    const seq = ++requestSeq.current;
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    const skip = report.vulnerabilities?.length || 0;
    try {
      const data = await api.get<Report | null>(
        `/report/${encodeURIComponent(scanId)}?skip=${skip}&limit=${PAGE_SIZE}`,
        controller.signal
      );
      if (seq !== requestSeq.current || !data) return;
      loaded.current = skip + (data.vulnerabilities?.length || 0);
      setReport((prev) => {
        if (!prev) return data;
        const seen = new Set((prev.vulnerabilities || []).map((v) => v.id));
        const extra = (data.vulnerabilities || []).filter((v) => !seen.has(v.id));
        return {
          ...data,
          vulnerabilities: [...(prev.vulnerabilities || []), ...extra],
        };
      });
      setError(null);
    } catch (err: unknown) {
      if (isCanceled(err) || seq !== requestSeq.current) return;
      setError(mapApiError(err));
    } finally {
      if (seq === requestSeq.current) setLoadingMore(false);
    }
  };

  // Stop polling on `200 null` (no report row yet); callers refetch when scan completes.
  const needsUpdates =
    !!report && (report.status === 'pending' || !!report.vulnerabilities?.some((v) => v.patch_status === 'validating'));
  usePolling(fetchReport, 3000, poll && !error && needsUpdates);
  const hasMore = (report?.pagination?.total || 0) > (report?.vulnerabilities?.length || 0);
  return { report, loading, loadingMore, error, refetch: fetchReport, hasMore, loadMore };
}
