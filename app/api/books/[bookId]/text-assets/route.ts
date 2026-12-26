import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { deleteUploadedAsset, mediaAssetCreateData } from '@/lib/media-assets';
import { putAssetObject } from '@/lib/storage/s3';

export async function POST(request: NextRequest, { params }: { params: Promise<{ bookId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { bookId } = await params;
  const book = await prisma.book.findUnique({ where: { id: bookId } });
  if (!book || book.deletedAt || book.type !== 'TEXT')
    return NextResponse.json({ error: 'Text book not found' }, { status: 404 });
  if (book.authorId !== session.user.id && session.user.role !== 'SUPER_ADMIN')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  let fileName: string | undefined;
  try {
    if (Number(request.headers.get('content-length') ?? 0) > 6 * 1024 * 1024)
      return NextResponse.json({ error: 'Image request is too large.' }, { status: 413 });
    const form = await request.formData();
    const file = form.get('image');
    if (!(file instanceof File) || file.size > 5 * 1024 * 1024 || file.size === 0)
      return NextResponse.json({ error: 'Choose an image up to 5 MB.' }, { status: 400 });
    const buffer = Buffer.from(await file.arrayBuffer());
    const image = sharp(buffer, { limitInputPixels: 25_000_000 });
    const metadata = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? ''))
      return NextResponse.json({ error: 'Use JPEG, PNG or WebP.' }, { status: 400 });
    const { data: output, info: outputInfo } = await image.rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    fileName = randomUUID() + '.webp';
    const objectKey = `text-assets/${fileName}`;
    await putAssetObject(objectKey, output, 'image/webp');
    const asset = await prisma.$transaction(async (tx) => {
      const mediaAsset = await tx.mediaAsset.create({
        data: mediaAssetCreateData({
          ownerId: book.authorId,
          filePath: objectKey,
          type: 'IMAGE',
          fileName: file.name,
          mimeType: 'image/webp',
          fileSizeBytes: output.length,
          width: outputInfo.width,
          height: outputInfo.height,
        }),
        select: { id: true },
      });
      return tx.textAsset.create({
        data: { bookId, fileName: fileName!, mediaAssetId: mediaAsset.id },
      });
    });
    return NextResponse.json({ src: '/api/text-assets/' + asset.id }, { status: 201 });
  } catch (error) {
    if (fileName) await deleteUploadedAsset(`text-assets/${fileName}`).catch(() => false);
    console.error('Text asset upload failed', error);
    return NextResponse.json({ error: 'Could not upload this image.' }, { status: 400 });
  }
}
