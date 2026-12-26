-- Add the reusable media catalog metadata without changing current media URLs.
CREATE TABLE `media_assets` (
  `id` VARCHAR(191) NOT NULL,
  `ownerId` VARCHAR(191) NOT NULL,
  `objectKey` VARCHAR(512) NOT NULL,
  `type` ENUM('IMAGE', 'AUDIO', 'PDF') NOT NULL,
  `fileName` VARCHAR(191) NOT NULL,
  `mimeType` VARCHAR(127) NOT NULL,
  `fileSizeBytes` BIGINT NOT NULL,
  `width` INTEGER NULL,
  `height` INTEGER NULL,
  `durationSeconds` INTEGER NULL,
  `tags` JSON NULL,
  `archivedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `media_assets_objectKey_key`(`objectKey`),
  INDEX `media_assets_ownerId_type_createdAt_idx`(`ownerId`, `type`, `createdAt`),
  INDEX `media_assets_ownerId_archivedAt_idx`(`ownerId`, `archivedAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `media_assets` ADD CONSTRAINT `media_assets_ownerId_fkey`
  FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
