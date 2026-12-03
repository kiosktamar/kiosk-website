import { Suspense } from 'react';
import { PageHeader, Skeleton } from '@/components/ui';
import { OrdersView } from '@/components/student/OrdersView';

export default function StudentOrdersPage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="ההזמנות שלי" />
          <Skeleton variant="card" count={3} />
        </>
      }
    >
      <OrdersView />
    </Suspense>
  );
}
