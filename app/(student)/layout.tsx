import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { StudentShell } from '@/components/shell/StudentShell';
import { getSessionUser } from '@/lib/auth/guards';
import type { UserDTO } from '@/lib/contracts/api';

export const dynamic = 'force-dynamic';

export default async function StudentLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();

  if (!user) {
    redirect('/');
  }
  if (user.role === 'ADMIN') {
    redirect('/admin/orders');
  }

  const userDto: UserDTO = {
    id: user.id,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
  };

  return <StudentShell user={userDto}>{children}</StudentShell>;
}
