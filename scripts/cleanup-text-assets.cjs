// Dry run by default. Run with --apply only after reviewing the candidate count.
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { DeleteObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const fs = require('fs/promises');
const path = require('path');
const db = new PrismaClient();
const directory = path.resolve(process.env.TEXT_ASSET_DIR || path.join(process.cwd(), 'storage', 'text-assets'));
const s3 = new S3Client({ region: process.env.AWS_REGION });
const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
const apply = process.argv.includes('--apply');

function references(value, src) {
  if (!value || typeof value !== 'object') return false;
  if (value.type === 'image' && value.attrs?.src === src) return true;
  return Array.isArray(value.content) && value.content.some(child => references(child, src));
}

async function main() {
  const candidates = await db.textAsset.findMany({ where: { createdAt: { lt: cutoff } } });
  let unused = 0;
  for (const asset of candidates) {
    const remove = await db.$transaction(async tx => {
      const locked = await tx.$queryRaw`SELECT id FROM text_assets WHERE id = ${asset.id} FOR UPDATE`;
      if (!locked.length) return false;
      const pages = await tx.chapterText.findMany({
        where: { chapter: { bookId: asset.bookId } },
        select: { documentJson: true },
      });
      if (pages.some(page => references(page.documentJson?.doc, '/api/text-assets/' + asset.id))) return false;
      if (apply) await tx.textAsset.delete({ where: { id: asset.id } });
      return true;
    });
    if (!remove) continue;
    unused++;
    if (apply && /^[a-zA-Z0-9_-]+\.webp$/.test(asset.fileName)) {
      try {
        await fs.unlink(path.join(directory, asset.fileName));
      } catch (error) {
        if (error.code === 'ENOENT') {
          await s3.send(new DeleteObjectCommand({
            Bucket: process.env.AWS_S3_BUCKET,
            Key: `text-assets/${asset.fileName}`,
          })).catch(() => console.error('Could not remove S3 asset', asset.id));
        } else {
          console.error('Could not remove local asset', asset.id);
        }
      }
    }
  }
  let orphans = 0;
  const files = await fs.readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const file of files) {
    if (!file.isFile() || !/^[a-f0-9-]{36}\.webp$/.test(file.name)) continue;
    const fullPath = path.join(directory, file.name);
    const stat = await fs.stat(fullPath);
    if (stat.mtime >= cutoff || await db.textAsset.findFirst({ where: { fileName: file.name }, select: { id: true } })) continue;
    orphans++;
    if (apply) await fs.unlink(fullPath);
  }
  console.log(`${apply ? 'Removed' : 'Unused candidates'}: ${unused}; orphan files: ${orphans}`);
}
main().catch(error => { console.error('Asset cleanup failed:', error.code || error.message); process.exitCode = 1; })
  .finally(() => db.$disconnect());
