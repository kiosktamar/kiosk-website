import { LogoutButton } from '@/components/shell/LogoutButton';
import { EmptyState, PageHeader } from '@/components/ui';

export default function AdminManagePage() {
  return (
    <>
      <PageHeader title="ניהול" actions={<LogoutButton />} />
      <EmptyState title="בבנייה" />
    </>
  );
}
