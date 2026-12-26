import { stat } from 'fs/promises';
import path from 'path';
import { type NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { assetFilePath } from '@/lib/rich-text/assets';
import { headAssetObject } from '@/lib/storage/s3';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SizeResult = { bytes: number; complete: boolean };

async function localAssetSize(source: string): Promise<SizeResult> {
  try {
    const textAsset = /^\/api\/text-assets\/([a-zA-Z0-9_-]+)$/.exec(source);
    if (textAsset) {
      const asset = await prisma.textAsset.findUnique({
        where: { id: textAsset[1] },
        select: { fileName: true },
      });
      if (!asset) return { bytes: 0, complete: false };
      try {
        return { bytes: (await stat(assetFilePath(asset.fileName))).size, complete: true };
      } catch {
        const bytes = await headAssetObject(`text-assets/${asset.fileName}`);
        return bytes === null ? { bytes: 0, complete: false } : { bytes, complete: true };
      }
    }

    // Retain local metadata checks for legacy uploads, then use S3 for CDN URLs.
    if (source.startsWith('/uploads/')) {
      const publicRoot = path.resolve(process.cwd(), 'public');
      const file = path.resolve(publicRoot, `.${source.split('?')[0]}`);
      if (file.startsWith(`${publicRoot}${path.sep}`)) {
        try {
          return { bytes: (await stat(file)).size, complete: true };
        } catch {
          // The file may be a new S3 upload on the CDN-backed deployment.
        }
      }
    }

    const bytes = await headAssetObject(source);
    return bytes === null ? { bytes: 0, complete: false } : { bytes, complete: true };
  } catch {
    return { bytes: 0, complete: false };
  }
}

function textAssetSources(value: unknown, sources = new Set<string>()): Set<string> {
  if (!value || typeof value !== 'object') return sources;
  if (Array.isArray(value)) {
    for (const child of value) textAssetSources(child, sources);
    return sources;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.src === 'string' && /^\/api\/text-assets\/[a-zA-Z0-9_-]+$/.test(record.src)) {
    sources.add(record.src);
  }
  for (const child of Object.values(record)) textAssetSources(child, sources);
  return sources;
}

async function sizeOfAssets(sources: Iterable<string>): Promise<SizeResult> {
  let bytes = 0;
  let complete = true;
  for (const source of new Set(sources)) {
    const result = await localAssetSize(source);
    bytes += result.bytes;
    complete = complete && result.complete;
  }
  return { bytes, complete };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> },
) {
  const { bookId } = await params;
  try {
    const book = await prisma.book.findUnique({
      where: { id: bookId, author: { isActive: true } },
      include: {
        audioParts: { select: { audioPath: true } },
        chapters: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'asc' },
          include: {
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
        },
      },
    });
    if (!book) return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    if (book.deletedAt || book.isHidden || book.status !== 'PUBLISHED') {
      const normalizedStatus = book.status.toUpperCase().replace(/[\s-]+/g, '_');
      const pendingUnpublish = normalizedStatus.includes('UNPUBLISH') && normalizedStatus.includes('CHANGE');
      return NextResponse.json(
        {
          error: pendingUnpublish
            ? 'This book is temporarily unavailable while its publication change is being reviewed.'
            : 'This book is not currently available.',
          code: pendingUnpublish ? 'BOOK_UNPUBLISH_CHANGE' : 'BOOK_UNAVAILABLE',
        },
        { status: 403 },
      );
    }

    const chapterSizes: Record<string, SizeResult> = {};
    let complete = true;
    let bookBytes = 0;
    if (book.coverImage) {
      const coverSize = await localAssetSize(book.coverImage);
      bookBytes += coverSize.bytes;
      complete = complete && coverSize.complete;
    }
    if (book.type === 'PDF') {
      const pdfSource = book.pdfPath || `/uploads/books/${book.id}/book.pdf`;
      const pdfSize = await localAssetSize(pdfSource);
      bookBytes += pdfSize.bytes;
      complete = complete && pdfSize.complete;
      const audioSize = await sizeOfAssets(book.audioParts.map((part) => part.audioPath));
      bookBytes += audioSize.bytes;
      complete = complete && audioSize.complete;
    } else {
      for (const chapter of book.chapters) {
        const wireChapter = {
          id: chapter.id,
          bookId: chapter.bookId,
          bookType: book.type,
          title: chapter.title,
          orderIndex: chapter.orderIndex,
          version: chapter.version,
          pages: book.type === 'IMAGE' ? chapter.pages : null,
          texts: book.type === 'TEXT' ? chapter.texts : null,
          audios: chapter.audios,
        };
        const jsonBytes = Buffer.byteLength(
          JSON.stringify(wireChapter) ?? '',
          'utf8',
        );
        const assets = [
          ...chapter.pages.map((page) => page.imagePath),
          ...chapter.audios.map((audio) => audio.audioPath),
          ...chapter.texts.flatMap((text) => [...textAssetSources(text.documentJson)]),
        ];
        const assetSize = await sizeOfAssets(assets);
        const result = { bytes: jsonBytes + assetSize.bytes, complete: assetSize.complete };
        chapterSizes[chapter.id] = result;
        bookBytes += result.bytes;
        complete = complete && result.complete;
      }
    }

    return NextResponse.json({ bookBytes, complete, chapters: chapterSizes });
  } catch (error) {
    console.error('Error estimating download size:', error);
    return NextResponse.json({ error: 'Could not estimate download size' }, { status: 500 });
  }
}
