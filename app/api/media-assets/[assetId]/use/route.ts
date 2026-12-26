import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { markChapterContentChanged } from '@/lib/chapter-content-revision';
import { deleteUploadedAsset } from '@/lib/media-assets';
import { publicAssetUrl } from '@/lib/storage/s3';

type UseTarget = 'book-cover' | 'book-pdf' | 'chapter-page' | 'chapter-audio' | 'text-image';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ assetId: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { assetId } = await params;
    const asset = await prisma.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset) return NextResponse.json({ error: 'Media asset not found.' }, { status: 404 });
    if (asset.archivedAt) return NextResponse.json({ error: 'Restore this asset before using it.' }, { status: 409 });

    const body = await request.json();
    const target = body.target as UseTarget;
    const url = publicAssetUrl(asset.objectKey);
    const requireType = (expected: 'IMAGE' | 'AUDIO' | 'PDF') => {
      if (asset.type !== expected) throw new Error(`Choose an ${expected.toLowerCase()} asset for this field.`);
    };
    const canUseFor = (ownerId: string) => asset.ownerId === ownerId;

    if (target === 'book-cover' || target === 'book-pdf') {
      const bookId = typeof body.bookId === 'string' ? body.bookId : '';
      const book = await prisma.book.findFirst({ where: { id: bookId, deletedAt: null } });
      if (!book) return NextResponse.json({ error: 'Book not found.' }, { status: 404 });
      if (session.user.role !== 'SUPER_ADMIN' && book.authorId !== session.user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!canUseFor(book.authorId)) return NextResponse.json({ error: 'Assets can only be reused by their owner.' }, { status: 403 });

      if (target === 'book-cover') {
        requireType('IMAGE');
        const updated = await prisma.book.update({
          where: { id: book.id },
          data: {
            coverImage: url,
            coverAssetId: asset.id,
            version: { increment: 1 },
            ...(book.status === 'PUBLISHED' && { status: 'UNPUBLISHED_CHANGES' }),
          },
          select: { coverImage: true, version: true, status: true },
        });
        if (book.coverImage && book.coverImage !== url) await deleteUploadedAsset(book.coverImage);
        return NextResponse.json(updated);
      }

      requireType('PDF');
      if (book.type !== 'PDF') return NextResponse.json({ error: 'Book must be a PDF type.' }, { status: 400 });
      const updated = await prisma.book.update({
        where: { id: book.id },
        data: {
          pdfPath: url,
          pdfAssetId: asset.id,
          version: { increment: 1 },
          ...(book.status === 'PUBLISHED' && { status: 'UNPUBLISHED_CHANGES' }),
        },
        select: { pdfPath: true, version: true, status: true },
      });
      if (book.pdfPath && book.pdfPath !== url) await deleteUploadedAsset(book.pdfPath);
      return NextResponse.json(updated);
    }

    if (target === 'chapter-page' || target === 'chapter-audio') {
      const chapterId = typeof body.chapterId === 'string' ? body.chapterId : '';
      const chapter = await prisma.chapter.findFirst({
        where: { id: chapterId, deletedAt: null },
        include: { book: true },
      });
      if (!chapter || chapter.book.deletedAt) return NextResponse.json({ error: 'Chapter not found.' }, { status: 404 });
      if (session.user.role !== 'SUPER_ADMIN' && chapter.book.authorId !== session.user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!canUseFor(chapter.book.authorId)) return NextResponse.json({ error: 'Assets can only be reused by their owner.' }, { status: 403 });

      if (target === 'chapter-page') {
        requireType('IMAGE');
        if (chapter.book.type !== 'IMAGE') return NextResponse.json({ error: 'Image assets require an IMAGE book.' }, { status: 400 });
        const pageId = typeof body.pageId === 'string' ? body.pageId : '';
        const result = await prisma.$transaction(async (tx) => {
          if (pageId) {
            const page = await tx.chapterPage.findFirst({ where: { id: pageId, chapterId, deletedAt: null } });
            if (!page) throw new Error('Page not found.');
            const updated = await tx.chapterPage.update({
              where: { id: page.id },
              data: { imagePath: url, mediaAssetId: asset.id, version: page.version + 1 },
            });
            return { page: updated, oldPath: page.imagePath };
          }
          const last = await tx.chapterPage.findFirst({
              where: { chapterId, deletedAt: null }, orderBy: { orderIndex: 'desc' }, select: { orderIndex: true },
          });
          const created = await tx.chapterPage.create({
            data: {
              chapterId,
              authorId: chapter.book.authorId,
              imagePath: url,
              mediaAssetId: asset.id,
              orderIndex: (last?.orderIndex ?? -1) + 1,
              swipeDirection: chapter.book.swipeDirection,
            },
          });
          return { page: created, oldPath: null };
        });
        if (result.oldPath && result.oldPath !== url) await deleteUploadedAsset(result.oldPath);
        await markChapterContentChanged(chapterId, chapter.bookId);
        return NextResponse.json(result.page, { status: pageId ? 200 : 201 });
      }

      requireType('AUDIO');
      let oldPath: string | null = null;
      const audio = await prisma.$transaction(async (tx) => {
        const existing = await tx.chapterAudio.findFirst({
          where: { chapterId, deletedAt: null }, orderBy: { createdAt: 'desc' },
        });
        oldPath = existing?.audioPath ?? null;
        const saved = existing
          ? await tx.chapterAudio.update({
              where: { id: existing.id },
              data: { audioPath: url, mediaAssetId: asset.id, version: existing.version + 1 },
            })
          : await tx.chapterAudio.create({
              data: { chapterId, authorId: chapter.book.authorId, audioPath: url, mediaAssetId: asset.id },
            });
        if (chapter.book.status === 'PUBLISHED') {
          await tx.book.update({
            where: { id: chapter.bookId },
            data: { status: 'UNPUBLISHED_CHANGES', version: { increment: 1 } },
          });
        }
        return saved;
      });
      if (oldPath && oldPath !== url) await deleteUploadedAsset(oldPath);
      return NextResponse.json(audio);
    }

    if (target === 'text-image') {
      requireType('IMAGE');
      const bookId = typeof body.bookId === 'string' ? body.bookId : '';
      const book = await prisma.book.findFirst({ where: { id: bookId, deletedAt: null, type: 'TEXT' } });
      if (!book) return NextResponse.json({ error: 'Text book not found.' }, { status: 404 });
      if (session.user.role !== 'SUPER_ADMIN' && book.authorId !== session.user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!canUseFor(book.authorId)) return NextResponse.json({ error: 'Assets can only be reused by their owner.' }, { status: 403 });
      const textAsset = await prisma.textAsset.create({
        data: { bookId, fileName: asset.fileName, mediaAssetId: asset.id },
        select: { id: true },
      });
      return NextResponse.json({ src: `/api/text-assets/${textAsset.id}` }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported reuse target.' }, { status: 400 });
  } catch (error) {
    if (error instanceof Error && /asset|book|page|chapter|image|audio|pdf/i.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Could not reuse media asset:', error);
    return NextResponse.json({ error: 'Could not reuse this media asset.' }, { status: 500 });
  }
}
