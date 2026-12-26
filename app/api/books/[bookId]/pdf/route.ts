import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { MAX_PDF_SIZE_BYTES, uploadPdf } from '@/lib/file-upload';
import { deleteUploadedAsset, mediaAssetCreateData } from '@/lib/media-assets';

export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ bookId: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { bookId } = await params;
    const book = await prisma.book.findFirst({ where: { id: bookId, deletedAt: null } });
    if (!book) return NextResponse.json({ error: 'Book not found' }, { status: 404 });
    if (session.user.role !== 'SUPER_ADMIN' && book.authorId !== session.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (book.type !== 'PDF') {
      return NextResponse.json({ error: 'Book must be a PDF type.' }, { status: 400 });
    }
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data')) {
      return NextResponse.json({ error: 'Expected multipart form data.' }, { status: 400 });
    }
    const length = Number(request.headers.get('content-length'));
    if (length > MAX_PDF_SIZE_BYTES + 1024 * 1024) {
      return NextResponse.json({ error: 'PDF exceeds the 100 MB limit.' }, { status: 413 });
    }
    if (!request.body) {
      return NextResponse.json({ error: 'A PDF file is required.' }, { status: 400 });
    }
    let bytes = 0;
    let tooLarge = false;
    const limited = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > MAX_PDF_SIZE_BYTES + 1024 * 1024) {
          tooLarge = true;
          controller.error(new Error('Upload exceeds limit'));
        } else {
          controller.enqueue(chunk);
        }
      },
    }));
    let form: FormData;
    try {
      form = await new Response(limited, {
        headers: { 'content-type': request.headers.get('content-type')! },
      }).formData();
    } catch {
      return NextResponse.json(
        { error: tooLarge ? 'PDF exceeds the 100 MB limit.' : 'Invalid multipart form data.' },
        { status: tooLarge ? 413 : 400 },
      );
    }
    const file = form.get('pdf');
    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'A PDF file is required.' }, { status: 400 });
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      return NextResponse.json({ error: 'PDF exceeds the 100 MB limit.' }, { status: 413 });
    }
    const upload = await uploadPdf(file, book.id);
    if (!upload.success || !upload.filePath) {
      return NextResponse.json({ error: upload.error }, { status: 400 });
    }
    let updated;
    try {
      updated = await prisma.$transaction(async (tx) => {
        const current = await tx.book.findUniqueOrThrow({ where: { id: book.id } });
        const asset = await tx.mediaAsset.create({
          data: mediaAssetCreateData({
            ownerId: book.authorId,
            filePath: upload.filePath!,
            type: 'PDF',
            fileName: upload.fileName ?? file.name,
            mimeType: upload.mimeType ?? 'application/pdf',
            fileSizeBytes: upload.fileSizeBytes ?? file.size,
          }),
          select: { id: true },
        });
        return tx.book.update({
          where: { id: book.id },
          data: {
            pdfPath: upload.filePath,
            pdfAssetId: asset.id,
            version: { increment: 1 },
            ...(current.status === 'PUBLISHED' && { status: 'UNPUBLISHED_CHANGES' }),
          },
          select: { pdfPath: true, status: true, version: true },
        });
      });
    } catch (error) {
      await deleteUploadedAsset(upload.filePath);
      throw error;
    }
    if (book.pdfPath) await deleteUploadedAsset(book.pdfPath);
    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error uploading book PDF:', error);
    return NextResponse.json({ error: 'Failed to upload PDF.' }, { status: 500 });
  }
}
