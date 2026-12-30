import { InventoryView } from '@/components/admin/InventoryView';
import { PageHeader } from '@/components/ui';

export default function AdminInventoryPage() {
  return (
    <>
      <PageHeader title="ניהול מלאי" />
      <InventoryView />
    </>
  );
}
