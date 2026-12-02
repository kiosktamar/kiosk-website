import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AdminShell } from '@/components/shell/AdminShell';
import { getSessionUser } from '@/lib/auth/guards';
import type { UserDTO } from '@/lib/contracts/api';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();

  if (!user) {
    redirect('/');
  }
  if (user.role !== 'ADMIN') {
    redirect('/menu');
  }

  const userDto: UserDTO = {
    id: user.id,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
  };

  return <AdminShell user={userDto}>{children}</AdminShell>;
}
