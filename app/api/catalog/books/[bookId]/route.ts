import { type NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { withPdfAudioParts } from '@/lib/pdf-audio-parts';
import { categoryPublicFields } from '@/lib/book-categories';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> },
) {
  const { bookId } = await params;

  try {
    const book = await prisma.book.findUnique({
      where: {
        id: bookId,
        author: { isActive: true },
      },
      include: {
        category: { select: categoryPublicFields },
        audioParts: { orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }] },
        author: {
          select: {
            id: true,
            name: true,
          },
        },
        chapters: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'asc' },
          include: {
            _count: {
              select: {
                pages: { where: { deletedAt: null } },
                texts: { where: { deletedAt: null } },
                audios: { where: { deletedAt: null } },
              },
            },
            audios: {
              where: { deletedAt: null },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              select: {
                id: true,
                audioPath: true,
                duration: true,
                version: true,
              },
            },
          },
        },
      },
    });

    if (!book) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    if (book.deletedAt || book.isHidden) {
      return NextResponse.json(
        { error: 'This book is not currently available.', code: 'BOOK_UNAVAILABLE' },
        { status: 403 },
      );
    }

    if (book.status !== 'PUBLISHED') {
      const normalizedStatus = book.status.toUpperCase().replace(/[\s-]+/g, '_');
      const publicationChangePending =
        normalizedStatus.includes('UNPUBLISH') && normalizedStatus.includes('CHANGE');
      return NextResponse.json(
        {
          error: publicationChangePending
            ? 'This book is temporarily unavailable while its publication change is being reviewed.'
            : 'This book is not currently published.',
          code: publicationChangePending
            ? 'BOOK_UNPUBLISH_CHANGE'
            : 'BOOK_UNAVAILABLE',
        },
        { status: 403 },
      );
    }

    return NextResponse.json({ ...withPdfAudioParts(book), categoryName: book.category?.nameEn ?? null });
  } catch (error) {
    console.error('Error fetching mobile book:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
