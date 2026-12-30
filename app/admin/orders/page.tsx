import { OrdersView } from '@/components/admin/OrdersView';
import { PageHeader } from '@/components/ui';

export default function AdminOrdersPage() {
  return (
    <>
      <PageHeader title="הזמנות" />
      <OrdersView />
    </>
  );
}
