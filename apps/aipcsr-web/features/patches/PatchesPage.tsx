'use client';

import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Vulnerability, PatchStatus } from '../../types';
import { VulnerabilityList } from '../scans/[scanId]/VulnerabilityList';
import { api } from '../../lib/api-client';
import { mapApiError } from '../../lib/error-mapper';
import { ErrorState } from '../../components/ui/ErrorState';
import { usePolling } from '../../hooks/usePolling';
import { cn } from '../../lib/utils';

export function PatchesPage() {
  const [vulnerabilities, setVulnerabilities] = useState<Vulnerability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | PatchStatus>('all');

  const fetchPatches = useCallback(async () => {
    try {
      const all = await api.get<Vulnerability[]>('/report/vulnerabilities/list');
      setVulnerabilities(all.filter((v) => !!v.ai_patch || !!v.patch_error || !!v.pr_url));
      setError(null);
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchPatches);
  }, [fetchPatches]);

  usePolling(fetchPatches, 3000, vulnerabilities.some((v) => v.patch_status === 'validating'));

  const tabs: { value: 'all' | PatchStatus; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: vulnerabilities.length },
    { value: 'pending', label: 'Proposed', count: vulnerabilities.filter((v) => !v.patch_status || v.patch_status === 'pending').length },
    { value: 'validating', label: 'Validating', count: vulnerabilities.filter((v) => v.patch_status === 'validating').length },
    { value: 'pr_opened', label: 'PR opened', count: vulnerabilities.filter((v) => v.patch_status === 'pr_opened').length },
    { value: 'failed', label: 'Failed', count: vulnerabilities.filter((v) => v.patch_status === 'failed').length },
    { value: 'rejected', label: 'Dismissed', count: vulnerabilities.filter((v) => v.patch_status === 'rejected').length },
  ];

  const filtered = vulnerabilities.filter((v) =>
    filter === 'all' ? true : filter === 'pending' ? !v.patch_status || v.patch_status === 'pending' : v.patch_status === filter
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-[22px] font-semibold text-sentinel-text-primary tracking-tight">
          AI patch suggestions
        </h1>
        <p className="text-[13px] text-sentinel-text-secondary">
          Inspect surgical single-file diffs against deterministic findings before opening a draft pull request.
        </p>
      </div>

      <div
        role="note"
        className="flex items-start gap-2.5 px-4 py-3 rounded-lg border border-sentinel-warning/40 bg-sentinel-warning-subtle text-[13px] text-sentinel-text-primary"
      >
        <ShieldAlert className="w-4 h-4 text-sentinel-warning shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
        <p>
          Human security review is required before merging any draft PR. Automated diff and syntax checks do not guarantee security safety.
        </p>
      </div>

      {error && <ErrorState description={error} onRetry={fetchPatches} />}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter suggestions by status">
        {tabs.map((tab) => {
          const active = filter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.value)}
              className={cn(
                'px-3 py-1.5 text-[12px] font-medium rounded-md border transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent',
                active
                  ? 'bg-sentinel-accent-subtle border-sentinel-accent text-sentinel-text-primary'
                  : 'bg-sentinel-panel border-sentinel-border text-sentinel-text-secondary hover:bg-sentinel-elevated hover:text-sentinel-text-primary'
              )}
            >
              {tab.label}
              <span className="ml-1.5 font-mono tabular-nums text-[11px] text-sentinel-text-tertiary">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-16 bg-sentinel-panel border border-sentinel-border rounded-lg" />
          <div className="h-16 bg-sentinel-panel border border-sentinel-border rounded-lg" />
        </div>
      ) : vulnerabilities.length === 0 ? (
        <div className="p-8 rounded-lg border border-sentinel-border bg-sentinel-panel text-center space-y-1.5">
          <p className="text-[14px] font-medium text-sentinel-text-primary">No AI patch suggestions yet</p>
          <p className="text-[13px] text-sentinel-text-secondary">
            Complete a scan with an AI provider configured to review suggested diffs and open draft pull requests.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-6 rounded-lg border border-sentinel-border bg-sentinel-panel text-[13px] text-sentinel-text-secondary flex flex-wrap items-center justify-between gap-3">
          <span>No {tabs.find((t) => t.value === filter)?.label.toLowerCase()} patch suggestions.</span>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="text-[12px] font-medium text-sentinel-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent rounded"
          >
            Show all
          </button>
        </div>
      ) : (
        <VulnerabilityList
          key={filter}
          vulnerabilities={filtered}
          onChange={fetchPatches}
          defaultExpandFirst
        />
      )}
    </div>
  );
}
