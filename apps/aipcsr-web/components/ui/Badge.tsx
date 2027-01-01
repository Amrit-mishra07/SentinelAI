import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ShieldAlert,
  Info,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
  GitPullRequestDraft,
  MinusCircle,
} from 'lucide-react';
import { SeverityLevel, ScanStatus, PatchStatus } from '../../types';
import { cn } from '../../lib/utils';

export interface BadgeProps {
  variant: SeverityLevel | ScanStatus | PatchStatus | 'clean';
  size?: 'sm' | 'md';
  pulse?: boolean;
  className?: string;
}

const STYLES: Record<string, string> = {
  critical: 'bg-sentinel-critical-subtle text-sentinel-critical border-sentinel-critical/35',
  high: 'bg-sentinel-high-subtle text-sentinel-high border-sentinel-high/35',
  medium: 'bg-sentinel-medium-subtle text-sentinel-medium border-sentinel-medium/35',
  low: 'bg-sentinel-low-subtle text-sentinel-low border-sentinel-low/35',
  clean: 'bg-sentinel-passed-subtle text-sentinel-clean border-sentinel-clean/35',
  scanning: 'bg-sentinel-accent-subtle text-sentinel-scanning border-sentinel-scanning/35',
  pending: 'bg-sentinel-elevated text-sentinel-text-secondary border-sentinel-border',
  failed: 'bg-sentinel-critical-subtle text-sentinel-failed border-sentinel-failed/35',
  completed: 'bg-sentinel-passed-subtle text-sentinel-completed border-sentinel-completed/35',
  validating: 'bg-sentinel-accent-subtle text-sentinel-scanning border-sentinel-scanning/35',
  pr_opened: 'bg-sentinel-accent-subtle text-sentinel-accent border-sentinel-accent/35',
  applied: 'bg-sentinel-passed-subtle text-sentinel-completed border-sentinel-completed/35',
  rejected: 'bg-sentinel-elevated text-sentinel-text-secondary border-sentinel-border-muted',
};

const LABELS: Record<string, string> = {
  pr_opened: 'Draft PR · review required',
  applied: 'Legacy applied',
  rejected: 'Dismissed',
};

function renderIcon(variant: string, pulse?: boolean) {
  const cls = 'w-3 h-3 shrink-0 mr-1';
  switch (variant) {
    case 'critical':
      return <AlertOctagon className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'high':
      return <AlertTriangle className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'medium':
      return <ShieldAlert className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'low':
      return <Info className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'clean':
    case 'completed':
    case 'applied':
      return <CheckCircle2 className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'scanning':
    case 'validating':
      return <Loader2 className={cn(cls, pulse && 'animate-spin')} strokeWidth={1.75} aria-hidden="true" />;
    case 'failed':
      return <XCircle className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'pr_opened':
      return <GitPullRequestDraft className={cls} strokeWidth={1.75} aria-hidden="true" />;
    case 'rejected':
      return <MinusCircle className={cls} strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <Clock className={cls} strokeWidth={1.75} aria-hidden="true" />;
  }
}

export const Badge: React.FC<BadgeProps> = ({ variant, size = 'sm', pulse, className }) => {
  const sizes = {
    sm: 'text-[11px] leading-4 px-2 py-0.5',
    md: 'text-xs leading-4 px-2.5 py-1',
  };

  const badgeColor = STYLES[variant] || STYLES.pending;
  const label = LABELS[variant] || variant.charAt(0).toUpperCase() + variant.slice(1);

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border font-medium whitespace-nowrap',
        badgeColor,
        sizes[size],
        className
      )}
      aria-label={label}
    >
      {renderIcon(variant, pulse)}
      {label}
    </span>
  );
};
