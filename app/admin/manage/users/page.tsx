import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { UsersView } from '@/components/admin/UsersView';
import { Button, PageHeader } from '@/components/ui';

export default function AdminUsersPage() {
  return (
    <>
      <PageHeader
        title="ניהול משתמשים"
        actions={
          <Link href="/admin/manage" data-testid="btnBack">
            <Button variant="ghost">
              <ArrowRight size={18} aria-hidden="true" />
              חזרה
            </Button>
          </Link>
        }
      />
      <UsersView />
    </>
  );
}
