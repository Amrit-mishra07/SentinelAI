'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowRight, AlertTriangle } from 'lucide-react';
import { MetricCard } from './MetricCard';
import { RecentScansTable } from './RecentScansTable';
import { RepositoryHealthList } from './RepositoryHealthList';
import { AIActivityFeed } from './AIActivityFeed';
import { Badge } from '../../components/ui/Badge';
import { SEVERITY_COLORS } from '../../lib/constants';
import { apiClient } from '../../lib/api-client';
import { ErrorState } from '../../components/ui/ErrorState';
import { mapApiError } from '../../lib/error-mapper';
import { getAutomatedCheck, getBoundaryTag } from '../../lib/finding-meta';
import { Scan, Repository, DashboardMetrics, Vulnerability } from '../../types';

const SeverityBars = dynamic(
  () => import('../../components/charts/SeverityBars').then((mod) => mod.SeverityBars),
  { ssr: false, loading: () => <div className="bg-sentinel-elevated w-full h-[180px] rounded" /> }
);
const DonutChart = dynamic(
  () => import('../../components/charts/DonutChart').then((mod) => mod.DonutChart),
  { ssr: false, loading: () => <div className="w-[160px] h-[160px] rounded-full border-[14px] border-sentinel-elevated" /> }
);
const ScanTimeline = dynamic(
  () => import('../../components/charts/ScanTimeline').then((mod) => mod.ScanTimeline),
  { ssr: false, loading: () => <div className="bg-sentinel-elevated w-full h-[140px] rounded" /> }
);

export const DashboardPage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [scans, setScans] = useState<Scan[]>([]);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [dashboardData, setDashboardData] = useState<DashboardMetrics | null>(null);
  const [allVulnerabilities, setAllVulnerabilities] = useState<Vulnerability[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [partialError, setPartialError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    const results = await Promise.allSettled([
      apiClient.get<Scan[]>('/scan/list'),
      apiClient.get<Repository[]>('/repository/list'),
      apiClient.get<DashboardMetrics>('/dashboard/metrics'),
      apiClient.get<Vulnerability[]>('/report/vulnerabilities/list'),
    ]);
    const labels = ['scans', 'repositories', 'metrics', 'findings'];
    const failed: string[] = [];

    if (results[0].status === 'fulfilled') setScans(results[0].value.data);
    else failed.push(labels[0]);
    if (results[1].status === 'fulfilled') setRepositories(results[1].value.data);
    else failed.push(labels[1]);
    if (results[2].status === 'fulfilled') setDashboardData(results[2].value.data);
    else failed.push(labels[2]);
    if (results[3].status === 'fulfilled') setAllVulnerabilities(results[3].value.data);
    else failed.push(labels[3]);

    if (failed.length === results.length) {
      const firstErr = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      setError(mapApiError(firstErr?.reason));
      setPartialError(null);
    } else {
      setError(null);
      setPartialError(failed.length ? `Could not load ${failed.join(', ')}. Showing available data.` : null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchData);
  }, [fetchData]);

  const metrics = dashboardData?.metrics || {
    total_vulnerabilities: 0,
    critical_count: 0,
    scans_today: 0,
    patched_percentage: 0,
  };

  const severityDistribution = dashboardData?.severity_distribution || {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  const timeline = (dashboardData?.timeline || []).map((day) => ({
    ...day,
    severity: day.severity ?? null,
  }));

  const severityRank: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
  const needsReview = allVulnerabilities
    .filter((v) => v.patch_status !== 'pr_opened' && v.patch_status !== 'rejected' && v.patch_status !== 'applied')
    .sort((a, b) => (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0))
    .slice(0, 3);

  const activity = allVulnerabilities.filter((v) => !!v.ai_status).slice(0, 10);

  if (error) return <ErrorState description={error} onRetry={fetchData} />;

  return (
    <div className="space-y-6">
      {partialError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-sentinel-warning/40 bg-sentinel-warning-subtle text-[13px] text-sentinel-text-primary"
        >
          <span>{partialError}</span>
          <button
            type="button"
            onClick={fetchData}
            className="text-[12px] font-medium text-sentinel-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent rounded"
          >
            Retry
          </button>
        </div>
      )}
      {/* Row 1 — KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard
          title="Total Findings"
          value={metrics.total_vulnerabilities}
          trend={dashboardData?.trends?.total_vulnerabilities ?? 0}
          trendLabel="vs yesterday"
          accentColor="var(--color-border)"
          loading={loading}
        />
        <MetricCard
          title="Critical"
          value={metrics.critical_count}
          trend={dashboardData?.trends?.critical_count ?? 0}
          trendLabel="vs yesterday"
          accentColor={SEVERITY_COLORS.critical}
          loading={loading}
        />
        <MetricCard
          title="Scans Today"
          value={metrics.scans_today}
          trend={dashboardData?.trends?.scans_today ?? 0}
          trendLabel="vs yesterday"
          accentColor="var(--color-accent)"
          trendInverse
          loading={loading}
        />
        <MetricCard
          title="Draft PR Coverage"
          value={metrics.patched_percentage}
          suffix="%"
          trend={dashboardData?.trends?.patched_percentage ?? 0}
          trendLabel="vs yesterday"
          accentColor={SEVERITY_COLORS.clean}
          trendInverse
          loading={loading}
        />
      </div>

      {/* Row 2 — Actionable Needs Human Review Strip */}
      {!loading && needsReview.length > 0 && (
        <section
          aria-label="Findings needing human review"
          className="bg-sentinel-panel border border-sentinel-border rounded-lg overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-sentinel-border-muted">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-sentinel-warning shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-[13px] font-semibold text-sentinel-text-primary">
                Needs human review
              </h2>
              <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-sentinel-elevated border border-sentinel-border-muted text-sentinel-text-secondary">
                {needsReview.length}
              </span>
            </div>
            <Link
              href="/patches"
              className="text-[12px] font-medium text-sentinel-accent hover:underline inline-flex items-center gap-1"
            >
              Open AI Patches <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </Link>
          </div>
          <div className="divide-y divide-sentinel-border-muted">
            {needsReview.map((vuln) => {
              const boundary = getBoundaryTag(vuln);
              const autoCheck = getAutomatedCheck(vuln);
              return (
                <Link
                  key={vuln.id}
                  href={vuln.scan_id ? `/scans/${vuln.scan_id}` : '/patches'}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 hover:bg-sentinel-elevated transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sentinel-accent"
                >
                  <Badge variant={vuln.severity} />
                  <span className="font-mono text-[12px] text-sentinel-text-primary">
                    {vuln.file_path}:{vuln.line_number ?? '—'}
                  </span>
                  <span className="font-mono text-[11px] text-sentinel-text-tertiary">
                    {vuln.rule_id}
                  </span>
                  {boundary && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-sentinel-elevated border border-sentinel-border-muted text-sentinel-text-secondary">
                      {boundary}
                    </span>
                  )}
                  <span className="text-[12px] text-sentinel-text-secondary truncate flex-1 min-w-[140px]">
                    {vuln.message}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded border border-sentinel-border bg-sentinel-inset text-sentinel-text-secondary whitespace-nowrap">
                    {autoCheck.label}
                  </span>
                  <span className="text-[12px] font-medium text-sentinel-accent inline-flex items-center gap-1 whitespace-nowrap">
                    Review <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Row 3 — Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 lg:col-span-7">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h2 className="text-[14px] font-semibold text-sentinel-text-primary">
              Findings by Severity
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-sentinel-text-tertiary">
              {severityDistribution.critical} / {severityDistribution.high} / {severityDistribution.medium} / {severityDistribution.low}
            </span>
          </div>
          {loading ? (
            <div className="space-y-4 py-2">
              <div className="h-3 bg-sentinel-elevated rounded w-3/4" />
              <div className="h-3 bg-sentinel-elevated rounded w-1/2" />
              <div className="h-3 bg-sentinel-elevated rounded w-5/6" />
              <div className="h-3 bg-sentinel-elevated rounded w-1/3" />
            </div>
          ) : (
            <SeverityBars data={severityDistribution} />
          )}
        </section>

        <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 lg:col-span-5 flex flex-col">
          <h2 className="text-[14px] font-semibold text-sentinel-text-primary mb-2">
            Severity Distribution
          </h2>
          <div className="flex-1 flex items-center justify-center min-h-[180px]">
            {loading ? (
              <div className="w-[150px] h-[150px] rounded-full border-[14px] border-sentinel-elevated" />
            ) : (
              <DonutChart data={severityDistribution} />
            )}
          </div>
        </section>
      </div>

      {/* Row 4 — Scan Activity Timeline */}
      <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5">
        <h2 className="text-[14px] font-semibold text-sentinel-text-primary mb-4">
          Scan Activity — Last 30 Days
        </h2>
        {loading ? (
          <div className="h-[140px] bg-sentinel-elevated rounded" />
        ) : (
          <ScanTimeline data={timeline} />
        )}
      </section>

      {/* Row 5 — Recent Scans & Repository Health */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 lg:col-span-7 flex flex-col">
          <h2 className="text-[14px] font-semibold text-sentinel-text-primary mb-4">
            Recent Scans
          </h2>
          <div className="flex-1">
            {loading ? (
              <div className="space-y-3">
                <div className="h-8 bg-sentinel-elevated rounded" />
                <div className="h-10 bg-sentinel-elevated rounded" />
                <div className="h-10 bg-sentinel-elevated rounded" />
              </div>
            ) : (
              <RecentScansTable scans={scans} />
            )}
          </div>
        </section>

        <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 lg:col-span-5 flex flex-col min-h-[280px]">
          <h2 className="text-[14px] font-semibold text-sentinel-text-primary mb-4">
            Repository Health
          </h2>
          {loading ? (
            <div className="space-y-2.5">
              <div className="h-[52px] bg-sentinel-elevated rounded" />
              <div className="h-[52px] bg-sentinel-elevated rounded" />
            </div>
          ) : (
            <RepositoryHealthList repositories={repositories} />
          )}
        </section>
      </div>

      {/* Row 6 — AI Analysis Activity */}
      <section className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[14px] font-semibold text-sentinel-text-primary">
            AI Analysis Activity
          </h2>
          <Link
            href="/patches"
            className="text-[12px] text-sentinel-accent hover:underline inline-flex items-center gap-1"
          >
            Review all <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </Link>
        </div>
        {loading ? (
          <div className="h-[100px] bg-sentinel-elevated rounded" />
        ) : (
          <AIActivityFeed
            events={activity.map((v) => ({
              id: v.id,
              time: v.created_at,
              file: v.file_path,
              status: v.patch_status === 'pr_opened' ? 'Draft PR opened · unmerged' : v.ai_status || 'Analyzed',
              severity: v.severity,
              validationLabel: getAutomatedCheck(v).label,
            }))}
          />
        )}
      </section>
    </div>
  );
};
