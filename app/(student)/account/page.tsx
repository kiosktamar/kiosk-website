import { LogoutButton } from '@/components/shell/LogoutButton';
import { EmptyState, PageHeader } from '@/components/ui';

export default function StudentAccountPage() {
  return (
    <>
      <PageHeader title="חשבון" actions={<LogoutButton />} />
      <EmptyState title="בבנייה" />
    </>
  );
}
