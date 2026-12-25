import path from 'path';

// Mount this directory on persistent storage in production.
export const textAssetDirectory = () =>
  path.resolve(process.env.TEXT_ASSET_DIR || path.join(process.cwd(), 'storage', 'text-assets'));

export const assetFilePath = (fileName: string) => {
  if (!/^[a-zA-Z0-9_-]+\.webp$/.test(fileName)) throw new Error('Invalid asset filename');
  return path.join(textAssetDirectory(), fileName);
};
