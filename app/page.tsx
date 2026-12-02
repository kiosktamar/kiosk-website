import { redirect } from 'next/navigation';
import { AuthFlow } from '@/components/auth/AuthFlow';
import { getSessionUser } from '@/lib/auth/guards';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const user = await getSessionUser();

  if (user) {
    redirect(user.role === 'ADMIN' ? '/admin/orders' : '/menu');
  }

  return <AuthFlow />;
}
