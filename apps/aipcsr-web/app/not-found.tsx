import Link from 'next/link';
import { ShieldQuestion } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center space-y-4">
      <div className="w-12 h-12 rounded-full bg-sentinel-elevated border border-sentinel-border flex items-center justify-center">
        <ShieldQuestion className="w-6 h-6 text-sentinel-text-secondary" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <div className="space-y-1.5 max-w-sm">
        <h1 className="text-[20px] font-semibold text-sentinel-text-primary tracking-tight">
          Page not found
        </h1>
        <p className="text-[13px] text-sentinel-text-secondary">
          The page you requested does not exist or may have been moved.
        </p>
      </div>
      <Link
        href="/dashboard"
        className="inline-flex items-center justify-center h-9 px-4 rounded-md bg-sentinel-elevated border border-sentinel-border text-[13px] font-medium text-sentinel-text-primary hover:bg-sentinel-inset focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent transition-colors"
      >
        Back to Dashboard
      </Link>
    </div>
  );
}
