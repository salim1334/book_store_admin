-- Keep current URL fields for public API compatibility while tracking ownership.
ALTER TABLE `books`
  ADD COLUMN `coverAssetId` VARCHAR(191) NULL,
  ADD COLUMN `pdfAssetId` VARCHAR(191) NULL,
  ADD INDEX `books_coverAssetId_idx`(`coverAssetId`),
  ADD INDEX `books_pdfAssetId_idx`(`pdfAssetId`);

ALTER TABLE `text_assets`
  ADD COLUMN `mediaAssetId` VARCHAR(191) NULL,
  ADD INDEX `text_assets_mediaAssetId_idx`(`mediaAssetId`);

ALTER TABLE `book_audio_parts`
  ADD COLUMN `mediaAssetId` VARCHAR(191) NULL,
  ADD INDEX `book_audio_parts_mediaAssetId_idx`(`mediaAssetId`);

ALTER TABLE `chapter_pages`
  ADD COLUMN `mediaAssetId` VARCHAR(191) NULL,
  ADD INDEX `chapter_pages_mediaAssetId_idx`(`mediaAssetId`);

ALTER TABLE `chapter_audios`
  ADD COLUMN `mediaAssetId` VARCHAR(191) NULL,
  ADD INDEX `chapter_audios_mediaAssetId_idx`(`mediaAssetId`);

ALTER TABLE `books` ADD CONSTRAINT `books_coverAssetId_fkey`
  FOREIGN KEY (`coverAssetId`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `books` ADD CONSTRAINT `books_pdfAssetId_fkey`
  FOREIGN KEY (`pdfAssetId`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `text_assets` ADD CONSTRAINT `text_assets_mediaAssetId_fkey`
  FOREIGN KEY (`mediaAssetId`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `book_audio_parts` ADD CONSTRAINT `book_audio_parts_mediaAssetId_fkey`
  FOREIGN KEY (`mediaAssetId`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `chapter_pages` ADD CONSTRAINT `chapter_pages_mediaAssetId_fkey`
  FOREIGN KEY (`mediaAssetId`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `chapter_audios` ADD CONSTRAINT `chapter_audios_mediaAssetId_fkey`
  FOREIGN KEY (`mediaAssetId`) REFERENCES `media_assets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
