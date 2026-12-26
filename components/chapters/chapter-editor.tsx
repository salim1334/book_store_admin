'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { validateAudioTimings } from '@/lib/audio-timing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { PageManager } from './page-manager';
import { AudioUploader } from './audio-uploader';
import { toast } from 'sonner';
import { EmptyState } from '@/components/ui/empty-state';
import { FormMessage } from '@/components/ui/form-message';
import { LoadingState } from '@/components/ui/loading-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import {
  Save,
  Trash2,
  Loader2,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  AlertCircle,
} from 'lucide-react';

interface ChapterEditorProps {
  chapterId: string;
}

export function ChapterEditor({ chapterId }: ChapterEditorProps) {
  const router = useRouter();

  // ---- All hooks at the top ----
  const [chapter, setChapter] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingText, setEditingText] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [title, setTitle] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Data fetching function (useCallback to keep reference stable)
  const fetchChapterData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/chapters/${chapterId}`);
      if (!res.ok) throw new Error('Failed to fetch chapter data');
      const data = await res.json();
      setChapter(data);
      setTitle(data.title);
      setError(null);
    } catch (err: any) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [chapterId]);

  // Fetch on mount and when chapterId changes
  useEffect(() => {
    fetchChapterData();
  }, [fetchChapterData]);

  // Validate function
  const validateChapter = useCallback((): string | null => {
    if (!title.trim()) {
      return 'Chapter title is required';
    }

    // If chapter is not loaded yet, skip validation (will be called after load)
    if (!chapter) return null;

    // PDF content belongs to the book; chapters only organize optional audio.
    if (chapter.book.type === 'PDF') return null;

    const pages = chapter.book.type === 'IMAGE' ? chapter.pages : chapter.texts;
    if (pages.length === 0) {
      return `${chapter.book.type} books must have at least one page`;
    }

    if (chapter.book.type === 'TEXT') {
      const hasEmptyPage = pages.some((page: any) => !page.content?.trim());
      if (hasEmptyPage) {
        return 'All text pages must have content';
      }
    }

    const hasAudio = !!chapter.audios?.[0]?.audioPath;
    const timingError = validateAudioTimings(pages, hasAudio);
    if (timingError) {
      return timingError;
    }

    return null;
  }, [title, chapter]);

  // Save handler (only this persists to the server)
  const handleSave = useCallback(async () => {
    const errorMsg = validateChapter();
    if (errorMsg) {
      setValidationError(errorMsg);
      toast.error(errorMsg);
      return;
    }
    setValidationError(null);
    setSaving(true);
    try {
      // Prepare the full payload: title, pages, audio
      const pages = chapter.book.type === 'PDF' ? [] :
        chapter.book.type === 'IMAGE' ? chapter.pages : chapter.texts;
      const payload = {
        title: title.trim(),
        pages: pages,
        ...(chapter.book.type !== 'PDF' && { audioPath: chapter.audios?.[0]?.audioPath || null }),
      };

      const response = await fetch(`/api/chapters/${chapter.id}`, {
        method: 'PUT', // or PATCH if you prefer
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error('Failed to save chapter');
      const updatedChapter = await response.json();
      setChapter(updatedChapter);
      setTitle(updatedChapter.title);
      setLastSaved(new Date());
      toast.success('Chapter saved successfully!');
      router.refresh(); // refresh server components if needed
    } catch (error) {
      console.error('Error saving chapter:', error);
      toast.error('Failed to save chapter');
    } finally {
      setSaving(false);
    }
  }, [chapter, title, validateChapter, router]);

  // Delete handler
  const handleDelete = useCallback(async () => {
    if (!chapter) return false;
    setDeleting(true);
    try {
      const response = await fetch(`/api/chapters/${chapter.id}`, { method: 'DELETE' });
      if (response.ok) {
        router.push(`/dashboard/books/${chapter.bookId}`);
        toast.success('Chapter moved to Archive.');
        return true;
      }
      const error = await response.json();
      toast.error(error.error || 'Failed to delete chapter');
      return false;
    } catch (error) {
      console.error('Error deleting chapter:', error);
      toast.error('An error occurred during deletion');
      return false;
    } finally {
      setDeleting(false);
    }
  }, [chapter, router]);

  // ---- REFRESH HANDLER: updates local state with data from children ----
  const handleRefresh = useCallback(
    (data?: { pages?: any[]; audioPath?: string | null }) => {
      // Update chapter state with the new data (no re‑fetch)
      if (data) {
        setChapter((prev: any) => {
          if (!prev) return prev;
          const newChapter = { ...prev };
          // Update pages
          if (data.pages) {
            if (prev.book.type === 'IMAGE') {
              newChapter.pages = data.pages;
            } else {
              newChapter.texts = data.pages;
            }
          }
          // Update audio
          if (data.audioPath !== undefined) {
            if (data.audioPath === null) {
              newChapter.audios = [];
            } else {
              if (!newChapter.audios) newChapter.audios = [];
              if (newChapter.audios.length === 0) {
                newChapter.audios.push({ audioPath: data.audioPath });
              } else {
                newChapter.audios[0].audioPath = data.audioPath;
              }
            }
          }
          return newChapter;
        });
      }
      // Optionally refresh server components (does not refetch client data)
      if (!data) router.refresh();
    },
    [router],
  );

  // ---- Now all hooks are defined; we can safely render conditionally ----
  // Loading state
  if (loading) {
    return (
      <LoadingState label="Loading chapter..." className="min-h-64" />
    );
  }

  // Error state
  if (error) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3">
        <AlertCircle className="h-8 w-8 mb-2" />
        <FormMessage>Error loading chapter: {error}</FormMessage>
        <Button className="min-h-11" onClick={() => fetchChapterData()}>
          Try again
        </Button>
      </div>
    );
  }

  // If no chapter (e.g., deleted or not found)
  if (!chapter) {
    return (
      <EmptyState
        title="Chapter not found"
        description="This chapter may have been deleted or is no longer available."
        action={<Button className="min-h-11" onClick={() => router.back()}>Go back</Button>}
      />
    );
  }

  // ---- Now we have data and can render normally ----
  const pages = chapter.book.type === 'PDF' ? [] :
    chapter.book.type === 'IMAGE' ? chapter.pages : chapter.texts;

  return (
    <div className="space-y-6">
      {/* Header */}
      <Breadcrumbs items={[
        { label: 'My Books', href: '/dashboard/books' },
        { label: chapter.book.title, href: `/dashboard/books/${chapter.bookId}` },
        { label: chapter.title },
      ]} />
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight truncate">
              {chapter.title}
            </h1>
            <p className="mt-1 truncate text-muted-foreground">
              {chapter.book.title} • {chapter.book.type} Book
            </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {lastSaved && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              Saved {lastSaved.toLocaleTimeString()}
            </div>
          )}
          <Button className="min-h-11" onClick={handleSave} disabled={saving || editingText || (chapter.book.type !== 'PDF' && pages.length === 0)}>
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                {chapter.book.type === 'PDF' ? 'Save Audio Part' : 'Save Chapter'}
              </>
            )}
          </Button>
          <ConfirmDialog
            title={`Move "${chapter.title}" to Archive?`}
            description="This moves the chapter and its content to Archive. You can restore it later."
            confirmLabel="Move to Archive"
            destructive
            onConfirm={handleDelete}
            trigger={(
              <Button variant="outline" className="min-h-11 text-destructive hover:text-destructive" disabled={deleting}>
                <Trash2 className="h-4 w-4" />
                Move to Archive
              </Button>
            )}
          />
        </div>
      </div>

      {/* Validation Error */}
      {validationError && <FormMessage>{validationError}</FormMessage>}

      {/* Chapter Title */}
      <Card>
        <CardHeader>
          <CardTitle>{chapter.book.type === 'PDF' ? 'Audio Part Information' : 'Chapter Information'}</CardTitle>
          <CardDescription>
            {chapter.book.type === 'PDF' ? 'Name this recording for readers.' : 'Basic information about this chapter'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Label htmlFor="title">{chapter.book.type === 'PDF' ? 'Part Title' : 'Chapter Title'} *</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={chapter.book.type === 'PDF' ? 'e.g., Part 1: Introduction' : 'e.g., Chapter 1: The Beginning'}
            />
            <p className="text-xs text-muted-foreground">
              {chapter.book.type === 'PDF' ? 'Use a descriptive title for the recording' : 'Give your chapter a clear, descriptive title'}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Pages Management */}
      {chapter.book.type === 'PDF' ? (
        <Card>
          <CardHeader>
            <CardTitle>PDF audio part</CardTitle>
            <CardDescription>
              The PDF is uploaded once on the book page. Use this part to name and upload a recording; image pages are not needed.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {chapter.book.type === 'TEXT' ? (
              <FileText className="h-5 w-5" />
            ) : (
              <ImageIcon className="h-5 w-5" />
            )}
            {chapter.book.type === 'TEXT' ? 'Text Pages' : 'Image Pages'}
          </CardTitle>
          <CardDescription>
            {chapter.book.type === 'TEXT'
              ? 'Add and manage text content pages for this chapter'
              : 'Upload and manage images for this chapter'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PageManager
            bookId={chapter.bookId}
            bookTitle={chapter.book.title}
            chapterTitle={title}
            bookStatus={chapter.book.status}
            onEditingChange={setEditingText}
            bookType={chapter.book.type === 'IMAGE' ? 'IMAGE' : 'TEXT'}
            pages={pages}
            chapterId={chapter.id}
            hasAudio={!!chapter.audios?.[0]?.audioPath}
            audioPath={chapter.audios?.[0]?.audioPath || null}
            onUpdate={handleRefresh} // ✅ now passes data
          />
        </CardContent>
      </Card>}

      {/* Audio */}
      <AudioUploader
        chapterId={chapter.id}
        audioPath={chapter.audios?.[0]?.audioPath || null}
        onUpdate={handleRefresh} // ✅ now passes data
      />

      {/* Help Card */}
      <Card className="border-border bg-accent">
        <CardContent className="pt-6">
          <h3 className="font-medium text-accent-foreground mb-2">
            {chapter.book.type === 'PDF' ? 'Recording tips' : 'Tips for creating chapters'}
          </h3>
          {chapter.book.type === 'PDF' ? (
            <p className="text-sm text-accent-foreground">Add an optional recording for this part. Timing links are not required. Save to keep the part title.</p>
          ) : <ul className="text-sm text-accent-foreground space-y-1">
            <li>• Give your chapter a clear, descriptive title</li>
            <li>
              •{' '}
              {chapter.book.type === 'TEXT'
                ? 'Add multiple text pages to organize your content effectively'
                : 'Upload images in the correct order (WebP or JPEG preferred)'}
            </li>
            <li>• Use the move up/down buttons to reorder pages</li>
            <li>
              • Add optional audio narration to enhance the reading experience
            </li>
            <li>
              • All pages must have content before you can save the chapter
            </li>
            <li>
              • Click **Save Chapter** to persist all changes to the server.
            </li>
          </ul>}
          {chapter.book.type !== 'PDF' && <div className="mt-3 pt-3 border-t border-border">
            <h4 className="font-medium text-accent-foreground text-sm mb-1">
              Compression tips for mobile
            </h4>
            <ul className="text-xs text-accent-foreground space-y-1">
              {chapter.book.type === 'IMAGE' && <li>
                • Images: Resize to 1080×1920 max, export as WebP (quality 80)
                or JPEG (quality 85). Aim for under 500KB per page.
              </li>}
              <li>
                • Audio: Use MP3 or M4A at 64–96 kbps for voice narration. A
                30-minute chapter should be under 15MB.
              </li>
              <li>
                • Avoid WAV — it's 10× larger with no quality benefit for spoken
                word.
              </li>
              <li>
                • See the{' '}
                <Link
                  href="/dashboard/guide#preparing-images"
                  className="underline font-medium"
                >
                  Content Guide
                </Link>{' '}
                for recommended tools.
              </li>
            </ul>
          </div>}
        </CardContent>
      </Card>
    </div>
  );
}
