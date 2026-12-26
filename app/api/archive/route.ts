import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { publicAssetUrl } from '@/lib/storage/s3';

const archiveTypes = ['books', 'chapters', 'image-pages', 'text-pages', 'audio-narrations', 'media'] as const;
type ArchiveType = (typeof archiveTypes)[number];
const pageSize = 30;

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const requestedType = request.nextUrl.searchParams.get('type');
    const type = archiveTypes.find((candidate) => candidate === requestedType) ?? 'books';
    const page = Math.max(1, Math.min(10000, Number(request.nextUrl.searchParams.get('page')) || 1));
    const skip = (page - 1) * pageSize;
    const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
    const authorScope = isSuperAdmin ? {} : { authorId: session.user.id };
    const ownerScope = isSuperAdmin ? {} : { ownerId: session.user.id };

    const result = await readArchive(type, skip, authorScope, ownerScope);
    return NextResponse.json({
      items: result.items,
      total: result.total,
      page,
      pageSize,
      hasMore: page * pageSize < result.total,
    });
  } catch (error) {
    console.error('Could not load archive:', error);
    return NextResponse.json({ error: 'Could not load archived items.' }, { status: 500 });
  }
}

async function readArchive(
  type: ArchiveType,
  skip: number,
  authorScope: { authorId?: string },
  ownerScope: { ownerId?: string },
) {
  if (type === 'books') {
    const where = { ...authorScope, deletedAt: { not: null } };
    const [total, rows] = await prisma.$transaction([
      prisma.book.count({ where }),
      prisma.book.findMany({
        where,
        orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: {
          author: { select: { name: true } },
          _count: { select: { chapters: { where: { deletedAt: null } } } },
        },
      }),
    ]);
    return {
      total,
      items: rows.map((book) => ({
        id: book.id,
        kind: 'book' as const,
        name: book.title,
        detail: `${book.type} book · ${book._count.chapters} active chapters`,
        deletedAt: book.deletedAt,
        ownerName: book.author.name,
      })),
    };
  }

  if (type === 'chapters') {
    const where = { deletedAt: { not: null }, book: { deletedAt: null, ...authorScope } };
    const [total, rows] = await prisma.$transaction([
      prisma.chapter.count({ where }),
      prisma.chapter.findMany({
        where,
        orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: { book: { select: { title: true, author: { select: { name: true } } } } },
      }),
    ]);
    return {
      total,
      items: rows.map((chapter) => ({
        id: chapter.id,
        kind: 'chapter' as const,
        name: chapter.title,
        detail: `Chapter from ${chapter.book.title}`,
        deletedAt: chapter.deletedAt,
        ownerName: chapter.book.author.name,
      })),
    };
  }

  if (type === 'image-pages') {
    const where = {
      deletedAt: { not: null },
      chapter: { deletedAt: null, book: { deletedAt: null, ...authorScope } },
    };
    const [total, rows] = await prisma.$transaction([
      prisma.chapterPage.count({ where }),
      prisma.chapterPage.findMany({
        where,
        orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: { chapter: { select: { title: true, book: { select: { title: true, author: { select: { name: true } } } } } } },
      }),
    ]);
    return {
      total,
      items: rows.map((pageRow) => ({
        id: pageRow.id,
        kind: 'image-page' as const,
        name: `Image page ${pageRow.orderIndex + 1}`,
        detail: `${pageRow.chapter.book.title} · ${pageRow.chapter.title}`,
        deletedAt: pageRow.deletedAt,
        ownerName: pageRow.chapter.book.author.name,
      })),
    };
  }

  if (type === 'text-pages') {
    const where = {
      deletedAt: { not: null },
      chapter: { deletedAt: null, book: { deletedAt: null, ...authorScope } },
    };
    const [total, rows] = await prisma.$transaction([
      prisma.chapterText.count({ where }),
      prisma.chapterText.findMany({
        where,
        orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: { chapter: { select: { title: true, book: { select: { title: true, author: { select: { name: true } } } } } } },
      }),
    ]);
    return {
      total,
      items: rows.map((pageRow) => ({
        id: pageRow.id,
        kind: 'text-page' as const,
        name: `Text page ${pageRow.orderIndex + 1}`,
        detail: `${pageRow.chapter.book.title} · ${pageRow.chapter.title}`,
        deletedAt: pageRow.deletedAt,
        ownerName: pageRow.chapter.book.author.name,
      })),
    };
  }

  if (type === 'audio-narrations') {
    const where = {
      deletedAt: { not: null },
      chapter: { deletedAt: null, book: { deletedAt: null, ...authorScope } },
    };
    const [total, rows] = await prisma.$transaction([
      prisma.chapterAudio.count({ where }),
      prisma.chapterAudio.findMany({
        where,
        orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
        include: { chapter: { select: { title: true, book: { select: { title: true, author: { select: { name: true } } } } } } },
      }),
    ]);
    return {
      total,
      items: rows.map((audio) => ({
        id: audio.id,
        kind: 'chapter-audio' as const,
        name: 'Audio narration',
        detail: `${audio.chapter.book.title} · ${audio.chapter.title}`,
        deletedAt: audio.deletedAt,
        ownerName: audio.chapter.book.author.name,
      })),
    };
  }

  const where = { ...ownerScope, archivedAt: { not: null } };
  const [total, rows] = await prisma.$transaction([
    prisma.mediaAsset.count({ where }),
    prisma.mediaAsset.findMany({
      where,
      orderBy: [{ archivedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: pageSize,
      include: {
        owner: { select: { name: true } },
        // Include archived references too so their files remain recoverable.
        _count: { select: { coverBooks: true, pdfBooks: true, textAssets: true, chapterPages: true, chapterAudios: true, bookAudioParts: true } },
      },
    }),
  ]);
  return {
    total,
    items: rows.map((asset) => ({
      id: asset.id,
      kind: 'media' as const,
      name: asset.fileName,
      detail: `${asset.type} · ${formatBytes(Number(asset.fileSizeBytes))}`,
      deletedAt: asset.archivedAt,
      ownerName: asset.owner.name,
      publicUrl: publicAssetUrl(asset.objectKey),
      usageCount: Object.values(asset._count).reduce((sum, count) => sum + count, 0),
    })),
  };
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
