import Link from 'next/link';
import { EmptyState } from '@/components/ui';

export default function NotFoundPage() {
  return (
    <main style={{ maxWidth: '28rem', marginInline: 'auto', padding: '2rem 1rem' }}>
      <EmptyState
        title="העמוד לא נמצא"
        action={
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 'var(--touch-min)',
              paddingInline: '1rem',
              borderRadius: 'var(--radius-control)',
              backgroundColor: 'var(--color-primary)',
              color: 'var(--color-on-color)',
              fontWeight: 500,
            }}
          >
            חזרה למסך הראשי
          </Link>
        }
      />
    </main>
  );
}
