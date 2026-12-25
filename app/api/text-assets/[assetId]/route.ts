import { readFile } from 'fs/promises';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { assetFilePath } from '@/lib/rich-text/assets';

export async function GET(_request: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params;
  const asset = await prisma.textAsset.findUnique({
    where: { id: assetId }, include: { book: { include: { author: { select: { isActive: true } } } } },
  });
  if (!asset || asset.book.deletedAt) return new NextResponse(null, { status: 404 });
  const publicBook = asset.book.status === 'PUBLISHED' && !asset.book.isHidden && asset.book.author.isActive;
  if (!publicBook) {
    const session = await auth();
    if (!session?.user || (session.user.id !== asset.book.authorId && session.user.role !== 'SUPER_ADMIN'))
      return new NextResponse(null, { status: 404 });
  }
  try {
    const bytes = await readFile(assetFilePath(asset.fileName));
    return new NextResponse(new Uint8Array(bytes), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch { return new NextResponse(null, { status: 404 }); }
}
