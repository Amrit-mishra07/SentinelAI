'use client';

import React from 'react';
import Link from 'next/link';
import { SeverityLevel } from '../../types';
import { Badge } from '../../components/ui/Badge';
import { formatTime } from '../../lib/formatters';
import { ArrowRight, Sparkles } from 'lucide-react';

export interface AIActivityEvent {
  id: string;
  time: string;
  file: string;
  status: string;
  severity: SeverityLevel;
  validationLabel?: string;
}

interface AIActivityFeedProps {
  events: AIActivityEvent[];
}

export const AIActivityFeed: React.FC<AIActivityFeedProps> = ({ events }) => {
  return (
    <div className="rounded-md border border-sentinel-border-muted bg-sentinel-inset divide-y divide-sentinel-border-muted max-h-[280px] overflow-y-auto">
      {events.length === 0 ? (
        <div className="text-sentinel-text-tertiary text-center text-[13px] py-8 px-4">
          No AI analysis activity yet. Completed scans with configured AI keys will appear here.
        </div>
      ) : (
        events.map((event) => (
          <div
            key={event.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5 hover:bg-sentinel-elevated transition-colors duration-100"
          >
            <span className="text-[11px] font-mono text-sentinel-text-tertiary tabular-nums w-16 shrink-0 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-sentinel-accent shrink-0" aria-hidden="true" />
              {formatTime(event.time).split(' ')[0]}
            </span>

            <span className="font-mono text-[12px] text-sentinel-text-primary truncate max-w-[220px]" title={event.file}>
              {event.file}
            </span>

            <span className="text-[12px] text-sentinel-text-secondary">
              {event.status}
            </span>

            {event.validationLabel && (
              <span className="text-[11px] px-2 py-0.5 rounded-md border border-sentinel-border bg-sentinel-panel text-sentinel-text-secondary">
                {event.validationLabel}
              </span>
            )}

            <div className="ml-auto flex items-center gap-3">
              <Badge variant={event.severity} />
              <Link
                href="/patches"
                className="text-[12px] text-sentinel-accent hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                Review <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ))
      )}
    </div>
  );
};
