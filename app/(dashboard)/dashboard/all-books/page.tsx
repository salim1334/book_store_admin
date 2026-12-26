import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { BookCard } from '@/components/books/book-card';
import { categoryPublicFields } from '@/lib/book-categories';
import { EmptyState } from '@/components/ui/empty-state';
import { BookOpen } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

async function getAllBooks() {
  return prisma.book.findMany({
    where: {
      deletedAt: null,
    },
    include: {
      category: { select: categoryPublicFields },
      author: {
        select: {
          name: true,
        },
      },
      _count: {
        select: {
          chapters: true,
        },
      },
    },
    orderBy: {
      updatedAt: 'desc',
    },
  });
}

export default async function AllBooksPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  if (session.user.role !== 'SUPER_ADMIN') {
    redirect('/dashboard');
  }

  const books = await getAllBooks();

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            All Books
          </h1>
          <p className="text-muted-foreground mt-1">
            A collection of all books from all authors on the platform.
          </p>
        </div>
      </div>

      {books.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={<BookOpen className="h-8 w-8" />}
              title="No books have been created yet"
              description="Books created by authors will appear here for platform-wide review."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {books.map((book) => (
            <BookCard key={book.id} book={book} />
          ))}
        </div>
      )}
    </div>
  );
}
