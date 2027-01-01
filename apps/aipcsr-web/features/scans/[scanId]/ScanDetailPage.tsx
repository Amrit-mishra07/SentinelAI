'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Copy, Check, X, ExternalLink, ShieldCheck, CheckCircle2, XCircle, AlertTriangle, Info } from 'lucide-react';
import { ScanTerminal } from './ScanTerminal';
import { VulnerabilityList } from './VulnerabilityList';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { DiffViewer } from '../../../components/ui/DiffViewer';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useScanDetail } from '../../../hooks/useScanDetail';
import { useReport } from '../../../hooks/useReport';
import { useToast } from '../../../hooks/useToast';
import { apiClient } from '../../../lib/api-client';
import { mapApiError } from '../../../lib/error-mapper';
import { formatRelative, formatDuration } from '../../../lib/formatters';
import {
  getAutomatedCheck,
  getBoundaryTag,
  getDiffStats,
  getDraftPrEligibility,
  getScannerEngine,
  getSecurityReview,
  isValidGitHubPrUrl,
} from '../../../lib/finding-meta';
import { Vulnerability } from '../../../types';
import { cn } from '../../../lib/utils';

export function ScanDetailPage({ scanId }: { scanId: string }) {
  const { scan, loading, error, refetch } = useScanDetail(scanId);
  const { report, error: reportError, refetch: refreshReport, hasMore, loadMore, loadingMore } = useReport(
    scanId,
    scan?.status !== 'failed'
  );
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selectedVuln, setSelectedVuln] = useState<Vulnerability | null>(null);
  const [drawerBusy, setDrawerBusy] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (scan?.status === 'completed') void Promise.resolve().then(refreshReport);
  }, [scan?.status, refreshReport]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedVuln(null);
    };
    if (selectedVuln) {
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
  }, [selectedVuln]);

  const copySha = async (sha: string) => {
    try {
      await navigator.clipboard.writeText(sha);
      setCopiedSha(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      toast.error('Could not copy commit hash.');
    }
  };

  const retryScan = async () => {
    if (!scan || retrying) return;
    setRetrying(true);
    setRetryError(null);
    try {
      const { data } = await apiClient.post<{ id: string }>('/scan/create', {
        repository: scan.repository_id,
        branch: scan.branch,
      });
      router.push(`/scans/${data.id}`);
    } catch (err) {
      setRetryError(mapApiError(err));
    } finally {
      setRetrying(false);
    }
  };

  const drawerAction = async (id: string, endpoint: 'patch' | 'dismiss') => {
    if (drawerBusy) return;
    setDrawerBusy(true);
    try {
      await apiClient.post(`/report/vulnerability/${encodeURIComponent(id)}/${endpoint}`);
      toast.success(
        endpoint === 'patch'
          ? 'Patch validation queued. A draft PR will require human review.'
          : 'Suggestion dismissed.'
      );
      await refreshReport();
      setSelectedVuln(null);
    } catch (err) {
      toast.error(mapApiError(err));
    } finally {
      setDrawerBusy(false);
    }
  };

  if (error && !scan) return <ErrorState description={error} onRetry={refetch} />;
  if (loading || !scan) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-sentinel-panel border border-sentinel-border rounded-lg" />
        <div className="h-32 bg-sentinel-panel border border-sentinel-border rounded-lg" />
      </div>
    );
  }

  const activeVuln = selectedVuln
    ? (report?.vulnerabilities || []).find((v) => v.id === selectedVuln.id) || selectedVuln
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/scans"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-sentinel-accent hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Scans
        </Link>
        {scan.status === 'completed' && (
          <Link
            href={`/reports/${scan.id}`}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-sentinel-accent hover:underline"
          >
            View full report <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {error && <ErrorState description={error} onRetry={refetch} />}

      <header className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[20px] font-semibold font-mono text-sentinel-text-primary">
            {scan.repository_name}
          </h1>
          <Badge variant={scan.status} pulse={scan.status === 'scanning'} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-sentinel-text-secondary tabular-nums">
          <span>
            Branch: <span className="font-mono text-sentinel-text-primary">{scan.branch}</span>
          </span>
          <span>Created {formatRelative(scan.created_at)}</span>
          <span className="font-mono">
            Duration {scan.started_at ? formatDuration(scan.started_at, scan.completed_at) : '—'}
          </span>
          {scan.commit_hash && (
            <button
              type="button"
              onClick={() => copySha(scan.commit_hash!)}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] px-2 py-0.5 rounded bg-sentinel-inset border border-sentinel-border-muted text-sentinel-text-primary hover:border-sentinel-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
              aria-label="Copy commit hash"
            >
              <span className="break-all">{scan.commit_hash}</span>
              {copiedSha ? (
                <Check className="w-3 h-3 text-sentinel-clean shrink-0" aria-hidden="true" />
              ) : (
                <Copy className="w-3 h-3 text-sentinel-text-tertiary shrink-0" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </header>

      <ScanTerminal scan={scan} />

      {scan.status === 'failed' && (
        <div className="space-y-2">
          <Button onClick={retryScan} loading={retrying}>
            Start a new scan of this branch
          </Button>
          {retryError && (
            <p role="alert" className="text-[13px] text-sentinel-critical">
              {retryError}
            </p>
          )}
        </div>
      )}

      {reportError && <ErrorState description={reportError} onRetry={refreshReport} />}

      {report && (
        <div className={cn('grid grid-cols-1 gap-4', activeVuln && 'xl:grid-cols-12')}>
          <div className={cn(activeVuln && 'xl:col-span-7')}>
            <VulnerabilityList
              vulnerabilities={report.vulnerabilities || []}
              hasMore={hasMore}
              onLoadMore={loadMore}
              loadingMore={loadingMore}
              onChange={refreshReport}
              severityCounts={report.severity_counts}
              scan={{ status: scan.status, commit_hash: scan.commit_hash }}
              selectedId={activeVuln?.id ?? null}
              onSelect={(v) => setSelectedVuln((prev) => (prev?.id === v.id ? null : v))}
            />
          </div>

          {activeVuln && (
            <>
              <div
                className="fixed inset-0 z-40 bg-black/50 xl:hidden"
                onClick={() => setSelectedVuln(null)}
                aria-hidden="true"
              />
              <aside
                role="region"
                aria-label="Finding evidence drawer"
                className="fixed inset-y-0 right-0 z-50 w-full max-w-[480px] bg-sentinel-panel border-l border-sentinel-border shadow-xl overflow-y-auto p-5 space-y-4 xl:static xl:z-auto xl:max-w-none xl:col-span-5 xl:border xl:rounded-lg xl:shadow-none xl:self-start xl:sticky xl:top-20"
              >
                {(() => {
                  const autoCheck = getAutomatedCheck(activeVuln);
                  const secReview = getSecurityReview(activeVuln);
                  const engine = getScannerEngine(activeVuln.rule_id);
                  const boundary = getBoundaryTag(activeVuln);
                  const diffStats = getDiffStats(activeVuln.ai_patch);
                  const isActiveState = !activeVuln.patch_status || activeVuln.patch_status === 'pending' || activeVuln.patch_status === 'failed';
                  const eligibility = getDraftPrEligibility(activeVuln, { status: scan.status, commit_hash: scan.commit_hash });
                  const AutoIcon =
                    autoCheck.tone === 'passed'
                      ? CheckCircle2
                      : autoCheck.tone === 'failed'
                        ? XCircle
                        : autoCheck.tone === 'manual'
                          ? AlertTriangle
                          : Info;

                  return (
                    <>
                      <div className="flex items-start justify-between gap-3 border-b border-sentinel-border-muted pb-3">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={activeVuln.severity} />
                            {boundary && (
                              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-sentinel-elevated border border-sentinel-border-muted text-sentinel-text-secondary">
                                {boundary}
                              </span>
                            )}
                          </div>
                          <h2 className="font-mono text-[13px] font-semibold text-sentinel-text-primary break-all">
                            {activeVuln.file_path}:{activeVuln.line_number ?? '—'}
                          </h2>
                          <p className="font-mono text-[11px] text-sentinel-text-tertiary">
                            {activeVuln.rule_id}
                            {scan.commit_hash ? ` · commit ${scan.commit_hash.slice(0, 12)}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedVuln(null)}
                          aria-label="Close evidence drawer"
                          className="p-1.5 rounded-md text-sentinel-text-secondary hover:text-sentinel-text-primary hover:bg-sentinel-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="text-[12px] font-semibold text-sentinel-text-primary">
                          Deterministic Finding ({engine})
                        </h3>
                        <p className="text-[13px] leading-relaxed text-sentinel-text-secondary">
                          {activeVuln.message}
                        </p>
                      </div>

                      <div className="space-y-2 rounded-md border border-sentinel-border-muted bg-sentinel-inset p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[12px] font-semibold text-sentinel-text-primary">
                            AI Analysis Summary
                          </h3>
                          <span className="text-[11px] font-mono text-sentinel-text-tertiary">
                            {activeVuln.ai_model || activeVuln.ai_provider || 'Not analyzed'}
                            {activeVuln.prompt_version ? ` · ${activeVuln.prompt_version}` : ''}
                          </span>
                        </div>
                        <p className="text-[13px] leading-relaxed text-sentinel-text-secondary whitespace-pre-wrap">
                          {activeVuln.ai_analysis || activeVuln.ai_error || 'No AI analysis recorded for this finding.'}
                        </p>
                        {diffStats && (
                          <p className="text-[11px] font-mono tabular-nums text-sentinel-text-tertiary">
                            Diff scope: {diffStats.files} file · +{diffStats.added} / -{diffStats.removed} lines
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border',
                            autoCheck.tone === 'passed'
                              ? 'bg-sentinel-passed-subtle border-sentinel-completed/35 text-sentinel-completed'
                              : autoCheck.tone === 'failed'
                                ? 'bg-sentinel-critical-subtle border-sentinel-failed/35 text-sentinel-failed'
                                : autoCheck.tone === 'manual'
                                  ? 'bg-sentinel-warning-subtle border-sentinel-warning/40 text-sentinel-warning'
                                  : 'bg-sentinel-elevated border-sentinel-border text-sentinel-text-secondary'
                          )}
                        >
                          <AutoIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {autoCheck.label}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md border',
                            secReview.tone === 'pr'
                              ? 'bg-sentinel-accent-subtle border-sentinel-accent/35 text-sentinel-accent'
                              : 'bg-sentinel-warning-subtle border-sentinel-warning/40 text-sentinel-warning'
                          )}
                        >
                          <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {secReview.label}
                        </span>
                      </div>

                      {activeVuln.ai_patch && (
                        <DiffViewer diff={activeVuln.ai_patch} label={`Suggested patch for ${activeVuln.file_path}`} />
                      )}

                      {activeVuln.patch_error && (
                        <p role="alert" className="text-[12px] text-sentinel-critical bg-sentinel-critical-subtle border border-sentinel-critical/35 rounded-md px-3 py-2">
                          {activeVuln.patch_error}
                        </p>
                      )}

                      <div className="space-y-2 pt-2 border-t border-sentinel-border-muted">
                        <div className="flex flex-wrap items-center gap-2">
                          {isActiveState && (
                            <Button
                              size="sm"
                              loading={drawerBusy}
                              disabled={drawerBusy || !eligibility.eligible}
                              title={eligibility.reason || undefined}
                              onClick={() => drawerAction(activeVuln.id, 'patch')}
                            >
                              Validate and open draft PR
                            </Button>
                          )}
                          {isActiveState && !!activeVuln.ai_patch && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={drawerBusy}
                              onClick={() => drawerAction(activeVuln.id, 'dismiss')}
                            >
                              Dismiss
                            </Button>
                          )}
                          {isValidGitHubPrUrl(activeVuln.pr_url) && (
                            <a
                              href={activeVuln.pr_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-sentinel-accent hover:underline"
                            >
                              Review draft PR <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                          <Link
                            href="/patches"
                            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-sentinel-accent hover:underline"
                          >
                            Review in AI Patches <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </Link>
                        </div>
                        {isActiveState && !eligibility.eligible && eligibility.reason && (
                          <p className="text-[11px] text-sentinel-text-secondary">
                            {eligibility.reason}
                          </p>
                        )}
                      </div>
                    </>
                  );
                })()}
              </aside>
            </>
          )}
        </div>
      )}
    </div>
  );
}
