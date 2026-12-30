import { StatsView } from '@/components/admin/StatsView';
import { PageHeader } from '@/components/ui';

export default function AdminStatsPage() {
  return (
    <>
      <PageHeader title="סטטיסטיקה" />
      <StatsView />
    </>
  );
}
