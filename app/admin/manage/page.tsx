import { ManageView } from '@/components/admin/ManageView';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { PageHeader } from '@/components/ui';

export default function AdminManagePage() {
  return (
    <>
      <PageHeader title="ניהול" actions={<LogoutButton />} />
      <ManageView />
    </>
  );
}
