import React from 'react';
import { cn } from '../../lib/utils';

interface CardProps {
  accentColor?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  hoverable?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({
  accentColor,
  padding = 'md',
  hoverable = false,
  className = '',
  children,
}) => {
  const paddings = {
    none: '',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-6',
  };

  return (
    <div
      className={cn(
        'relative bg-sentinel-panel rounded-lg border border-sentinel-border',
        hoverable && 'transition-colors duration-100 hover:bg-sentinel-elevated cursor-pointer',
        className
      )}
      style={accentColor ? { borderLeftWidth: '2px', borderLeftColor: accentColor } : undefined}
    >
      <div className={paddings[padding]}>
        {children}
      </div>
    </div>
  );
};
