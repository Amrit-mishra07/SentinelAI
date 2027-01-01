'use client';

import React from 'react';
import { CheckCircle2, Loader2, Circle, XCircle } from 'lucide-react';
import { Scan } from '../../../types';
import { cn } from '../../../lib/utils';

const STAGES = [
  { key: 'cloning', label: 'Clone' },
  { key: 'scanning', label: 'Scan' },
  { key: 'analyzing', label: 'AI Analysis' },
  { key: 'reporting', label: 'Report' },
];

const STATUS_LABELS: Record<string, string> = {
  pending: 'Queued for worker',
  cloning: 'Cloning selected branch',
  scanning: 'Running deterministic scanners',
  analyzing: 'Running AI analysis',
  reporting: 'Generating security report',
  completed: 'Pipeline completed',
  failed: 'Pipeline failed',
};

export function ScanTerminal({ scan }: { scan: Scan }) {
  const stage = scan.stage || scan.status;
  const isCompleted = stage === 'completed' || scan.status === 'completed';
  const isFailed = stage === 'failed' || scan.status === 'failed';
  const currentIdx = isCompleted ? STAGES.length : STAGES.findIndex((s) => s.key === stage);
  const engines = Object.entries(scan.engine_results || {});

  return (
    <section
      aria-label="Deterministic pipeline and engine breakdown"
      aria-live="polite"
      className="bg-sentinel-panel border border-sentinel-border rounded-lg p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-sentinel-text-primary">
          {STATUS_LABELS[stage] || stage}
        </h2>
        <span className="text-[11px] text-sentinel-text-tertiary">
          Deterministic scanner stages reported by the worker
        </span>
      </div>

      {/* Horizontal 4-step stage bar */}
      <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {STAGES.map((item, idx) => {
          const done = isCompleted || (currentIdx > idx);
          const active = !isCompleted && !isFailed && currentIdx === idx;
          return (
            <li
              key={item.key}
              className={cn(
                'flex items-center gap-2 px-3 py-2 rounded-md border text-[12px] font-medium',
                done
                  ? 'bg-sentinel-passed-subtle border-sentinel-completed/35 text-sentinel-completed'
                  : active
                    ? 'bg-sentinel-accent-subtle border-sentinel-accent/40 text-sentinel-accent'
                    : isFailed && idx === Math.max(currentIdx, 0)
                      ? 'bg-sentinel-critical-subtle border-sentinel-failed/35 text-sentinel-failed'
                      : 'bg-sentinel-inset border-sentinel-border-muted text-sentinel-text-tertiary'
              )}
            >
              {done ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : active ? (
                <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
              ) : isFailed && idx === Math.max(currentIdx, 0) ? (
                <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Circle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{item.label}</span>
            </li>
          );
        })}
      </ol>

      {engines.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {engines.map(([name, result]) => {
            const status = result.status || (result.error ? 'failed' : 'completed');
            const findingsCount = typeof result.findings_count === 'number'
              ? result.findings_count
              : Array.isArray(result.vulnerabilities)
                ? result.vulnerabilities.length
                : typeof (result as { findings?: unknown }).findings === 'number'
                  ? (result as { findings: number }).findings
                  : null;
            const tone = status === 'completed'
              ? 'border-sentinel-completed/35 bg-sentinel-passed-subtle text-sentinel-completed'
              : status === 'failed'
                ? 'border-sentinel-failed/35 bg-sentinel-critical-subtle text-sentinel-failed'
                : 'border-sentinel-border bg-sentinel-inset text-sentinel-text-secondary';
            return (
              <div
                key={name}
                className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums', tone)}
              >
                <span className="font-semibold capitalize">{name}</span>
                <span aria-hidden="true">·</span>
                <span>{status}</span>
                {findingsCount !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{findingsCount} {findingsCount === 1 ? 'finding' : 'findings'}</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {scan.error_message && (
        <p role="alert" className="text-[13px] text-sentinel-critical bg-sentinel-critical-subtle border border-sentinel-critical/35 rounded-md px-3 py-2">
          {scan.error_message}
        </p>
      )}
    </section>
  );
}
