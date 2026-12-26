import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { validateAudioTimings } from '@/lib/audio-timing';
import type { ChapterText, ChapterPage } from '@prisma/client';
import { RichTextError } from '@/lib/rich-text/save-page';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        book: true,
        pages: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'asc' },
        },
        texts: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
        audios: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!chapter || chapter.deletedAt || chapter.book.deletedAt) {
      return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
    }

    // Check authorization
    if (
      session.user.role !== 'SUPER_ADMIN' &&
      chapter.book.authorId !== session.user.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.json(chapter);
  } catch (error) {
    console.error('Error fetching chapter:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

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
    const { title, audioPath } = body;
    const pages = chapter.book.type === 'PDF' ? [] : body.pages;

    if (typeof title !== 'string' || !title.trim() || !Array.isArray(pages)) {
      return NextResponse.json({ error: 'A title and valid pages are required' }, { status: 400 });
    }

    const hasAudio = !!audioPath;
    const timingError = validateAudioTimings(pages, hasAudio);
    if (timingError) {
      return NextResponse.json({ error: timingError }, { status: 400 });
    }

    // Use a transaction to ensure all updates are atomic
    const updatedChapter = await prisma.$transaction(async (tx) => {
      // 1. Update Chapter Title
      const newChapter = await tx.chapter.update({
        where: { id: chapterId },
        data: {
          title: title.trim(),
          version: { increment: 1 },
        },
        include: { book: true },
      });

      // 2. Update Pages (Text or Image) in a type-safe way
      const incomingPageIds = new Set(pages.map((p: { id: string }) => p.id));

      if (newChapter.book.type === 'TEXT') {
        const existingPages = await tx.chapterText.findMany({
          where: { chapterId, deletedAt: null },
        });
        const existingById = new Map(existingPages.map(page => [page.id, page]));
        if (incomingPageIds.size !== pages.length ||
            pages.some((page: { id: string }) => !existingById.has(page.id)))
          throw new RichTextError('A page does not belong to this chapter.', 400);
        for (const page of existingPages) {
          const incoming = pages.find((p: { id: string }) => p.id === page.id);
          if (incoming?.version != null && incoming.version !== page.version)
            throw new RichTextError('A page changed. Reload the chapter before saving.', 409);
          if (page.documentJson != null &&
              (!incoming || incoming.content !== page.content || incoming.version !== page.version))
            throw new RichTextError('A rich page changed. Reload the chapter before saving.', 409);
        }
        const pagesToDelete = existingPages.filter(
          (p) => !incomingPageIds.has(p.id),
        );

        for (const page of pagesToDelete) {
          const deleted = await tx.chapterText.updateMany({
            where: { id: page.id, chapterId, version: page.version, deletedAt: null },
            data: { deletedAt: new Date(), version: { increment: 1 } },
          });
          if (!deleted.count) throw new RichTextError('A page changed. Reload before saving.', 409);
        }

        for (let i = 0; i < pages.length; i++) {
          const pageData = pages[i];
          const existing = existingById.get(pageData.id)!;
          const changed = await tx.chapterText.updateMany({
            where: { id: existing.id, chapterId, version: existing.version },
            data: {
              ...(existing.documentJson == null ? { content: pageData.content || '' } : {}),
              orderIndex: i,
              audioStartTime: hasAudio ? pageData.audioStartTime : null,
              audioEndTime: hasAudio ? pageData.audioEndTime : null,
              version: { increment: 1 },
            },
          });
          if (!changed.count) throw new RichTextError('A page changed. Reload before saving.', 409);
        }
      } else if (newChapter.book.type === 'IMAGE') {
        const existingPages = await tx.chapterPage.findMany({
          where: { chapterId, deletedAt: null },
        });
        const pagesToDelete = existingPages.filter(
          (p) => !incomingPageIds.has(p.id),
        );

        for (const page of pagesToDelete) {
          await tx.chapterPage.update({
            where: { id: page.id },
            data: { deletedAt: new Date(), version: { increment: 1 } },
          });
        }

        for (let i = 0; i < pages.length; i++) {
          const pageData = pages[i];
          await tx.chapterPage.upsert({
            where: { id: pageData.id },
            create: {
              id: pageData.id,
              imagePath: pageData.imagePath || '',
              orderIndex: i,
              chapterId: chapterId,
              authorId: session.user.id,
              audioStartTime: hasAudio ? pageData.audioStartTime : null,
              audioEndTime: hasAudio ? pageData.audioEndTime : null,
            },
            update: {
              imagePath: pageData.imagePath || '',
              orderIndex: i,
              audioStartTime: hasAudio ? pageData.audioStartTime : null,
              audioEndTime: hasAudio ? pageData.audioEndTime : null,
              deletedAt: null,
            },
          });
        }
      }

      // 3. Update Audio
      const existingAudio = audioPath === undefined ? null : await tx.chapterAudio.findFirst({
        where: { chapterId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      });

      if (audioPath) {
        if (existingAudio) {
          await tx.chapterAudio.update({
            where: { id: existingAudio.id },
            data: { audioPath },
          });
        } else {
          await tx.chapterAudio.create({
            data: {
              chapterId: chapterId,
              authorId: session.user.id,
              audioPath,
            },
          });
        }
      } else if (existingAudio) {
        await tx.chapterAudio.update({ where: { id: existingAudio.id }, data: { deletedAt: new Date(), version: { increment: 1 } } });
      }

      // 4. Update Book Status if needed
      if (newChapter.book.status === 'PUBLISHED') {
        await tx.book.update({
          where: { id: newChapter.bookId },
          data: {
            status: 'UNPUBLISHED_CHANGES',
            version: { increment: 1 },
          },
        });
      }

      return newChapter;
    });

    // Refetch the full chapter data to return to the client
    const finalChapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        book: true,
        pages: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
        texts: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
        audios: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
      },
    });

    return NextResponse.json(finalChapter);
  } catch (error) {
    if (error instanceof RichTextError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error saving chapter:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: { book: true },
    });

    if (!chapter || chapter.deletedAt || chapter.book.deletedAt) {
      return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
    }

    // Check authorization
    if (
      session.user.role !== 'SUPER_ADMIN' &&
      chapter.book.authorId !== session.user.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const { title, orderIndex } = body;

    const updatedChapter = await prisma.chapter.update({
      where: { id: chapterId },
      data: {
        ...(title && { title }),
        ...(orderIndex !== undefined && { orderIndex }),
        version: chapter.version + 1,
      },
    });

    // Update book version if published
    if (chapter.book.status === 'PUBLISHED') {
      await prisma.book.update({
        where: { id: chapter.bookId },
        data: {
          status: 'UNPUBLISHED_CHANGES',
          version: chapter.book.version + 1,
        },
      });
    }

    return NextResponse.json(updatedChapter);
  } catch (error) {
    console.error('Error updating chapter:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string }> },
) {
  const { chapterId } = await params;
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: { book: true },
    });

    if (!chapter || chapter.deletedAt || chapter.book.deletedAt) {
      return NextResponse.json({ error: 'Chapter not found' }, { status: 404 });
    }

    // Check authorization
    if (
      session.user.role !== 'SUPER_ADMIN' &&
      chapter.book.authorId !== session.user.id
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.chapter.update({
        where: { id: chapterId },
        data: { deletedAt: new Date() },
      });
      await tx.book.update({
        where: { id: chapter.bookId },
        data: {
          isComplete: false,
          ...(chapter.book.status === 'PUBLISHED' ? {
            status: 'UNPUBLISHED_CHANGES',
            version: { increment: 1 },
          } : {}),
        },
      });
    });

    return NextResponse.json({ message: 'Chapter moved to Archive' });
  } catch (error) {
    console.error('Error deleting chapter:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
