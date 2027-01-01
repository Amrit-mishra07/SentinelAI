'use client';

import React from 'react';
import { ShieldCheck, Check } from 'lucide-react';

export const AuthShowcase: React.FC = () => {
  return (
    <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 border-r border-sentinel-border bg-sentinel-panel">
      <div>
        <div className="flex items-center gap-2.5 mb-12">
          <ShieldCheck className="w-7 h-7 text-sentinel-accent shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-[20px] font-semibold tracking-tight text-sentinel-text-primary">
            SentinelAI
          </span>
        </div>

        <div className="space-y-6 max-w-md">
          <h1 className="text-[28px] leading-9 font-semibold tracking-tight text-sentinel-text-primary">
            Securing code at the speed of thought.
          </h1>

          <ul className="space-y-3 text-[14px] text-sentinel-text-secondary">
            <li className="flex items-start gap-2.5">
              <Check className="w-4 h-4 mt-0.5 text-sentinel-completed shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Scan your connected GitHub repositories</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="w-4 h-4 mt-0.5 text-sentinel-completed shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Contextual AI vulnerability analysis</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="w-4 h-4 mt-0.5 text-sentinel-completed shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Validated patch suggestions and draft PRs</span>
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-12 p-5 rounded-lg bg-sentinel-inset border border-sentinel-border font-mono text-[12px] leading-relaxed max-w-md">
        <div className="flex items-center justify-between border-b border-sentinel-border-muted pb-2.5 mb-3">
          <span className="text-sentinel-text-primary font-sans font-medium text-[12px]">
            Example security review
          </span>
          <span className="text-[10px] font-sans px-2 py-0.5 rounded bg-sentinel-warning-subtle border border-sentinel-warning/40 text-sentinel-warning">
            Human review required
          </span>
        </div>
        <div className="space-y-2 text-sentinel-text-secondary">
          <p>
            <span className="text-sentinel-high font-semibold">HIGH</span>{' '}
            <span className="text-sentinel-accent">src/db.py:42</span>
          </p>
          <p>Potential SQL injection from untrusted input.</p>
          <p className="text-sentinel-text-tertiary pt-1">
            Review the finding and contextual suggestion. Validate the change before opening a draft PR. Human review is required before merging.
          </p>
        </div>
      </div>
    </div>
  );
};
