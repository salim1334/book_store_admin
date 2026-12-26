import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Plus, BookOpen } from 'lucide-react';
import { BookCard } from '@/components/books/book-card';
import { categoryPublicFields } from '@/lib/book-categories';
import { EmptyState } from '@/components/ui/empty-state';

async function getBooks(userId: string) {
  return prisma.book.findMany({
    where: {
      authorId: userId,
      deletedAt: null,
    },
    include: {
      category: { select: categoryPublicFields },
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

export default async function BooksPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  const books = await getBooks(session.user.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            My Books
          </h1>
          <p className="text-muted-foreground mt-1">
            Create and manage your book collection
          </p>
        </div>
        <Link href="/dashboard/books/new" className="w-full md:w-auto">
          <Button className="h-11 w-full md:w-auto">
            <Plus className="mr-2 h-4 w-4" />
            Create Book
          </Button>
        </Link>
      </div>

      {books.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={<BookOpen className="h-8 w-8" />}
              title="No books yet"
              description="Create your first book, then add chapters, content, images, and audio."
              action={(
                <Link href="/dashboard/books/new">
                  <Button size="lg" className="min-h-11">
                    <Plus className="h-5 w-5" />
                    Create your first book
                  </Button>
                </Link>
              )}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {books.map((book) => (
            <BookCard key={book.id} book={book} />
          ))}
        </div>
      )}
    </div>
  );
}
