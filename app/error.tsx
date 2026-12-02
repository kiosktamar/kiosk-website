'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled page error:', error.message);
  }, [error]);

  return (
    <main style={{ maxWidth: '28rem', marginInline: 'auto', padding: '2rem 1rem' }}>
      <ErrorState message="משהו השתבש. נסה שוב" onRetry={reset} />
    </main>
  );
}
