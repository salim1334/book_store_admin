import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { markChapterContentChanged } from '@/lib/chapter-content-revision';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { content } = body;

    if (typeof content !== 'string' || !content.trim()) {
      return NextResponse.json(
        { error: 'Content is required' },
        { status: 400 },
      );
    }

    // Verify chapter ownership
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: { book: true },
    });

    if (!chapter || chapter.deletedAt || chapter.book.deletedAt) {
      return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
    }
    if (chapter.book.type !== 'TEXT') {
      return NextResponse.json({ error: 'Unsupported book type' }, { status: 400 });
    }

    if (
      session.user.role !== 'SUPER_ADMIN' &&
      chapter.book.authorId !== session.user.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Check if text content already exists
    const existingText = await prisma.chapterText.findFirst({
      where: { chapterId: chapterId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    let chapterText;

    if (existingText) {
      if (existingText.documentJson != null) {
        return NextResponse.json({ error: 'Use the rich text editor to edit this page.' }, { status: 409 });
      }
      // Update existing text
      const changed = await prisma.chapterText.updateMany({
        where: { id: existingText.id, version: existingText.version, deletedAt: null },
        data: {
          content,
          version: existingText.version + 1,
        },
      });
      if (!changed.count) return NextResponse.json({ error: 'Page changed. Reload before saving.' }, { status: 409 });
      chapterText = await prisma.chapterText.findUniqueOrThrow({ where: { id: existingText.id } });
    } else {
      // Create new text
      chapterText = await prisma.chapterText.create({
        data: {
          chapterId: chapterId,
          authorId: session.user.id,
          content,
          swipeDirection: chapter.book.swipeDirection,
        },
      });
    }

    await markChapterContentChanged(chapterId, chapter.bookId);

    return NextResponse.json(chapterText);
  } catch (error) {
    console.error('Error updating chapter text:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
