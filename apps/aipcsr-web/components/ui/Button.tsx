import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, fullWidth, leftIcon, rightIcon, children, type = 'button', ...props }, ref) => {
    const variants = {
      primary: 'bg-sentinel-accent text-white hover:brightness-110 border border-transparent',
      secondary: 'bg-sentinel-elevated text-sentinel-text-primary hover:bg-sentinel-inset border border-sentinel-border',
      ghost: 'bg-transparent text-sentinel-text-secondary hover:bg-sentinel-elevated hover:text-sentinel-text-primary border border-transparent',
      danger: 'bg-sentinel-critical text-white hover:brightness-110 border border-transparent',
    };

    const sizes = {
      sm: 'h-8 px-3 text-xs',
      md: 'h-9 px-3.5 text-[13px]',
      lg: 'h-10 px-5 text-sm',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent focus-visible:ring-offset-1 focus-visible:ring-offset-sentinel-base disabled:opacity-50 disabled:cursor-not-allowed rounded-md whitespace-nowrap',
          variants[variant],
          sizes[size],
          fullWidth && 'w-full',
          className
        )}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
        ) : leftIcon ? (
          <span className="mr-1.5 flex items-center shrink-0">{leftIcon}</span>
        ) : null}

        {children}

        {!loading && rightIcon && (
          <span className="ml-1.5 flex items-center shrink-0">{rightIcon}</span>
        )}
      </button>
    );
  }
);
Button.displayName = 'Button';
