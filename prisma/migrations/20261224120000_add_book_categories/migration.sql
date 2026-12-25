CREATE TABLE `categories` (
  `id` VARCHAR(191) NOT NULL,
  `nameAm` VARCHAR(100) NOT NULL,
  `nameAr` VARCHAR(100) NOT NULL,
  `nameEn` VARCHAR(100) NOT NULL,
  `nameAmKey` CHAR(64) NOT NULL,
  `nameArKey` CHAR(64) NOT NULL,
  `nameEnKey` CHAR(64) NOT NULL,
  `isSystem` BOOLEAN NOT NULL DEFAULT false,
  `sortOrder` INTEGER NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE INDEX `categories_nameAmKey_key`(`nameAmKey`),
  UNIQUE INDEX `categories_nameArKey_key`(`nameArKey`),
  UNIQUE INDEX `categories_nameEnKey_key`(`nameEnKey`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `category_audit` (
  `id` VARCHAR(191) NOT NULL,
  `actorId` VARCHAR(191) NOT NULL,
  `categoryId` VARCHAR(191) NOT NULL,
  `action` VARCHAR(16) NOT NULL,
  `details` JSON NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `category_audit_categoryId_createdAt_idx`(`categoryId`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `books` ADD COLUMN `categoryId` VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL;
CREATE INDEX `books_categoryId_idx` ON `books`(`categoryId`);
ALTER TABLE `books` ADD CONSTRAINT `books_categoryId_fkey`
  FOREIGN KEY (`categoryId`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO `categories` (`id`, `nameAm`, `nameAr`, `nameEn`, `nameAmKey`, `nameArKey`, `nameEnKey`, `isSystem`, `sortOrder`, `updatedAt`) VALUES
  ('builtin_aqeedah', 'ዐቂዳ', 'العقيدة', 'Aqeedah', SHA2('ዐቂዳ', 256), SHA2('العقيدة', 256), SHA2('aqeedah', 256), true, 1, CURRENT_TIMESTAMP(3)),
  ('builtin_fiqh', 'ፊቅህ', 'الفقه', 'Fiqh', SHA2('ፊቅህ', 256), SHA2('الفقه', 256), SHA2('fiqh', 256), true, 2, CURRENT_TIMESTAMP(3)),
  ('builtin_hadith', 'ሐዲስ', 'الحديث', 'Hadith', SHA2('ሐዲስ', 256), SHA2('الحديث', 256), SHA2('hadith', 256), true, 3, CURRENT_TIMESTAMP(3)),
  ('builtin_manhaj', 'መንሃጅ', 'المنهج', 'Manhaj', SHA2('መንሃጅ', 256), SHA2('المنهج', 256), SHA2('manhaj', 256), true, 4, CURRENT_TIMESTAMP(3)),
  ('builtin_nahw_sarf', 'ነህውና ሶርፍ', 'النحو والصرف', 'Arabic Grammar', SHA2('ነህውና ሶርፍ', 256), SHA2('النحو والصرف', 256), SHA2('arabic grammar', 256), true, 5, CURRENT_TIMESTAMP(3)),
  ('builtin_muhadarah', 'ሙሃዶራ', 'المحاضرات', 'Lectures', SHA2('ሙሃዶራ', 256), SHA2('المحاضرات', 256), SHA2('lectures', 256), true, 6, CURRENT_TIMESTAMP(3));
