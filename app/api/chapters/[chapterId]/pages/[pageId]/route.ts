import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { markChapterContentChanged } from '@/lib/chapter-content-revision';
import { uploadImage } from '@/lib/file-upload';
import { deleteUploadedAsset, mediaAssetCreateData } from '@/lib/media-assets';
import { MAX_TEXT_PAGE_CHARS } from '@/lib/config/upload-limits';
import { RichTextError, readPageBody, saveRichPage } from '@/lib/rich-text/save-page';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string; pageId: string }> },
) {
  const { chapterId, pageId } = await params;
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

    const bookType = chapter.book.type;

    if (bookType === 'IMAGE') {
      // Check if it's an image upload (FormData) or just metadata update
      const contentType = request.headers.get('content-type');

      if (contentType?.includes('multipart/form-data')) {
        // Handle image replacement
        const formData = await request.formData();
        const file = formData.get('image') as File;
        const optimize = formData.get('optimize') === 'true';

        if (!file) {
          return NextResponse.json(
            { error: 'Image file is required' },
            { status: 400 },
          );
        }

        // Get the page belonging to this chapter.
        const existingPage = await prisma.chapterPage.findFirst({
          where: { id: pageId, chapterId, deletedAt: null },
        });

        if (!existingPage) {
          return NextResponse.json(
            { error: 'Page not found' },
            { status: 404 },
          );
        }

        // Upload new image (optionally resized + compressed on the server)
        const uploadResult = await uploadImage(
          file,
          chapter.bookId,
          chapterId,
          {
            optimize,
          },
        );

        if (!uploadResult.success) {
          return NextResponse.json(
            { error: uploadResult.error },
            { status: 400 },
          );
        }

        // Update page
        let updatedPage;
        try {
          updatedPage = await prisma.$transaction(async (tx) => {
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
            return tx.chapterPage.update({
              where: { id: pageId, deletedAt: null },
              data: {
                imagePath: uploadResult.filePath!,
                mediaAssetId: asset.id,
                version: existingPage.version + 1,
              },
            });
          });
        } catch (error) {
          await deleteUploadedAsset(uploadResult.filePath!);
          throw error;
        }

        await deleteUploadedAsset(existingPage.imagePath);

        await markChapterContentChanged(chapterId, chapter.bookId);

        return NextResponse.json(updatedPage);
      } else {
        return NextResponse.json(
          { error: 'Invalid request format' },
          { status: 400 },
        );
      }
    } else if (bookType === 'TEXT') {
      // Handle text content update
      const body = await readPageBody(request);
      const { content } = body;
      if (body.documentJson !== undefined) {
        const updated = await saveRichPage({
          chapterId, pageId, expectedVersion: Number(body.expectedVersion), document: body.documentJson,
        });
        return NextResponse.json(updated);
      }

      if (typeof content !== 'string' || !content.trim()) {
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

      const existingText = await prisma.chapterText.findFirst({
        where: { id: pageId, chapterId, deletedAt: null },
      });

      if (!existingText) {
        return NextResponse.json({ error: 'Page not found' }, { status: 404 });
      }
      if (existingText.documentJson != null) {
        return NextResponse.json({ error: 'Use the rich text editor to edit this page.' }, { status: 409 });
      }

      // Update text content
      const changed = await prisma.chapterText.updateMany({
        where: { id: pageId, chapterId, version: existingText.version, deletedAt: null },
        data: {
          content: content.trim(),
          version: existingText.version + 1,
        },
      });
      if (!changed.count) return NextResponse.json({ error: 'Page changed. Reload before saving.' }, { status: 409 });
      const updatedText = await prisma.chapterText.findUniqueOrThrow({ where: { id: pageId } });

      await markChapterContentChanged(chapterId, chapter.bookId);

      return NextResponse.json(updatedText);
    } else {
      return NextResponse.json({ error: 'Unsupported book type' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof RichTextError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Error updating page:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ chapterId: string; pageId: string }> },
) {
  const { chapterId, pageId } = await params;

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

    const bookType = chapter.book.type;

    if (bookType === 'IMAGE') {
      // Delete image page
      const page = await prisma.chapterPage.findFirst({
        where: { id: pageId, chapterId, deletedAt: null },
      });

      if (!page) {
        return NextResponse.json({ error: 'Page not found' }, { status: 404 });
      }

      // Keep the row and image so the page can be restored from the archive.
      await prisma.chapterPage.update({
        where: { id: pageId },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
    } else {
      // Delete text page
      const textPage = await prisma.chapterText.findFirst({
        where: { id: pageId, chapterId, deletedAt: null },
      });

      if (!textPage) {
        return NextResponse.json({ error: 'Page not found' }, { status: 404 });
      }

      await prisma.chapterText.update({
        where: { id: pageId },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
    }

    await markChapterContentChanged(chapterId, chapter.bookId);

    return NextResponse.json({ message: 'Page moved to Archive' });
  } catch (error) {
    console.error('Error deleting page:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    );
  }
}
