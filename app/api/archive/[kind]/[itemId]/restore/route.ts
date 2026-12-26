import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { markChapterContentChanged } from '@/lib/chapter-content-revision';

type ArchiveKind = 'book' | 'chapter' | 'image-page' | 'text-page' | 'chapter-audio';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ kind: string; itemId: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { kind, itemId } = await params;
    if (!['book', 'chapter', 'image-page', 'text-page', 'chapter-audio'].includes(kind)) {
      return NextResponse.json({ error: 'Unsupported archive item.' }, { status: 400 });
    }

    const archiveKind = kind as ArchiveKind;
    const userId = session.user.id;
    const isSuperAdmin = session.user.role === 'SUPER_ADMIN';

    if (archiveKind === 'book') {
      const book = await prisma.book.findUnique({ where: { id: itemId } });
      if (!book || !book.deletedAt) return NextResponse.json({ error: 'Archived book not found.' }, { status: 404 });
      if (!isSuperAdmin && book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      await prisma.book.update({ where: { id: itemId }, data: { deletedAt: null } });
      return NextResponse.json({ restored: true });
    }

    if (archiveKind === 'chapter') {
      const chapter = await prisma.chapter.findUnique({ where: { id: itemId }, include: { book: true } });
      if (!chapter || !chapter.deletedAt) return NextResponse.json({ error: 'Archived chapter not found.' }, { status: 404 });
      if (!isSuperAdmin && chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      if (chapter.book.deletedAt) {
        return NextResponse.json({ error: 'Restore the parent book before restoring this chapter.' }, { status: 409 });
      }
      await prisma.$transaction(async (tx) => {
        await tx.chapter.updateMany({
          where: { bookId: chapter.bookId, deletedAt: null, orderIndex: { gte: chapter.orderIndex } },
          data: { orderIndex: { increment: 1 }, version: { increment: 1 } },
        });
        await tx.chapter.update({ where: { id: itemId }, data: { deletedAt: null } });
        await tx.book.update({ where: { id: chapter.bookId }, data: { isComplete: false } });
      });
      await markChapterContentChanged(chapter.id, chapter.bookId);
      return NextResponse.json({ restored: true });
    }

    if (archiveKind === 'image-page') {
      const page = await prisma.chapterPage.findUnique({ where: { id: itemId }, include: { chapter: { include: { book: true } } } });
      if (!page || !page.deletedAt) return NextResponse.json({ error: 'Archived image page not found.' }, { status: 404 });
      if (!isSuperAdmin && page.chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      if (page.chapter.deletedAt || page.chapter.book.deletedAt) {
        return NextResponse.json({ error: 'Restore the parent book and chapter before restoring this page.' }, { status: 409 });
      }
      await prisma.$transaction(async (tx) => {
        await tx.chapterPage.updateMany({
          where: { chapterId: page.chapterId, deletedAt: null, orderIndex: { gte: page.orderIndex } },
          data: { orderIndex: { increment: 1 }, version: { increment: 1 } },
        });
        await tx.chapterPage.update({ where: { id: itemId }, data: { deletedAt: null, version: { increment: 1 } } });
      });
      await markChapterContentChanged(page.chapterId, page.chapter.bookId);
      return NextResponse.json({ restored: true });
    }

    if (archiveKind === 'chapter-audio') {
      const audio = await prisma.chapterAudio.findUnique({
        where: { id: itemId },
        include: { chapter: { include: { book: true } } },
      });
      if (!audio || !audio.deletedAt) return NextResponse.json({ error: 'Archived audio not found.' }, { status: 404 });
      if (!isSuperAdmin && audio.chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      if (audio.chapter.deletedAt || audio.chapter.book.deletedAt) {
        return NextResponse.json({ error: 'Restore the parent book and chapter before restoring this audio.' }, { status: 409 });
      }
      await prisma.chapterAudio.update({ where: { id: itemId }, data: { deletedAt: null, version: { increment: 1 } } });
      await markChapterContentChanged(audio.chapterId, audio.chapter.bookId);
      return NextResponse.json({ restored: true });
    }

    const page = await prisma.chapterText.findUnique({ where: { id: itemId }, include: { chapter: { include: { book: true } } } });
    if (!page || !page.deletedAt) return NextResponse.json({ error: 'Archived text page not found.' }, { status: 404 });
    if (!isSuperAdmin && page.chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (page.chapter.deletedAt || page.chapter.book.deletedAt) {
      return NextResponse.json({ error: 'Restore the parent book and chapter before restoring this page.' }, { status: 409 });
    }
    await prisma.$transaction(async (tx) => {
      await tx.chapterText.updateMany({
        where: { chapterId: page.chapterId, deletedAt: null, orderIndex: { gte: page.orderIndex } },
        data: { orderIndex: { increment: 1 }, version: { increment: 1 } },
      });
      await tx.chapterText.update({ where: { id: itemId }, data: { deletedAt: null, version: { increment: 1 } } });
    });
    await markChapterContentChanged(page.chapterId, page.chapter.bookId);
    return NextResponse.json({ restored: true });
  } catch (error) {
    console.error('Could not restore archived item:', error);
    return NextResponse.json({ error: 'Could not restore this item.' }, { status: 500 });
  }
}
