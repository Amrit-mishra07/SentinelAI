'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Copy, Check, Printer, Download } from 'lucide-react';
import { RiskGauge } from './RiskGauge';
import { MetricCard } from '../../dashboard/MetricCard';
import { VulnerabilityList } from '../../scans/[scanId]/VulnerabilityList';
import { SEVERITY_COLORS } from '../../../lib/constants';
import { computeRiskScore } from '../../../lib/formatters';
import { Button } from '../../../components/ui/Button';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useToast } from '../../../hooks/useToast';
import { apiClient } from '../../../lib/api-client';
import { useReport } from '../../../hooks/useReport';
import { useScanDetail } from '../../../hooks/useScanDetail';
import { mapApiErrorAsync } from '../../../lib/error-mapper';
import { SeverityLevel } from '../../../types';

export function ReportPage({ scanId }: { scanId: string }) {
  const { scan, loading: loadingScan, error: scanError, refetch: refetchScan } = useScanDetail(scanId);
  const { report, loading, error, refetch, hasMore, loadMore, loadingMore } = useReport(scanId, scan?.status !== 'failed');
  const [downloading, setDownloading] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revokeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (scan?.status === 'completed' && !report) {
      void Promise.resolve().then(refetch);
    }
  }, [scan?.status, report, refetch]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (revokeTimerRef.current) clearTimeout(revokeTimerRef.current);
    };
  }, []);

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

  const download = async () => {
    if (!report?.pdf_ready || downloading) return;
    setDownloading(true);
    try {
      const { data } = await apiClient.get<Blob>(`/report/${encodeURIComponent(scanId)}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      const safeName = scanId.replace(/[^A-Za-z0-9_-]/g, '_');
      link.download = `SentinelAI_Report_${safeName}.pdf`;
      link.click();
      if (revokeTimerRef.current) clearTimeout(revokeTimerRef.current);
      revokeTimerRef.current = setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(await mapApiErrorAsync(err));
    } finally {
      setDownloading(false);
    }
  };

  if (scanError) return <ErrorState description={scanError} onRetry={refetchScan} />;
  if (error) return <ErrorState description={error} onRetry={refetch} />;
  if (loading || loadingScan) {
    return (
      <div className="space-y-4 max-w-5xl mx-auto">
        <div className="h-32 bg-sentinel-panel border border-sentinel-border rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-sentinel-panel border border-sentinel-border rounded-lg" />
          ))}
        </div>
      </div>
    );
  }
  if (!report) {
    return (
      <ErrorState
        title="Report not ready"
        description={scan?.error_message || 'The scan has not generated a report yet.'}
        onRetry={refetch}
      />
    );
  }

  const counts = report.severity_counts || { critical: 0, high: 0, medium: 0, low: 0 };

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-12">
      <div className="no-print">
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-sentinel-accent hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Reports
        </Link>
      </div>

      <div className="flex flex-wrap gap-3 items-center justify-between no-print">
        <h1 className="text-[22px] font-semibold text-sentinel-text-primary tracking-tight">
          Security report
        </h1>
        <div className="flex gap-2">
          <Button variant="secondary" leftIcon={<Printer className="w-3.5 h-3.5" />} onClick={() => window.print()}>
            Print
          </Button>
          <Button
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={download}
            disabled={!report.pdf_ready}
            loading={downloading}
          >
            Download PDF
          </Button>
        </div>
      </div>

      {!report.pdf_ready && (
        <p
          role="status"
          className="text-[13px] text-sentinel-text-secondary bg-sentinel-inset border border-sentinel-border rounded-md px-3.5 py-2.5"
        >
          {report.status === 'failed'
            ? `Report generation failed: ${report.error_message || 'Please contact the administrator.'}`
            : 'The PDF is still being generated. Findings are available below.'}
        </p>
      )}

      <div className="bg-sentinel-panel border border-sentinel-border rounded-lg p-6 flex flex-wrap justify-between items-center gap-6">
        <div className="space-y-2.5 min-w-0">
          <h2 className="text-[18px] font-semibold font-mono text-sentinel-text-primary">
            {scan?.repository_name}
          </h2>
          <p className="text-[13px] text-sentinel-text-secondary">
            Branch: <span className="font-mono text-sentinel-text-primary">{scan?.branch}</span>
          </p>
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-sentinel-text-secondary">
            <span>Commit:</span>
            {scan?.commit_hash ? (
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
            ) : (
              <span className="font-mono text-sentinel-text-tertiary">Unavailable</span>
            )}
          </div>
          <p className="text-[13px] text-sentinel-text-secondary tabular-nums">
            {report.vulnerabilities_count} findings across all pages
          </p>
        </div>
        <RiskGauge score={computeRiskScore(counts)} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {(['critical', 'high', 'medium', 'low'] as SeverityLevel[]).map((level) => (
          <MetricCard
            key={level}
            title={level.charAt(0).toUpperCase() + level.slice(1)}
            value={counts[level]}
            trend={0}
            trendLabel=""
            accentColor={SEVERITY_COLORS[level]}
          />
        ))}
      </div>

      <VulnerabilityList
        vulnerabilities={report.vulnerabilities || []}
        severityCounts={counts}
        scan={scan ? { status: scan.status, commit_hash: scan.commit_hash } : undefined}
        hasMore={hasMore}
        onLoadMore={loadMore}
        loadingMore={loadingMore}
        onChange={refetch}
      />
    </div>
  );
}
