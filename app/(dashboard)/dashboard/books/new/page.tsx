'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ArrowLeft, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { CategorySelect } from '@/components/books/category-select';

export default function NewBookPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [pdf, setPdf] = useState<File | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    type: 'TEXT' as 'TEXT' | 'IMAGE' | 'PDF',
    swipeDirection: 'RTL' as 'RTL' | 'LTR',
    isBundled: false,
    categoryId: null as string | null,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formData.type === 'PDF' && (!pdf || pdf.size > 100 * 1024 * 1024)) {
      toast.error('Select a PDF smaller than or equal to 100 MB.');
      return;
    }
    setLoading(true);

    try {
      const response = await fetch('/api/books', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        const book = await response.json();
        if (formData.type === 'PDF' && pdf) {
          const upload = new FormData();
          upload.append('pdf', pdf);
          try {
            const result = await fetch(`/api/books/${book.id}/pdf`, {
              method: 'POST',
              body: upload,
            });
            if (!result.ok) {
              const error = await result.json().catch(() => null);
              throw new Error(error?.error || 'PDF upload failed.');
            }
          } catch (error) {
            toast.error(error instanceof Error ? error.message : 'PDF upload failed.');
            router.push(`/dashboard/books/${book.id}`);
            return;
          }
        }
        toast.success('Book created successfully!');
        router.push(`/dashboard/books/${book.id}`);
      } else {
        const error = await response.json();
        toast.error(error.error || 'Failed to create book');
      }
    } catch (error) {
      console.error('Error creating book:', error);
      toast.error('An error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/books">
          <Button variant="ghost" size="icon" className="h-11 w-11">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Create New Book</h1>
          <p className="mt-1 text-muted-foreground">
            Add a new book to your collection
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Book Details</CardTitle>
          <CardDescription>
            Enter the basic information about your book
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="title">Book Title *</Label>
              <Input
                id="title"
                placeholder="Enter book title"
                value={formData.title}
                onChange={(e) =>
                  setFormData({ ...formData, title: e.target.value })
                }
                required
                disabled={loading}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                className="min-h-[120px]"
                placeholder="Enter book description"
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                disabled={loading}
              />
            </div>
            <CategorySelect value={formData.categoryId} disabled={loading}
              onChange={(categoryId) => setFormData({ ...formData, categoryId })} />

            <div className="space-y-2">
              <Label>Book Type *</Label>
              <div role="group" aria-label="Book type" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  aria-pressed={formData.type === 'TEXT'}
                  onClick={() => setFormData({ ...formData, type: 'TEXT' })}
                  disabled={loading}
                  className={`min-h-11 rounded-lg border-2 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    formData.type === 'TEXT'
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:bg-accent'
                  }`}
                >
                  <div className="font-semibold mb-1">Text Book</div>
                  <div className="text-sm text-muted-foreground">
                    Chapters contain written text content
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={formData.type === 'IMAGE'}
                  onClick={() => setFormData({ ...formData, type: 'IMAGE' })}
                  disabled={loading}
                  className={`min-h-11 rounded-lg border-2 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    formData.type === 'IMAGE'
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:bg-accent'
                  }`}
                >
                  <div className="font-semibold mb-1">Image Book</div>
                  <div className="text-sm text-muted-foreground">
                    Chapters contain page images
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={formData.type === 'PDF'}
                  onClick={() => setFormData({ ...formData, type: 'PDF' })}
                  disabled={loading}
                  className={`min-h-11 rounded-lg border-2 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${formData.type === 'PDF' ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent'}`}
                >
                  <div className="font-semibold mb-1">PDF Book</div>
                  <div className="text-sm text-muted-foreground">Upload a full-book PDF</div>
                </button>
              </div>
            </div>

            {formData.type === 'PDF' && (
              <div className="space-y-2">
                <Label htmlFor="book-pdf">Full-book PDF *</Label>
                <Input
                  id="book-pdf"
                  type="file"
                  accept="application/pdf,.pdf"
                  required
                  disabled={loading}
                  onChange={(e) => setPdf(e.target.files?.[0] ?? null)}
                />
                <p className="text-sm text-muted-foreground">Maximum size 100 MB.</p>
              </div>
            )}

            <div className="space-y-2">
              <Label>Swipe Direction *</Label>
              <div role="group" aria-label="Swipe direction" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={formData.swipeDirection === 'RTL'}
                  onClick={() =>
                    setFormData({ ...formData, swipeDirection: 'RTL' })
                  }
                  disabled={loading}
                  className={`min-h-11 rounded-lg border-2 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    formData.swipeDirection === 'RTL'
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:bg-accent'
                  }`}
                >
                  <div className="font-semibold mb-1">Right to Left (RTL)</div>
                  <div className="text-sm text-muted-foreground">
                    For Arabic, Hebrew, and other RTL languages
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={formData.swipeDirection === 'LTR'}
                  onClick={() =>
                    setFormData({ ...formData, swipeDirection: 'LTR' })
                  }
                  disabled={loading}
                  className={`min-h-11 rounded-lg border-2 p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    formData.swipeDirection === 'LTR'
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:bg-accent'
                  }`}
                >
                  <div className="font-semibold mb-1">Left to Right (LTR)</div>
                  <div className="text-sm text-muted-foreground">
                    For English, Amharic, and other LTR languages
                  </div>
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row">
              <Button className="min-h-11" type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  'Create Book'
                )}
              </Button>
              <Link href="/dashboard/books">
                <Button className="min-h-11" type="button" variant="outline" disabled={loading}>
                  Cancel
                </Button>
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
