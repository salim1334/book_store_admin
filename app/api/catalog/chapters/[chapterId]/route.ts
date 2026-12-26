import { type NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;

  try {
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId, book: { author: { isActive: true } } },
      include: {
        book: { select: { deletedAt: true, isHidden: true, status: true, type: true } },
        pages: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
        texts: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
        audios: {
          where: { deletedAt: null },
          select: {
            id: true,
            chapterId: true,
            audioPath: true,
            duration: true,
            version: true,
          },
        },
      },
    });

    if (!chapter) {
      return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
    }

    if (chapter.deletedAt) {
      return NextResponse.json(
        { error: 'This chapter is not currently available.', code: 'CHAPTER_UNAVAILABLE' },
        { status: 403 },
      );
    }

    if (chapter.book.deletedAt || chapter.book.isHidden) {
      return NextResponse.json(
        { error: 'This book is not currently available.', code: 'BOOK_UNAVAILABLE' },
        { status: 403 },
      );
    }

    if (chapter.book.status !== 'PUBLISHED') {
      const normalizedStatus = chapter.book.status
        .toUpperCase()
        .replace(/[\s-]+/g, '_');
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

    return NextResponse.json(chapter);
  } catch (error) {
    console.error('Error fetching mobile chapter:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
