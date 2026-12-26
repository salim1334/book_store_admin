ALTER TABLE `chapter_pages`
  ADD COLUMN `deletedAt` DATETIME(3) NULL,
  ADD INDEX `chapter_pages_deletedAt_idx` (`deletedAt`);

ALTER TABLE `chapter_texts`
  ADD COLUMN `deletedAt` DATETIME(3) NULL,
  ADD INDEX `chapter_texts_deletedAt_idx` (`deletedAt`);
