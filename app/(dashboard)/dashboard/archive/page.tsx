import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { ArchiveLibrary } from '@/components/archive/archive-library';

export default async function ArchivePage() {
  const session = await auth();
  if (!session?.user) redirect('/login');
  return <ArchiveLibrary isSuperAdmin={session.user.role === 'SUPER_ADMIN'} />;
}
