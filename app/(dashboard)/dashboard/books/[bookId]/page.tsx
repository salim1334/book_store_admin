import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { BookEditor } from '@/components/books/book-editor';
import { categoryPublicFields } from '@/lib/book-categories';

async function getBook(bookId: string, userId: string, userRole: string) {
  const book = await prisma.book.findUnique({
    where: { id: bookId },
    include: {
      category: { select: categoryPublicFields },
      author: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      chapters: {
        where: { deletedAt: null },
        orderBy: { orderIndex: 'asc' },
        include: {
          pages: {
            where: { deletedAt: null },
            orderBy: { orderIndex: 'asc' },
          },
          texts: { where: { deletedAt: null }, orderBy: { orderIndex: 'asc' } },
          audios: { where: { deletedAt: null } },
        },
      },
    },
  });

  if (!book || book.deletedAt) {
    return null;
  }

  // Check authorization
  if (userRole !== 'SUPER_ADMIN' && book.authorId !== userId) {
    return null;
  }

  return book;
}

export default async function BookEditPage({
  params,
}: {
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = await params;
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  const book = await getBook(bookId, session.user.id, session.user.role);

  if (!book || book.deletedAt) {
    redirect('/dashboard/books');
  }

  return <BookEditor book={book} />;
}
