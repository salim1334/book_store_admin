import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { uploadAudio, uploadImage, uploadPdf } from '@/lib/file-upload';
import { deleteUploadedAsset, mediaAssetCreateData } from '@/lib/media-assets';
import { publicAssetUrl } from '@/lib/storage/s3';

const pageSize = 40;
const mediaTypes = ['IMAGE', 'AUDIO', 'PDF'] as const;

function stringTags(value: Prisma.JsonValue) {
  return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === 'string') : [];
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const params = request.nextUrl.searchParams;
    const search = (params.get('search') ?? '').trim().slice(0, 100);
    const requestedType = params.get('type');
    const type = mediaTypes.find((candidate) => candidate === requestedType);
    const tag = (params.get('tag') ?? '').trim().replace(/^#/, '').toLowerCase().slice(0, 32);
    const includeArchived = params.get('archived') === 'true';
    const page = Math.max(1, Math.min(10000, Number(params.get('page')) || 1));

    const where: Prisma.MediaAssetWhereInput = {
      ...(session.user.role !== 'SUPER_ADMIN' && { ownerId: session.user.id }),
      ...(type && { type }),
      ...(!includeArchived && { archivedAt: null }),
      ...(search && {
        OR: [
          { fileName: { contains: search } },
          { objectKey: { contains: search } },
        ],
      }),
      ...(tag && { tags: { array_contains: [tag] } }),
    };

    const [total, rows] = await prisma.$transaction([
      prisma.mediaAsset.count({ where }),
      prisma.mediaAsset.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          owner: { select: { name: true } },
          coverBooks: { select: { id: true, title: true }, take: 5 },
          pdfBooks: { select: { id: true, title: true }, take: 5 },
          textAssets: { select: { book: { select: { id: true, title: true } } }, take: 5 },
          chapterPages: {
            select: {
              orderIndex: true,
              chapter: { select: { title: true, book: { select: { title: true } } } },
            },
            take: 5,
          },
          chapterAudios: {
            select: { chapter: { select: { title: true, book: { select: { title: true } } } } },
            take: 5,
          },
          bookAudioParts: {
            select: { title: true, book: { select: { title: true } } },
            take: 5,
          },
          _count: { select: {
            coverBooks: true,
            pdfBooks: true,
            textAssets: true,
            chapterPages: true,
            chapterAudios: true,
            bookAudioParts: true,
          } },
        },
      }),
    ]);

    const assets = rows.map((asset) => {
      const usageLabels = [
        ...asset.coverBooks.map((book) => `Cover · ${book.title}`),
        ...asset.pdfBooks.map((book) => `PDF · ${book.title}`),
        ...asset.textAssets.map(({ book }) => `Text image · ${book.title}`),
        ...asset.chapterPages.map((pageAsset) => `Page ${pageAsset.orderIndex + 1} · ${pageAsset.chapter.book.title} / ${pageAsset.chapter.title}`),
        ...asset.chapterAudios.map(({ chapter }) => `Audio · ${chapter.book.title} / ${chapter.title}`),
        ...asset.bookAudioParts.map((part) => `Audio part · ${part.book.title} / ${part.title}`),
      ];
      const usageCount = Object.values(asset._count).reduce((sum, count) => sum + count, 0);
      return {
        id: asset.id,
        ownerId: asset.ownerId,
        ownerName: asset.owner.name,
        type: asset.type,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        fileSizeBytes: Number(asset.fileSizeBytes),
        width: asset.width,
        height: asset.height,
        durationSeconds: asset.durationSeconds,
        tags: stringTags(asset.tags),
        archivedAt: asset.archivedAt,
        createdAt: asset.createdAt,
        publicUrl: publicAssetUrl(asset.objectKey),
        usageCount,
        usageLabels,
        hasMoreUsages: usageCount > usageLabels.length,
      };
    });

    return NextResponse.json({ assets, total, page, pageSize, hasMore: page * pageSize < total });
  } catch (error) {
    console.error('Could not list media assets:', error);
    return NextResponse.json({ error: 'Could not load the media library.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
      return NextResponse.json({ error: 'Expected multipart form data.' }, { status: 400 });
    }
    const form = await request.formData();
    const file = form.get('file');
    const requestedType = form.get('type');
    const type = mediaTypes.find((candidate) => candidate === requestedType);
    if (!type) return NextResponse.json({ error: 'Choose an image, audio, or PDF type.' }, { status: 400 });
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: 'Choose a file to upload.' }, { status: 400 });

    const upload = type === 'IMAGE'
      ? await uploadImage(file, session.user.id, 'library')
      : type === 'AUDIO'
        ? await uploadAudio(file, session.user.id, 'library')
        : await uploadPdf(file, session.user.id);
    if (!upload.success || !upload.filePath) {
      return NextResponse.json({ error: upload.error || 'Could not upload this file.' }, { status: 400 });
    }

    const rawTags = form.get('tags');
    const tags = typeof rawTags === 'string'
      ? [...new Set(rawTags.split(',').map((value) => value.trim().replace(/^#/, '').toLowerCase().slice(0, 32)).filter(Boolean))].slice(0, 20)
      : [];
    try {
      const asset = await prisma.mediaAsset.create({
        data: { ...mediaAssetCreateData({
          ownerId: session.user.id,
          filePath: upload.filePath,
          type,
          fileName: upload.fileName ?? file.name,
          mimeType: upload.mimeType ?? file.type,
          fileSizeBytes: upload.fileSizeBytes ?? file.size,
        }), tags },
        select: { id: true, type: true, fileName: true, fileSizeBytes: true },
      });
      return NextResponse.json({
        ...asset,
        fileSizeBytes: Number(asset.fileSizeBytes),
        publicUrl: publicAssetUrl(mediaAssetCreateData({
          ownerId: session.user.id,
          filePath: upload.filePath,
          type,
          fileName: upload.fileName ?? file.name,
          mimeType: upload.mimeType ?? file.type,
          fileSizeBytes: upload.fileSizeBytes ?? file.size,
        }).objectKey),
        tags,
      }, { status: 201 });
    } catch (error) {
      await deleteUploadedAsset(upload.filePath);
      throw error;
    }
  } catch (error) {
    console.error('Could not upload media asset:', error);
    return NextResponse.json({ error: 'Could not add this file to the media library.' }, { status: 500 });
  }
}
