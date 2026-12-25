-- Add independently playable audio parts.
CREATE TABLE `book_audio_parts` (
    `id` VARCHAR(191) NOT NULL,
    `bookId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `audioPath` VARCHAR(191) NOT NULL,
    `orderIndex` INTEGER NOT NULL,
    `timingLinks` JSON NULL,
    `pageRange` JSON NULL,
    INDEX `book_audio_parts_bookId_orderIndex_idx` (`bookId`, `orderIndex`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `book_audio_parts` ADD CONSTRAINT `book_audio_parts_bookId_fkey`
    FOREIGN KEY (`bookId`) REFERENCES `books`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
