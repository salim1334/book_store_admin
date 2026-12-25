import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  categoryAuditData, categoryError, categoryInput, categoryKeys,
  categoryPublicFields, listCategories, requireCategoryAdmin,
} from '@/lib/book-categories';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    // Read-only list is also used by the author book form.
    const { auth } = await import('@/auth');
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const user = await prisma.user.findUnique({
      where: { id: session.user.id }, select: { isActive: true, role: true },
    });
    if (!user?.isActive) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (new URL(request.url).searchParams.get('counts') === '1') {
      if (user.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      const items = await prisma.category.findMany({
        select: { ...categoryPublicFields, _count: { select: { books: true } } },
        orderBy: [{ isSystem: 'desc' }, { sortOrder: 'asc' }, { id: 'asc' }],
      });
      return NextResponse.json({ items });
    }
    return NextResponse.json({ items: await listCategories() });
  } catch (error) { return categoryError(error); }
}

export async function POST(request: Request) {
  try {
    const admin = await requireCategoryAdmin(request);
    if (admin.error) return admin.error;
    const parsed = categoryInput.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Provide all three names and a valid order.' }, { status: 400 });
    const item = await prisma.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: { ...parsed.data, ...categoryKeys(parsed.data), isSystem: false },
        select: categoryPublicFields,
      });
      await tx.categoryAudit.create({
        data: { actorId: admin.actorId, categoryId: category.id, action: 'CREATE', details: categoryAuditData(category) },
      });
      return category;
    });
    return NextResponse.json(item, { status: 201 });
  } catch (error) { return categoryError(error); }
}
