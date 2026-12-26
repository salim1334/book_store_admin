import { prisma } from '@/lib/db';
import { deleteFile } from '@/lib/file-upload';
import { assetObjectKey } from '@/lib/storage/s3';

export type MediaAssetKind = 'IMAGE' | 'AUDIO' | 'PDF';

export interface MediaAssetUpload {
  ownerId: string;
  filePath: string;
  type: MediaAssetKind;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  width?: number;
  height?: number;
  durationSeconds?: number;
}

const usageCountSelection = {
  coverBooks: true,
  pdfBooks: true,
  textAssets: true,
  chapterPages: true,
  chapterAudios: true,
  bookAudioParts: true,
} as const;

export async function mediaAssetUsageCount(assetId: string) {
  const asset = await prisma.mediaAsset.findUnique({
    where: { id: assetId },
    select: { _count: { select: usageCountSelection } },
  });
  if (!asset) return null;
  return Object.values(asset._count).reduce((total, count) => total + count, 0);
}

/** Build catalog metadata for the immutable S3 object returned by an upload. */
export function mediaAssetCreateData(input: MediaAssetUpload) {
  const objectKey = assetObjectKey(input.filePath);
  if (!objectKey) throw new Error('Uploaded media must be stored in the configured S3 bucket.');
  if (!Number.isSafeInteger(input.fileSizeBytes) || input.fileSizeBytes < 0) {
    throw new Error('Uploaded media has an invalid size.');
  }

  return {
    ownerId: input.ownerId,
    objectKey,
    type: input.type,
    fileName: input.fileName.slice(0, 191) || 'upload',
    mimeType: input.mimeType.slice(0, 127) || 'application/octet-stream',
    fileSizeBytes: BigInt(input.fileSizeBytes),
    ...(input.width && input.width > 0 && { width: input.width }),
    ...(input.height && input.height > 0 && { height: input.height }),
    ...(input.durationSeconds && input.durationSeconds > 0 && { durationSeconds: input.durationSeconds }),
  };
}

/** Remove a replaced S3 object and its catalog row; legacy local paths still work. */
export async function deleteUploadedAsset(filePath: string) {
  const objectKey = assetObjectKey(filePath);
  if (objectKey) {
    const asset = await prisma.mediaAsset.findUnique({
      where: { objectKey },
      select: { id: true, _count: { select: usageCountSelection } },
    });
    if (asset) {
      const usageCount = Object.values(asset._count).reduce((total, count) => total + count, 0);
      if (usageCount > 0) return false;
    }
  }

  const deleted = await deleteFile(filePath);
  if (deleted && objectKey) {
    try {
      await prisma.mediaAsset.deleteMany({ where: { objectKey } });
    } catch (error) {
      console.error('Could not remove media catalog record:', error);
    }
  }
  return deleted;
}
