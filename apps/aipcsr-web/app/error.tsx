'use client';

import { useEffect } from 'react';
import { ErrorState } from '../components/ui/ErrorState';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Route error:', error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <ErrorState
        title="Something went wrong"
        description="An unexpected error occurred while rendering this page."
        onRetry={reset}
        error={{ status: 500, message: error.message }}
      />
    </div>
  );
}
