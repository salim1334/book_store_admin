-- Existing text pages remain readable until explicitly edited.
ALTER TABLE `chapter_texts` ADD COLUMN `documentJson` JSON NULL;

CREATE TABLE `text_assets` (
  `id` VARCHAR(191) NOT NULL,
  `bookId` VARCHAR(191) NOT NULL,
  `fileName` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `text_assets_bookId_idx`(`bookId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
ALTER TABLE `text_assets` ADD CONSTRAINT `text_assets_bookId_fkey`
  FOREIGN KEY (`bookId`) REFERENCES `books`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
