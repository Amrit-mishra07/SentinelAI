import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { cn } from '../../lib/utils';

interface MetricCardProps {
  title: string;
  value: number;
  suffix?: string;
  trend: number;
  trendLabel: string;
  accentColor: string;
  loading?: boolean;
  trendInverse?: boolean;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  suffix = '',
  trend,
  trendLabel,
  accentColor,
  loading,
  trendInverse = false,
}) => {
  const isPositiveTrend = trend > 0;
  const isNeutralTrend = trend === 0;

  let trendColor = 'text-sentinel-text-tertiary';
  if (!isNeutralTrend) {
    if (isPositiveTrend) {
      trendColor = trendInverse ? 'text-sentinel-clean' : 'text-sentinel-critical';
    } else {
      trendColor = trendInverse ? 'text-sentinel-critical' : 'text-sentinel-clean';
    }
  }

  const TrendIcon = isPositiveTrend ? TrendingUp : isNeutralTrend ? Minus : TrendingDown;

  if (loading) {
    return (
      <div
        className="bg-sentinel-panel border border-sentinel-border rounded-lg p-4 flex flex-col gap-2"
        style={{ borderTopWidth: '2px', borderTopColor: accentColor }}
      >
        <div className="h-3.5 bg-sentinel-elevated rounded w-24" />
        <div className="h-8 bg-sentinel-elevated rounded w-16" />
        <div className="h-3 bg-sentinel-elevated rounded w-28 mt-1" />
      </div>
    );
  }

  return (
    <div
      className="bg-sentinel-panel border border-sentinel-border rounded-lg p-4 flex flex-col justify-between"
      style={{ borderTopWidth: '2px', borderTopColor: accentColor }}
    >
      <div className="text-[12px] font-medium text-sentinel-text-secondary">
        {title}
      </div>
      <div className="text-[28px] leading-9 font-semibold tabular-nums tracking-tight text-sentinel-text-primary mt-1">
        {value}{suffix}
      </div>
      {trendLabel ? (
        <div className="flex items-center text-[11px] mt-2 tabular-nums">
          <span className={cn('font-medium mr-1.5 inline-flex items-center gap-0.5', trendColor)}>
            <TrendIcon className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            {isNeutralTrend ? '0' : `${trend > 0 ? '+' : '-'}${Math.abs(trend)}`}{suffix}
          </span>
          <span className="text-sentinel-text-tertiary">{trendLabel}</span>
        </div>
      ) : (
        <div className="h-4 mt-2" aria-hidden="true" />
      )}
    </div>
  );
};
