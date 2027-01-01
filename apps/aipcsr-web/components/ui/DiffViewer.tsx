'use client';

import React from 'react';
import { cn } from '../../lib/utils';

interface DiffViewerProps {
  diff: string;
  label?: string;
  className?: string;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({ diff, label = 'Suggested unified diff', className }) => {
  const lines = diff.replace(/\r\n/g, '\n').split('\n');

  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn(
        'rounded-md border border-sentinel-border-muted bg-sentinel-inset overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent',
        className
      )}
    >
      <pre className="m-0 py-2 font-mono text-[12px] leading-5 tabular-nums min-w-max">
        <code>
          {lines.map((line, index) => {
            const isMeta = line.startsWith('---') || line.startsWith('+++') || line.startsWith('@@');
            const isAdd = !isMeta && line.startsWith('+');
            const isDel = !isMeta && line.startsWith('-');
            return (
              <div
                key={index}
                className={cn(
                  'flex px-3 min-w-full',
                  isAdd && 'bg-sentinel-passed-subtle text-sentinel-clean',
                  isDel && 'bg-sentinel-critical-subtle text-sentinel-critical',
                  isMeta && 'text-sentinel-accent bg-sentinel-accent-subtle/40',
                  !isAdd && !isDel && !isMeta && 'text-sentinel-text-secondary'
                )}
              >
                <span className="w-8 pr-3 text-right select-none text-sentinel-text-tertiary shrink-0">
                  {index + 1}
                </span>
                <span className="whitespace-pre">{line || ' '}</span>
              </div>
            );
          })}
        </code>
      </pre>
    </div>
  );
};
