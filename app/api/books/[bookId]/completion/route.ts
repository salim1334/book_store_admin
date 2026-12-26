import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireBookActor } from '@/lib/book-categories';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> },
) {
  try {
    const actor = await requireBookActor(request);
    if (actor.error) return actor.error;

    const { bookId } = await params;
    const book = await prisma.book.findUnique({
      where: { id: bookId },
      select: { id: true, authorId: true, deletedAt: true },
    });
    if (!book || book.deletedAt) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }
    if (actor.role !== 'SUPER_ADMIN' && book.authorId !== actor.actorId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body: unknown = await request.json();
    if (
      !body || typeof body !== 'object' ||
      !('isComplete' in body) || typeof body.isComplete !== 'boolean' ||
      Object.keys(body).length !== 1
    ) {
      return NextResponse.json({ error: 'A boolean isComplete value is required.' }, { status: 400 });
    }

    const updated = await prisma.book.update({
      where: { id: bookId },
      data: { isComplete: body.isComplete },
      select: { id: true, isComplete: true },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating book completion:', error);
    return NextResponse.json({ error: 'Could not update book completion.' }, { status: 500 });
  }
}
