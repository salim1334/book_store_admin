import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/db';
import { deleteUploadedAsset, mediaAssetUsageCount } from '@/lib/media-assets';
import { publicAssetUrl } from '@/lib/storage/s3';

async function authorizedAsset(assetId: string) {
  const session = await auth();
  if (!session?.user) return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  const asset = await prisma.mediaAsset.findUnique({ where: { id: assetId } });
  if (!asset) return { response: NextResponse.json({ error: 'Media asset not found.' }, { status: 404 }) };
  if (session.user.role !== 'SUPER_ADMIN' && asset.ownerId !== session.user.id) {
    return { response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }
  return { session, asset };
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ assetId: string }> },
) {
  try {
    const { assetId } = await params;
    const result = await authorizedAsset(assetId);
    if (result.response) return result.response;

    const body = await request.json();
    const data: { tags?: string[]; archivedAt?: Date | null } = {};
    if (body.tags !== undefined) {
      if (!Array.isArray(body.tags)) return NextResponse.json({ error: 'Tags must be a list.' }, { status: 400 });
      const normalizedTags: string[] = body.tags
        .filter((tag: unknown): tag is string => typeof tag === 'string')
        .map((tag: string) => tag.trim().replace(/^#/, '').toLowerCase().slice(0, 32))
        .filter((tag: string) => tag.length > 0);
      data.tags = [...new Set<string>(normalizedTags)].slice(0, 20);
    }
    if (body.archived !== undefined) {
      if (typeof body.archived !== 'boolean') return NextResponse.json({ error: 'Archive state must be boolean.' }, { status: 400 });
      data.archivedAt = body.archived ? new Date() : null;
    }
    if (!Object.keys(data).length) return NextResponse.json({ error: 'There is nothing to update.' }, { status: 400 });

    const asset = await prisma.mediaAsset.update({ where: { id: assetId }, data });
    return NextResponse.json({
      id: asset.id,
      tags: Array.isArray(asset.tags) ? asset.tags : [],
      archivedAt: asset.archivedAt,
    });
  } catch (error) {
    console.error('Could not update media asset:', error);
    return NextResponse.json({ error: 'Could not update this media asset.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ assetId: string }> },
) {
  try {
    const { assetId } = await params;
    const result = await authorizedAsset(assetId);
    if (result.response) return result.response;
    if (!result.asset.archivedAt) {
      return NextResponse.json({ error: 'Move this file to Archive before deleting it permanently.' }, { status: 409 });
    }
    const usageCount = await mediaAssetUsageCount(assetId);
    if (usageCount && usageCount > 0) {
      return NextResponse.json({
        error: 'This asset is still used by content. Replace or remove those references first.',
        usageCount,
      }, { status: 409 });
    }
    const removed = await deleteUploadedAsset(publicAssetUrl(result.asset.objectKey));
    if (!removed) {
      return NextResponse.json({
        error: 'This asset is still used by content and cannot be deleted.',
      }, { status: 409 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error('Could not delete media asset:', error);
    return NextResponse.json({ error: 'Could not delete this media asset.' }, { status: 500 });
  }
}
