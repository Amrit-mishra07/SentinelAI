'use client';

import { useRouter } from 'next/navigation';
import React, { useState, useMemo, useEffect } from 'react';
import { ScanStatus, Scan } from '../../types';
import { ErrorState } from '../../components/ui/ErrorState';
import { mapApiError } from '../../lib/error-mapper';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { NewScanModal } from './NewScanModal';
import { formatRelative, formatDuration, formatCommitHash } from '../../lib/formatters';
import { usePolling } from '../../hooks/usePolling';
import { apiClient } from '../../lib/api-client';
import { Plus, SearchX, GitBranch, FolderGit2 } from 'lucide-react';
import { cn } from '../../lib/utils';

type Tab = 'all' | ScanStatus;

export const ScansPage: React.FC = () => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [scans, setScans] = useState<Scan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchScans = async () => {
    try {
      const response = await apiClient.get('/scan/list');
      setScans(response.data);
      setError(null);
    } catch (err) {
      setError(mapApiError(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(fetchScans);
  }, []);

  const filteredScans = useMemo(() => {
    if (activeTab === 'all') return scans;
    return scans.filter((s) => s.status === activeTab);
  }, [scans, activeTab]);

  const counts = useMemo(
    () => ({
      all: scans.length,
      pending: scans.filter((s) => s.status === 'pending').length,
      scanning: scans.filter((s) => s.status === 'scanning').length,
      completed: scans.filter((s) => s.status === 'completed').length,
      failed: scans.filter((s) => s.status === 'failed').length,
    }),
    [scans]
  );

  const hasActiveScans = scans.some((s) => s.status === 'pending' || s.status === 'scanning');

  usePolling(async () => {
    await fetchScans();
  }, 5000, hasActiveScans);

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'scanning', label: 'Scanning', count: counts.scanning },
    { id: 'completed', label: 'Completed', count: counts.completed },
    { id: 'failed', label: 'Failed', count: counts.failed },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div
          className="flex items-center gap-1 border-b border-sentinel-border-muted w-full sm:w-auto overflow-x-auto"
          role="tablist"
          aria-label="Filter scans by status"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'relative px-3.5 py-2 text-[13px] font-medium transition-colors duration-100 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent rounded-t-md',
                  active
                    ? 'text-sentinel-text-primary'
                    : 'text-sentinel-text-secondary hover:text-sentinel-text-primary hover:bg-sentinel-elevated'
                )}
              >
                {tab.label}
                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-sentinel-elevated text-[11px] font-mono tabular-nums text-sentinel-text-secondary">
                  {tab.count}
                </span>
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-sentinel-accent" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <Button
          onClick={() => setIsModalOpen(true)}
          leftIcon={<Plus className="w-3.5 h-3.5" />}
        >
          New scan
        </Button>
      </div>

      <div className="bg-sentinel-panel border border-sentinel-border rounded-lg overflow-hidden">
        {error ? (
          <ErrorState description={error} onRetry={fetchScans} />
        ) : isLoading ? (
          <div className="p-4 space-y-2">
            <div className="h-9 bg-sentinel-elevated rounded" />
            <div className="h-12 bg-sentinel-elevated rounded" />
            <div className="h-12 bg-sentinel-elevated rounded" />
          </div>
        ) : filteredScans.length === 0 ? (
          <EmptyState
            icon={<SearchX className="w-10 h-10 text-sentinel-text-tertiary" strokeWidth={1.5} />}
            title="No scans found"
            description={
              activeTab !== 'all'
                ? `No ${activeTab} scans match the active filter.`
                : 'Start a scan on a connected repository to inspect findings.'
            }
            action={
              activeTab !== 'all'
                ? { label: 'Reset filters', onClick: () => setActiveTab('all'), variant: 'secondary' }
                : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Security scans table">
            <table className="w-full text-left whitespace-nowrap border-collapse">
              <caption className="sr-only">Repository security scans</caption>
              <thead>
                <tr className="border-b border-sentinel-border-muted text-[11px] uppercase tracking-wider font-medium text-sentinel-text-secondary bg-sentinel-inset">
                  <th scope="col" className="hidden xl:table-cell px-5 py-3">ID</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Repository</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Branch / Hash</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Status</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Vulns / Risk</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Started</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5">Duration</th>
                  <th scope="col" className="px-2.5 py-3 xl:px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sentinel-border-muted">
                {filteredScans.map((scan) => (
                  <tr
                    key={scan.id}
                    className="hover:bg-sentinel-elevated transition-colors duration-100"
                  >
                    <td className="hidden xl:table-cell px-5 py-3">
                      <span className="font-mono text-[12px] text-sentinel-text-secondary">
                        #{scan.id.substring(0, 6)}
                      </span>
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 font-mono text-[12px] text-sentinel-text-primary">
                      <div className="flex flex-col">
                        <span className="inline-flex items-center max-w-[160px] xl:max-w-[190px]" title={scan.repository_name}>
                          <FolderGit2 className="w-3.5 h-3.5 mr-2 shrink-0 text-sentinel-text-tertiary" strokeWidth={1.75} aria-hidden="true" />
                          <span className="truncate">{scan.repository_name}</span>
                        </span>
                        <span className="xl:hidden text-[11px] font-mono text-sentinel-text-tertiary mt-0.5 ml-5">
                          #{scan.id.substring(0, 6)}
                        </span>
                      </div>
                    </td>
                    <td className="px-2.5 py-3 xl:px-5">
                      <div className="flex flex-col">
                        <span className="text-[12px] font-mono text-sentinel-text-primary inline-flex items-center gap-1.5">
                          <GitBranch className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                          {scan.branch}
                        </span>
                        {scan.commit_hash && (
                          <span className="text-[11px] font-mono text-sentinel-text-tertiary mt-0.5 ml-[18px]">
                            {formatCommitHash(scan.commit_hash)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 xl:px-5">
                      <Badge variant={scan.status} pulse={scan.status === 'scanning'} />
                    </td>
                    <td className="px-2.5 py-3 xl:px-5">
                      {scan.status === 'completed' ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-medium tabular-nums text-sentinel-text-primary">
                            {scan.vulnerabilities_count}
                          </span>
                          {scan.severity ? <Badge variant={scan.severity} size="sm" /> : <Badge variant="clean" size="sm" />}
                        </div>
                      ) : (
                        <span className="text-sentinel-text-tertiary text-[12px]">—</span>
                      )}
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 text-[12px] text-sentinel-text-secondary tabular-nums">
                      {scan.started_at ? formatRelative(scan.started_at) : '—'}
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 text-[12px] text-sentinel-text-secondary font-mono tabular-nums">
                      {formatDuration(scan.started_at || '', scan.completed_at)}
                    </td>
                    <td className="px-2.5 py-3 xl:px-5 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => router.push(`/scans/${scan.id}`)}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <NewScanModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          fetchScans();
        }}
      />
    </div>
  );
};
