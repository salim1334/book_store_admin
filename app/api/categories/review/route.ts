import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { categoryError, listCategories, requireCategoryAdmin } from '@/lib/book-categories';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const admin = await requireCategoryAdmin(request, false);
    if (admin.error) return admin.error;
    const params = new URL(request.url).searchParams;
    const categoryId = params.get('categoryId');
    const after = params.get('after');
    const rows = await prisma.book.findMany({
      where: {
        categoryId: categoryId || null,
        ...(after ? { id: { gt: after } } : {}),
      },
      select: {
        id: true, title: true, status: true, version: true, deletedAt: true,
        categoryId: true, author: { select: { name: true } },
      },
      orderBy: { id: 'asc' }, take: 51,
    });
    const items = rows.slice(0, 50);
    return NextResponse.json({
      items, categories: await listCategories(),
      nextCursor: rows.length > 50 ? items[items.length - 1].id : null,
    });
  } catch (error) { return categoryError(error); }
}
