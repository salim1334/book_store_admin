import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { markChapterContentChanged } from '@/lib/chapter-content-revision';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> }
) {
  const { chapterId } = await params;
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Verify chapter ownership
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: { book: true },
    });

    if (!chapter || chapter.deletedAt || chapter.book.deletedAt) {
      return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
    }

    if (
      session.user.role !== 'SUPER_ADMIN' &&
      chapter.book.authorId !== session.user.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { pageIds } = body;

    if (
      !Array.isArray(pageIds) ||
      pageIds.length === 0 ||
      pageIds.some((id) => typeof id !== 'string' || !id) ||
      new Set(pageIds).size !== pageIds.length
    ) {
      return NextResponse.json({ error: 'Invalid page IDs' }, { status: 400 });
    }

    const bookType = chapter.book.type;
    if (bookType !== 'IMAGE' && bookType !== 'TEXT') {
      return NextResponse.json({ error: 'Unsupported book type' }, { status: 400 });
    }

    const activeIds = bookType === 'IMAGE'
      ? (await prisma.chapterPage.findMany({ where: { chapterId, deletedAt: null }, select: { id: true } })).map((page) => page.id)
      : (await prisma.chapterText.findMany({ where: { chapterId, deletedAt: null }, select: { id: true } })).map((page) => page.id);
    if (pageIds.length !== activeIds.length || pageIds.some((id: string) => !activeIds.includes(id))) {
      return NextResponse.json({ error: 'Page list changed. Reload before reordering.' }, { status: 409 });
    }

    // Update order indices based on book type
    if (bookType === 'IMAGE') {
      // Update ChapterPage order
      await prisma.$transaction(
        pageIds.map((pageId, index) =>
          prisma.chapterPage.update({
            where: { id: pageId, chapterId, deletedAt: null },
            data: { orderIndex: index },
          })
        )
      );
    } else {
      // Update ChapterText order
      await prisma.$transaction(
        pageIds.map((pageId, index) =>
          prisma.chapterText.update({
            where: { id: pageId, chapterId, deletedAt: null },
            data: { orderIndex: index },
          })
        )
      );
    }

    await markChapterContentChanged(chapterId, chapter.bookId);

    return NextResponse.json({ message: 'Pages reordered successfully' });
  } catch (error) {
    console.error('Error reordering pages:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
