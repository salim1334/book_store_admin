import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { categoryError, requireCategoryAdmin } from '@/lib/book-categories';

const input = z.object({
  bookId: z.string().min(1).max(191),
  categoryId: z.string().min(1).max(191),
  version: z.number().int().positive(),
}).strict();

// An explicit admin correction updates classification without withdrawing a book.
export async function POST(request: Request) {
  try {
    const admin = await requireCategoryAdmin(request);
    if (admin.error) return admin.error;
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Invalid assignment.' }, { status: 400 });
    const { bookId, categoryId, version } = parsed.data;
    const result = await prisma.$transaction(async (tx) => {
      const [book, category] = await Promise.all([
        tx.book.findUnique({ where: { id: bookId }, select: { categoryId: true, version: true } }),
        tx.category.findUnique({ where: { id: categoryId }, select: { id: true } }),
      ]);
      if (!book || !category) return 'missing';
      if (book.version !== version) return 'stale';
      if (book.categoryId === categoryId) return 'unchanged';
      const updated = await tx.book.updateMany({
        where: { id: bookId, version },
        data: { categoryId, version: { increment: 1 } },
      });
      if (!updated.count) return 'stale';
      await tx.categoryAudit.create({
        data: { actorId: admin.actorId, categoryId, action: 'ASSIGN',
          details: { bookId, previousCategoryId: book.categoryId } },
      });
      return 'assigned';
    });
    if (result === 'missing') return NextResponse.json({ error: 'Book or category not found.' }, { status: 404 });
    if (result === 'stale') return NextResponse.json({ error: 'Book changed. Reload and try again.' }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) { return categoryError(error); }
}
