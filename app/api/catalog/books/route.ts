import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { categoryPublicFields } from '@/lib/book-categories';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const limit = Number(params.get('limit') ?? 50);
  const after = params.get('after');
  const authorId = params.get('authorId');
  const categoryId = params.get('categoryId');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || after === '') {
    return NextResponse.json({ error: 'Invalid pagination' }, { status: 400 });
  }
  try {
    if (categoryId !== null && (!categoryId || !await prisma.category.findUnique({
      where: { id: categoryId }, select: { id: true },
    }))) return NextResponse.json({ error: 'Invalid category.' }, { status: 400 });
    const books = await prisma.book.findMany({
      where: {
        status: 'PUBLISHED', deletedAt: null, isHidden: false,
        author: { isActive: true },
        ...(authorId ? { authorId } : {}),
        ...(categoryId ? { categoryId } : {}),
        ...(after ? { id: { gt: after } } : {}),
      },
      select: {
        id: true, title: true, description: true, coverImage: true, pdfPath: true,
        type: true, swipeDirection: true, version: true, status: true, isComplete: true,
        categoryId: true, category: { select: categoryPublicFields },
        author: { select: { id: true, name: true } },
        _count: { select: { chapters: { where: { deletedAt: null } } } },
      },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const hasMore = books.length > limit;
    const items = books.slice(0, limit);
    return NextResponse.json({
      items: items.map((book) => ({ ...book, categoryName: book.category?.nameEn ?? null })),
      nextCursor: hasMore ? items[items.length - 1].id : null,
    });
  } catch (error) {
    console.error('Catalog query failed', error);
    return NextResponse.json({ error: 'Catalog unavailable' }, { status: 500 });
  }
}
