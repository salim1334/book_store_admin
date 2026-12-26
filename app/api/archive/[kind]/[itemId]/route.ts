import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { deleteUploadedAsset, mediaAssetUsageCount } from '@/lib/media-assets';
import { publicAssetUrl } from '@/lib/storage/s3';

type ArchiveKind = 'book' | 'chapter' | 'image-page' | 'text-page' | 'chapter-audio' | 'media';

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ kind: string; itemId: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { kind, itemId } = await params;
    const supportedKinds: ArchiveKind[] = ['book', 'chapter', 'image-page', 'text-page', 'chapter-audio', 'media'];
    if (!supportedKinds.includes(kind as ArchiveKind)) {
      return NextResponse.json({ error: 'Unsupported archive item.' }, { status: 400 });
    }

    const archiveKind = kind as ArchiveKind;
    const userId = session.user.id;
    const isSuperAdmin = session.user.role === 'SUPER_ADMIN';

    if (archiveKind === 'book') {
      const book = await prisma.book.findUnique({ where: { id: itemId }, select: { authorId: true, deletedAt: true } });
      if (!book || !book.deletedAt) return NextResponse.json({ error: 'Archived book not found.' }, { status: 404 });
      if (!isSuperAdmin && book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      await prisma.book.delete({ where: { id: itemId } });
      return NextResponse.json({ deleted: true });
    }

    if (archiveKind === 'chapter') {
      const chapter = await prisma.chapter.findUnique({ where: { id: itemId }, include: { book: { select: { authorId: true } } } });
      if (!chapter || !chapter.deletedAt) return NextResponse.json({ error: 'Archived chapter not found.' }, { status: 404 });
      if (!isSuperAdmin && chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      await prisma.chapter.delete({ where: { id: itemId } });
      return NextResponse.json({ deleted: true });
    }

    if (archiveKind === 'image-page') {
      const page = await prisma.chapterPage.findUnique({
        where: { id: itemId },
        include: { chapter: { include: { book: { select: { authorId: true } } } } },
      });
      if (!page || !page.deletedAt) return NextResponse.json({ error: 'Archived image page not found.' }, { status: 404 });
      if (!isSuperAdmin && page.chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      await prisma.chapterPage.delete({ where: { id: itemId } });
      return NextResponse.json({ deleted: true });
    }

    if (archiveKind === 'text-page') {
      const page = await prisma.chapterText.findUnique({
        where: { id: itemId },
        include: { chapter: { include: { book: { select: { authorId: true } } } } },
      });
      if (!page || !page.deletedAt) return NextResponse.json({ error: 'Archived text page not found.' }, { status: 404 });
      if (!isSuperAdmin && page.chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      await prisma.chapterText.delete({ where: { id: itemId } });
      return NextResponse.json({ deleted: true });
    }

    if (archiveKind === 'chapter-audio') {
      const audio = await prisma.chapterAudio.findUnique({
        where: { id: itemId },
        include: { chapter: { include: { book: { select: { authorId: true } } } } },
      });
      if (!audio || !audio.deletedAt) return NextResponse.json({ error: 'Archived audio not found.' }, { status: 404 });
      if (!isSuperAdmin && audio.chapter.book.authorId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      await prisma.chapterAudio.delete({ where: { id: itemId } });
      return NextResponse.json({ deleted: true });
    }

    const asset = await prisma.mediaAsset.findUnique({ where: { id: itemId } });
    if (!asset || !asset.archivedAt) return NextResponse.json({ error: 'Archived media file not found.' }, { status: 404 });
    if (!isSuperAdmin && asset.ownerId !== userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const usageCount = await mediaAssetUsageCount(itemId);
    if (usageCount && usageCount > 0) {
      return NextResponse.json({
        error: `This file is still used by ${usageCount} content item${usageCount === 1 ? '' : 's'}. Remove or permanently delete those references first.`,
        usageCount,
      }, { status: 409 });
    }
    const removed = await deleteUploadedAsset(publicAssetUrl(asset.objectKey));
    if (!removed) {
      return NextResponse.json({ error: 'The stored file could not be removed. Try again.' }, { status: 502 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('Could not permanently delete archived item:', error);
    return NextResponse.json({ error: 'Could not permanently delete this archived item.' }, { status: 500 });
  }
}
