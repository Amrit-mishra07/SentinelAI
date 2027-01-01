import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { isAxiosError } from 'axios';
import { usePolling } from '@/hooks/usePolling';
import { api } from '@/lib/api-client';
import { Scan } from '@/types';
import { POLLING_INTERVAL } from '@/lib/constants';
import { mapApiError } from '@/lib/error-mapper';

export function useScanDetail(id: string) {
  const [scan, setScan] = useState<Scan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const fetchScan = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeq.current;
    try {
      const data = await api.get<Scan>(`/scan/${encodeURIComponent(id)}`, controller.signal);
      if (seq !== requestSeq.current) return;
      setScan(data);
      setError(null);
    } catch (err: unknown) {
      if ((isAxiosError(err) && err.code === 'ERR_CANCELED') || seq !== requestSeq.current) return;
      setError(mapApiError(err));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setScan(null);
      setError(null);
      setLoading(true);
      return fetchScan();
    });
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchScan]);

  const isActive = useMemo(() => !!scan && (scan.status === 'pending' || scan.status === 'scanning'), [scan]);
  usePolling(fetchScan, POLLING_INTERVAL, isActive);

  return { scan, loading, error, refetch: fetchScan };
}
