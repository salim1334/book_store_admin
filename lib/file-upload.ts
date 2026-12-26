import { unlink } from 'fs/promises';
import { randomUUID } from 'crypto';
import { existsSync } from 'fs';
import path from 'path';
import { assetObjectKey, deleteAssetObject, publicAssetUrl, putAssetObject } from './storage/s3';

import {
  MAX_AUDIO_SIZE_BYTES,
  MAX_IMAGE_SIZE_BYTES,
  uploadLimits,
  isSupportedAudioType,
  isSupportedImageType,
} from './config/upload-limits';

// Backward-compatible exports (used by existing code/tests).
// Prefer importing from `lib/config/upload-limits.ts` directly in new code.
export const ALLOWED_IMAGE_TYPES = uploadLimits.supportedImageTypes;
export const ALLOWED_AUDIO_TYPES = uploadLimits.supportedAudioTypes;
export const MAX_IMAGE_SIZE = MAX_IMAGE_SIZE_BYTES;
export const MAX_AUDIO_SIZE = MAX_AUDIO_SIZE_BYTES;

export interface UploadResult {
  success: boolean;
  filePath?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  error?: string;
}

export const MAX_PDF_SIZE_BYTES = 100 * 1024 * 1024;

/** Store a full-book PDF under a unique key so CDN caches never serve an older replacement. */
export async function uploadPdf(file: File, bookId: string): Promise<UploadResult> {
  if (!/^[a-zA-Z0-9_-]+$/.test(bookId)) {
    return { success: false, error: 'Invalid book ID.' };
  }
  if (file.size < 5 || file.size > MAX_PDF_SIZE_BYTES) {
    return { success: false, error: 'PDF must be between 5 bytes and 100 MB.' };
  }
  const header = Buffer.from(await file.slice(0, 5).arrayBuffer());
  if (header.toString('ascii') !== '%PDF-') {
    return { success: false, error: 'The uploaded file is not a PDF.' };
  }
  try {
    const key = `uploads/books/${bookId}/book-${randomUUID()}.pdf`;
    await putAssetObject(key, Buffer.from(await file.arrayBuffer()), 'application/pdf');
    return {
      success: true,
      filePath: publicAssetUrl(key),
      fileName: file.name,
      mimeType: 'application/pdf',
      fileSizeBytes: file.size,
    };
  } catch (error) {
    console.error('Error uploading PDF:', error);
    return { success: false, error: 'Failed to upload the PDF to cloud storage.' };
  }
}

export interface UploadImageOptions {
  /**
   * When true, the image is re-encoded as compressed WebP on the server
   * before saving. The original dimensions are preserved.
   * Optional: falls back to the original file if optimization fails
   * (e.g. `sharp` is not installed).
   */
  optimize?: boolean;
}

/**
 * Compress an image buffer as WebP using sharp (if available) while keeping
 * the original dimensions. Returns the optimized buffer and the new file
 * extension, or null when optimization is unavailable/fails so callers can
 * fall back to the original.
 */
async function optimizeImageBuffer(
  buffer: Buffer,
): Promise<{ buffer: Buffer; ext: string } | null> {
  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    const optimized = await sharp(buffer)
      .rotate() // respect EXIF orientation
      .webp({ quality: uploadLimits.imageOptimizeQuality })
      .toBuffer();
    return { buffer: optimized, ext: '.webp' };
  } catch (error) {
    console.warn(
      'Image optimization skipped (sharp unavailable or failed):',
      error,
    );
    return null;
  }
}

/**
 * Validate file type
 */
export function validateFileType(file: File, allowedTypes: string[]): boolean {
  return allowedTypes.includes(file.type);
}

/**
 * Validate file size
 */
export function validateFileSize(file: File, maxSize: number): boolean {
  return file.size <= maxSize;
}

/**
 * Generate unique filename
 */
export function generateUniqueFilename(originalName: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 15);
  const ext = path.extname(originalName);
  const nameWithoutExt = path.basename(originalName, ext);
  const sanitizedName = nameWithoutExt
    .replace(/[^a-zA-Z0-9]/g, '_')
    .substring(0, 50);
  return `${sanitizedName}_${timestamp}_${random}${ext}`;
}

/**
 * Upload image file
 */
export async function uploadImage(
  file: File,
  bookId: string,
  identifier: string, // e.g., chapterId or 'cover'
  options: UploadImageOptions = {},
): Promise<UploadResult> {
  try {
    if (!/^[a-zA-Z0-9_-]+$/.test(bookId) || !/^[a-zA-Z0-9_-]+$/.test(identifier)) {
      return { success: false, error: 'Invalid image destination.' };
    }

    // Validate file type
    if (!isSupportedImageType(file.type)) {
      return {
        success: false,
        error: `Invalid file type. Supported: ${uploadLimits.supportedImageTypes.join(
          ', ',
        )}`,
      };
    }

    // Validate file size
    if (!validateFileSize(file, MAX_IMAGE_SIZE_BYTES)) {
      return {
        success: false,
        error: `File size exceeds ${
          MAX_IMAGE_SIZE_BYTES / 1024 / 1024
        }MB limit.`,
      };
    }

    // Convert File to Buffer
    const bytes = await file.arrayBuffer();
    let buffer = Buffer.from(bytes);

    // Optional server-side optimization (compress to WebP, keep original size)
    let filename = generateUniqueFilename(file.name);
    if (options.optimize) {
      const optimized = await optimizeImageBuffer(buffer);
      if (optimized) {
        buffer = Buffer.from(optimized.buffer);
        filename = filename.replace(path.extname(filename), optimized.ext);
      }
    }

    const key = `uploads/images/${bookId}/${identifier}/${filename}`;
    const contentType = filename.endsWith('.webp') ? 'image/webp' : file.type;
    await putAssetObject(key, buffer, contentType);
    return {
      success: true,
      filePath: publicAssetUrl(key),
      fileName: file.name,
      mimeType: contentType,
      fileSizeBytes: buffer.length,
    };
  } catch (error) {
    console.error('Error uploading image:', error);
    return {
      success: false,
      error: 'Failed to upload image. Please try again.',
    };
  }
}

/**
 * Upload audio file
 */
export async function uploadAudio(
  file: File,
  bookId: string,
  chapterId: string,
): Promise<UploadResult> {
  try {
    if (!/^[a-zA-Z0-9_-]+$/.test(bookId) || !/^[a-zA-Z0-9_-]+$/.test(chapterId)) {
      return { success: false, error: 'Invalid audio destination.' };
    }

    // Validate file type
    if (!isSupportedAudioType(file.type)) {
      return {
        success: false,
        error: `Invalid file type. Supported: ${uploadLimits.supportedAudioTypes.join(
          ', ',
        )}`,
      };
    }

    // Validate file size
    if (!validateFileSize(file, MAX_AUDIO_SIZE_BYTES)) {
      return {
        success: false,
        error: `File size exceeds ${
          MAX_AUDIO_SIZE_BYTES / 1024 / 1024
        }MB limit.`,
      };
    }

    // Generate unique filename
    const filename = generateUniqueFilename(file.name);

    // Convert File to Buffer
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const key = `uploads/audio/${bookId}/${chapterId}/${filename}`;
    await putAssetObject(key, buffer, file.type || 'application/octet-stream');
    return {
      success: true,
      filePath: publicAssetUrl(key),
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      fileSizeBytes: buffer.length,
    };
  } catch (error) {
    console.error('Error uploading audio:', error);
    return {
      success: false,
      error: 'Failed to upload audio. Please try again.',
    };
  }
}

/**
 * Delete a cloud asset or a legacy local upload.
 */
export async function deleteFile(relativePath: string): Promise<boolean> {
  try {
    if (assetObjectKey(relativePath)) {
      return await deleteAssetObject(relativePath);
    }

    // Keep cleanup support for files created before the S3 switch.
    const normalized = relativePath.replace(/\\/g, '/');
    if (!/^\/?uploads\/[a-zA-Z0-9_./-]+$/.test(normalized)) return false;
    const filePath = path.join(process.cwd(), 'public', relativePath);
    const publicRoot = path.resolve(process.cwd(), 'public');
    const resolved = path.resolve(filePath);
    if (resolved.startsWith(`${publicRoot}${path.sep}`) && existsSync(resolved)) {
      await unlink(resolved);
      return true;
    }
    return false;
  } catch (error) {
    console.error('Error deleting file:', error);
    return false;
  }
}
