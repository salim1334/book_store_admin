'use client';

import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function NewChapterPage() {
  const router = useRouter();
  const params = useParams();
  const bookId = params.bookId as string;
  
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!title.trim()) {
      toast.error('Please enter a chapter title');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/chapters', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bookId,
          title: title.trim(),
        }),
      });

      if (response.ok) {
        const chapter = await response.json();
        toast.success('Chapter created successfully!');
        router.push(`/dashboard/books/${bookId}/chapters/${chapter.id}`);
      } else {
        const error = await response.json();
        toast.error(error.error || 'Failed to create chapter');
      }
    } catch (error) {
      console.error('Error creating chapter:', error);
      toast.error('An error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href={`/dashboard/books/${bookId}`}>
          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Add New Chapter</h1>
          <p className="mt-1 text-muted-foreground">Create a new chapter for your book</p>
        </div>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Chapter Details</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="title">Chapter Title *</Label>
              <Input
                id="title"
                placeholder="e.g., Chapter 1: Introduction"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Give your chapter a descriptive title
              </p>
            </div>

            <div className="flex flex-col gap-3 pt-4 sm:flex-row">
              <Button className="min-h-11" type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  'Create Chapter'
                )}
              </Button>
              <Link href={`/dashboard/books/${bookId}`}>
                <Button className="min-h-11" type="button" variant="outline" disabled={loading}>
                  Cancel
                </Button>
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="max-w-2xl border-primary/20 bg-primary/5">
        <CardContent className="pt-6">
          <h3 className="mb-2 font-medium">What happens next?</h3>
          <ul className="space-y-1 text-sm text-muted-foreground">
            <li>• The chapter will be created and added to your book</li>
            <li>• You'll be redirected to the chapter editor to add content</li>
            <li>• You can add text, images, or audio depending on your book type</li>
            <li>• The chapter will be saved as a draft until you publish the book</li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
