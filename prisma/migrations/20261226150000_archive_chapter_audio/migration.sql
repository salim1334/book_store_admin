ALTER TABLE `chapter_audios`
  ADD COLUMN `deletedAt` DATETIME(3) NULL,
  ADD INDEX `chapter_audios_deletedAt_idx` (`deletedAt`);
