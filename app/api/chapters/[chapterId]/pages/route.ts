import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { markChapterContentChanged } from '@/lib/chapter-content-revision';
import { uploadImage } from '@/lib/file-upload';
import { deleteUploadedAsset, mediaAssetCreateData } from '@/lib/media-assets';
import { MAX_TEXT_PAGE_CHARS } from '@/lib/config/upload-limits';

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
        texts: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'asc' },
        },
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

    // Return appropriate pages based on book type
    const pages = chapter.book.type === 'PDF' ? [] :
      chapter.book.type === 'IMAGE' ? chapter.pages : chapter.texts;

    return NextResponse.json({ pages, bookType: chapter.book.type });
  } catch (error) {
    console.error('Error fetching pages:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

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

    // Verify chapter ownership
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
      include: {
        book: true,
        pages: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'desc' },
          take: 1,
        },
        texts: {
          where: { deletedAt: null },
          orderBy: { orderIndex: 'desc' },
          take: 1,
        },
      },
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

    const bookType = chapter.book.type;

    if (bookType === 'PDF') {
      return NextResponse.json({ error: 'PDF books use the book PDF, not chapter pages.' }, { status: 400 });
    }

    if (bookType === 'IMAGE') {
      // Handle image upload
      const formData = await request.formData();
      const file = formData.get('image') as File;
      const optimize = formData.get('optimize') === 'true';

      if (!file) {
        return NextResponse.json(
          { error: 'Image file is required' },
          { status: 400 },
        );
      }

      // Upload image (optionally resized + compressed on the server)
      const uploadResult = await uploadImage(file, chapter.bookId, chapterId, {
        optimize,
      });

      if (!uploadResult.success) {
        return NextResponse.json(
          { error: uploadResult.error },
          { status: 400 },
        );
      }

      // Get next order index
      const nextOrderIndex =
        chapter.pages.length > 0 ? chapter.pages[0].orderIndex + 1 : 0;

      // Create ChapterPage
      let page;
      try {
        page = await prisma.$transaction(async (tx) => {
          const asset = await tx.mediaAsset.create({
            data: mediaAssetCreateData({
              ownerId: chapter.book.authorId,
              filePath: uploadResult.filePath!,
              type: 'IMAGE',
              fileName: uploadResult.fileName ?? file.name,
              mimeType: uploadResult.mimeType ?? file.type,
              fileSizeBytes: uploadResult.fileSizeBytes ?? file.size,
            }),
            select: { id: true },
          });
          return tx.chapterPage.create({
            data: {
              chapterId: chapterId,
              authorId: session.user.id,
              imagePath: uploadResult.filePath!,
              mediaAssetId: asset.id,
              orderIndex: nextOrderIndex,
              swipeDirection: chapter.book.swipeDirection,
            },
          });
        });
      } catch (error) {
        await deleteUploadedAsset(uploadResult.filePath!);
        throw error;
      }

      await markChapterContentChanged(chapterId, chapter.bookId);

      return NextResponse.json(page, { status: 201 });
    } else {
      // Handle text content
      const body = await request.json();
      const { content } = body;

      if (typeof content !== 'string') {
        return NextResponse.json(
          { error: 'Content is required' },
          { status: 400 },
        );
      }

      if (content.trim().length > MAX_TEXT_PAGE_CHARS) {
        return NextResponse.json(
          {
            error: `Page content exceeds the ${MAX_TEXT_PAGE_CHARS} character limit. Please create an additional page for the remaining text.`,
          },
          { status: 400 },
        );
      }

      // Get next order index
      const nextOrderIndex =
        chapter.texts.length > 0 ? chapter.texts[0].orderIndex + 1 : 0;

      // Create ChapterText
      const textPage = await prisma.chapterText.create({
        data: {
          chapterId: chapterId,
          authorId: session.user.id,
          content: content.trim(),
          orderIndex: nextOrderIndex,
          swipeDirection: chapter.book.swipeDirection,
        },
      });

      await markChapterContentChanged(chapterId, chapter.bookId);

      return NextResponse.json(textPage, { status: 201 });
    }
  } catch (error) {
    console.error('Error creating page:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
