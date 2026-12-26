import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { uploadImage } from '@/lib/file-upload';
import { deleteUploadedAsset, mediaAssetCreateData } from '@/lib/media-assets';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> }
) {
  const { bookId } = await params;
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const book = await prisma.book.findUnique({
      where: { id: bookId },
    });

    if (!book || book.deletedAt) {
      return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    }

    if (session.user.role !== 'SUPER_ADMIN' && book.authorId !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get('coverImage') as File;

    if (!file) {
      return NextResponse.json({ error: 'Image file is required' }, { status: 400 });
    }

    // Upload new image
    const uploadResult = await uploadImage(file, bookId, 'cover');
    if (!uploadResult.success) {
      return NextResponse.json({ error: uploadResult.error }, { status: 400 });
    }

    let updatedBook;
    try {
      updatedBook = await prisma.$transaction(async (tx) => {
        const asset = await tx.mediaAsset.create({
          data: mediaAssetCreateData({
            ownerId: book.authorId,
            filePath: uploadResult.filePath!,
            type: 'IMAGE',
            fileName: uploadResult.fileName ?? file.name,
            mimeType: uploadResult.mimeType ?? file.type,
            fileSizeBytes: uploadResult.fileSizeBytes ?? file.size,
          }),
          select: { id: true },
        });
        return tx.book.update({
          where: { id: bookId },
          data: {
            coverImage: uploadResult.filePath!,
            coverAssetId: asset.id,
            version: { increment: 1 },
            ...(book.status === 'PUBLISHED' && { status: 'UNPUBLISHED_CHANGES' }),
          },
        });
      });
    } catch (error) {
      await deleteUploadedAsset(uploadResult.filePath!);
      throw error;
    }

    if (book.coverImage) await deleteUploadedAsset(book.coverImage);

    return NextResponse.json({
      coverImage: updatedBook.coverImage,
      version: updatedBook.version,
      status: updatedBook.status,
    });
  } catch (error) {
    console.error('Error uploading cover image:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
