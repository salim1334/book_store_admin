'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { BookOpen, Edit, Trash2 } from 'lucide-react';
import { getBookStatusBadge, formatDate } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export function BookCard({ book }: { book: any }) {
  const router = useRouter();
  const statusBadge = getBookStatusBadge(book.status);

  const handleDelete = async () => {
    try {
      const response = await fetch(`/api/books/${book.id}`, { method: 'DELETE' });
      if (response.ok) {
        toast.success('Book moved to Archive.');
        router.refresh();
        return;
      }
      const error = await response.json();
      toast.error(error.error || 'Failed to delete book.');
      return false;
    } catch (error) {
      console.error('Error deleting book:', error);
      toast.error('An error occurred while deleting the book.');
      return false;
    }
  };

  return (
    <Card
      key={book.id}
      className="overflow-hidden hover:shadow-lg transition-shadow"
    >
      <div className="aspect-3/4 bg-linear-to-br from-muted to-muted-foreground/20 relative">
        {book.coverImage ? (
          <img
            src={book.coverImage}
            alt={book.title}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex items-center justify-center h-full">
            <BookOpen className="h-16 w-16 text-muted-foreground" />
          </div>
        )}
        <div className="absolute top-3 right-3 flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
          <Badge className={statusBadge.className}>{statusBadge.label}</Badge>
          <Badge variant={book.isComplete ? 'secondary' : 'outline'} className="bg-background/90">
            {book.isComplete ? 'Finished' : 'Unfinished'}
          </Badge>
        </div>
      </div>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <CardTitle className="line-clamp-1">{book.title}</CardTitle>
            <CardDescription className="line-clamp-2 mt-1">
              {book.description || 'No description'}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Type:</span>
            <span className="font-medium">{book.type}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">Category:</span>
            <span className="font-medium" dir="auto">{book.category?.nameEn ?? 'Unassigned'}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Chapters:</span>
            <span className="font-medium">{book._count.chapters}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Updated:</span>
            <span className="font-medium">{formatDate(book.updatedAt)}</span>
          </div>

          {book.author && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Author:</span>
              <span className="font-medium">{book.author.name}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-3 border-t">
            <Link
              href={`/dashboard/books/${book.id}`}
              className="flex-1 min-w-0"
            >
              <Button variant="outline" className="h-11 w-full" size="sm">
                <Edit className="mr-2 h-4 w-4" />
                Edit
              </Button>
            </Link>
            <ConfirmDialog
              title={`Move "${book.title}" to Archive?`}
              description="The book will move to Archive. Restore it any time from the Archive page."
              confirmLabel="Move to Archive"
              destructive
              onConfirm={handleDelete}
              trigger={(
                <Button variant="outline" size="sm" className="h-11 min-w-11 text-destructive hover:text-destructive" aria-label={`Move ${book.title} to Archive`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
