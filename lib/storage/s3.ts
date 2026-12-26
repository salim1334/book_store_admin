import { DeleteObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getServerEnv } from '@/lib/env';

let client: S3Client | undefined;

function getS3Client() {
  if (!client) client = new S3Client({ region: getServerEnv().AWS_REGION });
  return client;
}

function encodeObjectKey(key: string) {
  return key.split('/').map(encodeURIComponent).join('/');
}

export function publicAssetUrl(key: string) {
  if (assetObjectKey(key) !== key) throw new Error('Invalid S3 media object key.');
  const { ASSET_BASE_URL } = getServerEnv();
  return `${ASSET_BASE_URL.replace(/\/$/, '')}/${encodeObjectKey(key)}`;
}

/** Returns an object key only for paths owned by this app's S3 media bucket. */
export function assetObjectKey(assetPath: string): string | null {
  let pathValue = assetPath;
  if (/^https?:\/\//i.test(assetPath)) {
    try {
      const parsed = new URL(assetPath);
      const base = new URL(getServerEnv().ASSET_BASE_URL);
      if (parsed.origin !== base.origin) return null;
      pathValue = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    } catch {
      return null;
    }
  } else {
    // Leading-slash /uploads paths are legacy files on local disk.
    if (assetPath.startsWith('/')) return null;
    pathValue = assetPath.split(/[?#]/, 1)[0];
  }

  if (!/^(uploads|text-assets)\/[a-zA-Z0-9_./-]+$/.test(pathValue)) return null;
  if (pathValue.split('/').some((segment) => segment === '.' || segment === '..')) return null;
  return pathValue;
}

export async function putAssetObject(key: string, body: Buffer, contentType: string) {
  if (assetObjectKey(key) !== key) throw new Error('Invalid S3 media object key.');
  const { AWS_S3_BUCKET } = getServerEnv();
  await new Upload({
    client: getS3Client(),
    params: {
      Bucket: AWS_S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    },
    queueSize: 3,
    partSize: 8 * 1024 * 1024,
    leavePartsOnError: false,
  }).done();
}

export async function deleteAssetObject(assetPath: string) {
  const key = assetObjectKey(assetPath);
  if (!key) return false;
  await getS3Client().send(new DeleteObjectCommand({
    Bucket: getServerEnv().AWS_S3_BUCKET,
    Key: key,
  }));
  return true;
}

export async function headAssetObject(assetPath: string): Promise<number | null> {
  const key = assetObjectKey(assetPath);
  if (!key) return null;
  const result = await getS3Client().send(new HeadObjectCommand({
    Bucket: getServerEnv().AWS_S3_BUCKET,
    Key: key,
  }));
  return result.ContentLength ?? null;
}
