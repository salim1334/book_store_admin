import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import { CategoryReview } from '@/components/categories/category-review';

export default async function ReviewPage({ searchParams }: {
  searchParams: Promise<{ categoryId?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect('/login');
  const user = await prisma.user.findUnique({
    where: { id: session.user.id }, select: { role: true, isActive: true },
  });
  if (!user?.isActive || user.role !== 'SUPER_ADMIN') redirect('/dashboard');
  const { categoryId } = await searchParams;
  return <CategoryReview categoryId={categoryId} />;
}
