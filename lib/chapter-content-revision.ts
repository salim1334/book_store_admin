import { prisma } from '@/lib/db';

/** Mobile caches chapters by revision, including edits to individual blocks. */
export async function markChapterContentChanged(chapterId: string, bookId: string) {
  await prisma.$transaction([
    prisma.chapter.update({
      where: { id: chapterId },
      data: { version: { increment: 1 } },
    }),
    prisma.book.updateMany({
      where: { id: bookId, status: 'PUBLISHED' },
      data: { status: 'UNPUBLISHED_CHANGES', version: { increment: 1 } },
    }),
  ]);
}
