'use client';

import { useState, useRef, useEffect } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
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
import { Badge } from '@/components/ui/badge';
import {
  Save,
  Eye,
  Upload,
  Plus,
  GripVertical,
  Edit,
  Trash2,
  Loader2,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Music,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { getBookStatusBadge } from '@/lib/utils';
import { Chapter } from '@/types';
import { CategorySelect } from '@/components/books/category-select';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Breadcrumbs } from '@/components/ui/breadcrumbs';
import { UploadFeedback } from '@/components/ui/upload-feedback';
import { MediaAssetPicker } from '@/components/media/media-asset-picker';
import { xhrUpload, type UploadProgress } from '@/lib/upload/xhr-upload';

interface BookEditorProps {
  book: any;
}

function SortableChapterItem({
  id,
  chapter,
  index,
  bookId,
  bookType,
  onDelete,
  isDeleting,
}: {
  id: string;
  chapter: any;
  index: number;
  bookId: string;
  bookType: string;
  onDelete: () => void | boolean | Promise<void | boolean>;
  isDeleting: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 1 : 'auto',
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      id={`chapter-${id}`}
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground transition-colors hover:bg-muted dark:bg-card dark:text-card-foreground"
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="inline-flex h-11 w-11 shrink-0 touch-none select-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-grab active:cursor-grabbing"
        aria-label={`Reorder ${chapter.title}`}
      >
        <GripVertical className="h-5 w-5 text-muted-foreground" />
      </button>
      <div className="flex-1">
        <div className="font-medium">{chapter.title}</div>
        <div className="text-sm text-muted-foreground">
          {bookType === 'PDF' ? 'Audio part' : 'Chapter'} {index + 1}
          {bookType === 'IMAGE' &&
            chapter.pages &&
            ` • ${chapter.pages.length} pages`}
          {bookType === 'TEXT' &&
            chapter.texts &&
            chapter.texts.length > 0 &&
            ' • Has content'}
          {chapter.audios && chapter.audios.length > 0 && ' • Has audio'}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {chapter.audios && chapter.audios.length > 0 && (
          <Music className="h-4 w-4 text-accent-foreground" />
        )}
        <Link href={`/dashboard/books/${bookId}/chapters/${chapter.id}`}>
          <Button variant="outline" size="sm" className="h-11 min-w-11" aria-label={`Edit ${chapter.title}`}>
            <Edit className="h-4 w-4" />
          </Button>
        </Link>
        <ConfirmDialog
          title={`Move "${chapter.title}" to Archive?`}
          description="This moves the chapter and its content to Archive. You can restore it later."
          confirmLabel="Move to Archive"
          destructive
          onConfirm={onDelete}
          trigger={(
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPointerDownCapture={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.stopPropagation()}
              onTouchStart={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              disabled={isDeleting}
              className="min-h-11 text-destructive hover:text-destructive"
              aria-label={`Move ${chapter.title} to Archive`}
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Move to Archive
            </Button>
          )}
        />
      </div>
    </div>
  );
}

export function BookEditor({ book: initialBook }: BookEditorProps) {
  const router = useRouter();
  const [book, setBook] = useState(initialBook);
  const [saving, setSaving] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [coverImageLoading, setCoverImageLoading] = useState(false);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [coverUploadProgress, setCoverUploadProgress] = useState<UploadProgress | null>(null);
  const [coverUploadError, setCoverUploadError] = useState<{ message: string; guideHref: string } | null>(null);
  const [pdfUploadProgress, setPdfUploadProgress] = useState<UploadProgress | null>(null);
  const [pdfUploadError, setPdfUploadError] = useState<{ message: string; guideHref: string } | null>(null);
  const [deletingChapterId, setDeletingChapterId] = useState<string | null>(
    null,
  );
  const coverImageInputRef = useRef<HTMLInputElement>(null);
  const [chapters, setChapters] = useState<Chapter[]>(initialBook.chapters || []);
  const [publishIssues, setPublishIssues] = useState<string[]>([]);
  const previousBook = useRef(initialBook);
  const [formData, setFormData] = useState({
    title: book.title,
    description: book.description || '',
    swipeDirection: book.swipeDirection || 'RTL',
    categoryId: (book.categoryId ?? null) as string | null,
  });

  const statusBadge = getBookStatusBadge(book.status);

  useEffect(() => {
    const previous = previousBook.current;
    setBook(initialBook);
    if (previous.id !== initialBook.id) {
      setFormData({
        title: initialBook.title,
        description: initialBook.description || '',
        swipeDirection: initialBook.swipeDirection || 'RTL',
        categoryId: initialBook.categoryId ?? null,
      });
      previousBook.current = initialBook;
      return;
    }
    setFormData((prev) => ({
      ...prev,
      title: prev.title === previous.title ? initialBook.title : prev.title,
      description: prev.description === (previous.description || '')
        ? initialBook.description || '' : prev.description,
      swipeDirection: prev.swipeDirection === (previous.swipeDirection || 'RTL')
        ? initialBook.swipeDirection || 'RTL' : prev.swipeDirection,
      categoryId: prev.categoryId === (previous.categoryId ?? null)
        ? initialBook.categoryId ?? null : prev.categoryId,
    }));
    previousBook.current = initialBook;
  }, [initialBook]);

  useEffect(() => {
    setChapters(initialBook.chapters || []);
  }, [initialBook.chapters]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = chapters.findIndex((c: any) => c.id === active.id);
      const newIndex = chapters.findIndex((c: any) => c.id === over.id);
      const reorderedChapters = arrayMove(chapters, oldIndex, newIndex);
      setChapters(reorderedChapters);

      const chapterIds = reorderedChapters.map((c: any) => c.id);

      try {
        const response = await fetch(`/api/books/${book.id}/chapters/reorder`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chapterIds }),
        });

        if (!response.ok) {
          throw new Error('Failed to reorder chapters');
        }

        toast.success('Chapter order saved!');
        router.refresh();
      } catch (error) {
        console.error('Error reordering chapters:', error);
        toast.error('Failed to save new chapter order.');
        // Revert to original order on failure
        setChapters(chapters);
      }
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const response = await fetch(`/api/books/${book.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...formData, expectedVersion: book.version }),
      });

      if (response.ok) {
        const updatedBook = await response.json();
        setBook(updatedBook);
        setLastSaved(new Date());
        toast.success('Book details saved!');
      } else {
        const error = await response.json().catch(() => null);
        toast.error(error?.error ?? 'Failed to save book details.');
      }
    } catch (error) {
      console.error('Error saving book:', error);
      toast.error('An error occurred while saving.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleCompletion = async () => {
    const isComplete = !book.isComplete;
    setSavingCompletion(true);
    try {
      const response = await fetch(`/api/books/${book.id}/completion`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isComplete }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        toast.error(result?.error ?? 'Could not update book completion.');
        return;
      }
      setBook((current: any) => ({ ...current, isComplete: result.isComplete }));
      toast.success(result.isComplete ? 'Book marked as finished.' : 'Book marked as unfinished.');
    } catch (error) {
      console.error('Error updating book completion:', error);
      toast.error('Could not update book completion.');
    } finally {
      setSavingCompletion(false);
    }
  };

  const handleSaveCategory = async () => {
    setSavingCategory(true);
    try {
      const response = await fetch(`/api/books/${book.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoryId: formData.categoryId, expectedVersion: book.version }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        toast.error(result?.error || 'Could not save the category.', response.status === 409 ? {
          description: 'Refresh the book, review the latest changes, and try again.',
          action: { label: 'Refresh', onClick: () => router.refresh() },
        } : undefined);
        return;
      }
      setBook(result);
      setLastSaved(new Date());
      toast.success('Category saved.', result.status === 'UNPUBLISHED_CHANGES' ? {
        description: 'Republish the book to make the updated category visible to readers.',
      } : undefined);
      router.refresh();
    } catch {
      toast.error('Could not save the category.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleCoverImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCoverImageLoading(true);
    setCoverUploadError(null);
    setCoverUploadProgress({ percent: 0, loaded: 0, total: file.size, etaSeconds: 0 });
    try {
      const result = await xhrUpload<{ coverImage: string; version: number; status: string }>({
        method: 'POST',
        endpoint: `/api/books/${book.id}/cover`,
        file,
        fieldName: 'coverImage',
        onProgress: setCoverUploadProgress,
      });

      setBook((prevBook: any) => ({ ...prevBook, ...result }));
      router.refresh();
      toast.success('Cover image uploaded and set successfully!');
    } catch (error) {
      console.error('Error uploading cover image:', error);
      const message = error instanceof Error ? error.message : 'Cover image upload failed.';
      setCoverUploadError({ message, guideHref: '/dashboard/guide#preparing-images' });
      toast.error(message);
    } finally {
      setCoverImageLoading(false);
      setCoverUploadProgress(null);
      // Reset file input
      if (coverImageInputRef.current) {
        coverImageInputRef.current.value = '';
      }
    }
  };

  const handlePdfUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) {
      setPdfUploadError({ message: 'PDF exceeds the 100 MB limit.', guideHref: '/dashboard/guide#recommended-workflow' });
      input.value = '';
      return;
    }
    setPdfUploading(true);
    setPdfUploadError(null);
    setPdfUploadProgress({ percent: 0, loaded: 0, total: file.size, etaSeconds: 0 });
    try {
      const result = await xhrUpload<Record<string, unknown>>({
        method: 'POST',
        endpoint: `/api/books/${book.id}/pdf`,
        file,
        fieldName: 'pdf',
        onProgress: setPdfUploadProgress,
      });
      setBook((previous: Record<string, unknown>) => ({ ...previous, ...result }));
      setLastSaved(new Date());
      toast.success('PDF uploaded successfully.');
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'PDF upload failed.';
      setPdfUploadError({ message, guideHref: '/dashboard/guide#recommended-workflow' });
      toast.error(message);
    } finally {
      setPdfUploading(false);
      setPdfUploadProgress(null);
      input.value = '';
    }
  };

  const handleSelectBookAsset = async (assetId: string, target: 'book-cover' | 'book-pdf') => {
    const setBusy = target === 'book-cover' ? setCoverImageLoading : setPdfUploading;
    setBusy(true);
    if (target === 'book-cover') setCoverUploadError(null);
    else setPdfUploadError(null);
    try {
      const response = await fetch(`/api/media-assets/${assetId}/use`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, bookId: book.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not use this asset.');
      setBook((previous: Record<string, unknown>) => ({ ...previous, ...result }));
      setLastSaved(new Date());
      toast.success(target === 'book-cover' ? 'Cover selected from your library.' : 'PDF selected from your library.');
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not use this asset.';
      if (target === 'book-cover') setCoverUploadError({ message, guideHref: '/dashboard/guide#preparing-images' });
      else setPdfUploadError({ message, guideHref: '/dashboard/guide#recommended-workflow' });
      toast.error(message);
      throw error;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChapter = async (chapter: any) => {
    setDeletingChapterId(chapter.id);
    try {
      const response = await fetch(`/api/chapters/${chapter.id}`, { method: 'DELETE' });
      if (response.ok) {
        setChapters((previous) => previous.filter((item) => item.id !== chapter.id));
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
      setDeletingChapterId(null);
    }
  };

  const handlePublish = async () => {
    toast('Are you sure you want to publish this book?', {
      description: 'It will become available to all readers.',
      action: {
        label: 'Publish',
        onClick: async () => {
          setSaving(true);
          setPublishIssues([]);
          try {
            const response = await fetch(`/api/books/${book.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: 'PUBLISHED', categoryId: formData.categoryId, expectedVersion: book.version }),
            });

            if (response.ok) {
              const updatedBook = await response.json();
              setBook(updatedBook);
              toast.success('Book published successfully!');
              router.refresh();
            } else {
              const error = await response.json().catch(() => null);
              if (error?.issues?.length) {
                setPublishIssues(error.issues);
                toast.error(error.error || 'Book is not ready to publish.');
              } else if (error?.error?.toLowerCase().includes('category')) {
                setPublishIssues([error.error]);
                toast.error(error.error);
              } else {
                toast.error(error?.error || 'Failed to publish book.');
              }
            }
          } catch (error) {
            console.error('Error publishing book:', error);
            toast.error('An error occurred during publishing.');
          } finally {
            setSaving(false);
          }
        },
      },
      cancel: {
        label: 'Cancel',
        onClick: () => {},
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Publish validation issues */}
      {publishIssues.length > 0 && (
        <Card role="alert" className="border-destructive/30 bg-destructive/10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-destructive">
              <AlertCircle className="h-5 w-5" />
              This book is not ready to publish
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-foreground">
              {publishIssues.map((issue, index) => {
                const chapterNumber = Number(issue.match(/^Chapter (\d+)/)?.[1]);
                const issueChapter = chapterNumber ? chapters[chapterNumber - 1] : null;
                const isTitleIssue = issue.toLowerCase().includes('title');
                const isPdfIssue = issue.toLowerCase().includes('pdf');
                const isCategoryIssue = issue.toLowerCase().includes('category');
                const href = issueChapter
                  ? `/dashboard/books/${book.id}/chapters/${issueChapter.id}`
                  : isTitleIssue
                    ? '#title'
                    : isPdfIssue
                      ? '#edit-book-pdf'
                      : isCategoryIssue
                        ? '#book-category'
                        : '#chapters';
                const actionLabel = issueChapter
                  ? `Open ${issueChapter.title}`
                  : isTitleIssue
                    ? 'Edit book title'
                    : isPdfIssue
                      ? 'Go to PDF upload'
                      : isCategoryIssue
                        ? 'Choose a category'
                        : 'Review chapters';
                return (
                  <li key={`${index}-${issue}`} className="flex flex-col gap-1 rounded-md border border-destructive/20 bg-background/70 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <span>{issue}</span>
                    <Link href={href} className="min-h-11 inline-flex items-center text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {actionLabel}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Header */}
      <Breadcrumbs items={[{ label: 'My Books', href: '/dashboard/books' }, { label: book.title }]} />
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="min-w-0">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">
                {book.title}
              </h1>
              <Badge className={statusBadge.className}>
                {statusBadge.label}
              </Badge>
            </div>
            <p className="mt-1 text-muted-foreground">
              {book.type} Book • {book.chapters ? book.chapters.length : 0}{' '}
              chapters
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {lastSaved && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              Saved {lastSaved.toLocaleTimeString()}
            </div>
          )}
          <Button className="min-h-11" variant="outline" onClick={handleSave} disabled={saving || savingCategory || pdfUploading || coverImageLoading}>
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="mr-2 h-4 w-4" />
                Save
              </>
            )}
          </Button>
          {book.status !== 'UNPUBLISHED_CHANGES' && (
            <Button className="min-h-11" onClick={handlePublish} disabled={saving || savingCategory || pdfUploading || coverImageLoading}>
              Publish Book
            </Button>
          )}
          {book.status === 'UNPUBLISHED_CHANGES' && (
            <Button className="min-h-11" onClick={handlePublish} disabled={saving || savingCategory || pdfUploading || coverImageLoading}>
              Republish Changes
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Book completion</CardTitle>
            <CardDescription className="mt-1">
              Readers can see whether this book is still being updated in the mobile app.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant={book.isComplete ? 'secondary' : 'outline'}>
              {book.isComplete ? 'Finished' : 'Unfinished'}
            </Badge>
            <Button
              type="button"
              variant={book.isComplete ? 'outline' : 'default'}
              className="min-h-11"
              onClick={handleToggleCompletion}
              disabled={savingCompletion}
            >
              {savingCompletion ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...</>
              ) : book.isComplete ? 'Mark as unfinished' : 'Mark as finished'}
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* Book Details */}
      <Card>
        <CardHeader>
          <CardTitle>Book Details</CardTitle>
          <CardDescription>Basic information about your book</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div id="book-category" tabIndex={-1} className="space-y-2 scroll-mt-24 focus-visible:outline-none">
            <CategorySelect value={formData.categoryId} disabled={saving || savingCategory}
              onChange={(categoryId) => setFormData((previous) => ({ ...previous, categoryId }))} />
            <Button className="min-h-11" type="button" variant="outline" size="sm"
              disabled={saving || savingCategory || pdfUploading || coverImageLoading ||
                formData.categoryId === (book.categoryId ?? null)}
              onClick={handleSaveCategory}>
              {savingCategory ? 'Saving category…' : 'Save category'}
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                value={formData.title}
                onChange={(e) =>
                  setFormData({ ...formData, title: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Input value={book.type} disabled />
            </div>
            <div className="space-y-2">
              <Label>Swipe Direction</Label>
              <div role="group" aria-label="Swipe direction" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={formData.swipeDirection === 'RTL'}
                  onClick={() =>
                    setFormData({ ...formData, swipeDirection: 'RTL' })
                  }
                  className={`min-h-11 flex-1 rounded-md border px-3 py-2 text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    formData.swipeDirection === 'RTL'
                      ? 'border-primary bg-primary/10 font-medium text-foreground'
                      : 'border-border text-muted-foreground hover:bg-accent'
                  }`}
                >
                  Right → Left
                </button>
                <button
                  type="button"
                  aria-pressed={formData.swipeDirection === 'LTR'}
                  onClick={() =>
                    setFormData({ ...formData, swipeDirection: 'LTR' })
                  }
                  className={`min-h-11 flex-1 rounded-md border px-3 py-2 text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    formData.swipeDirection === 'LTR'
                      ? 'border-primary bg-primary/10 font-medium text-foreground'
                      : 'border-border text-muted-foreground hover:bg-accent'
                  }`}
                >
                  Left → Right
                </button>
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <textarea
              id="description"
              className="flex min-h-[100px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={formData.description}
              onChange={(e) =>
                setFormData({ ...formData, description: e.target.value })
              }
            />
          </div>
          <div className="space-y-2">
            <Label>Cover Image</Label>
            <div className="flex items-center gap-4">
              {book.coverImage ? (
                <img
                  src={book.coverImage}
                  alt="Cover"
                  className="h-32 w-24 object-cover rounded"
                />
              ) : (
                <div className="h-32 w-24 bg-muted rounded flex items-center justify-center">
                  <ImageIcon className="h-8 w-8 text-muted-foreground" />
                </div>
              )}
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => coverImageInputRef.current?.click()}
                  disabled={coverImageLoading}
                >
                  {coverImageLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="mr-2 h-4 w-4" />
                      Upload Cover
                    </>
                  )}
                </Button>
                <MediaAssetPicker
                  type="IMAGE"
                  disabled={coverImageLoading || saving}
                  onSelect={(asset) => handleSelectBookAsset(asset.id, 'book-cover')}
                />
                </div>
                <input
                  type="file"
                  ref={coverImageInputRef}
                  onChange={handleCoverImageUpload}
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Choose book cover image"
                  tabIndex={-1}
                  className="sr-only"
                />
                <UploadFeedback progress={coverUploadProgress} error={coverUploadError} defaultLabel="Uploading cover image..." />
                <p className="mt-2 text-xs text-muted-foreground">
                  Recommended: 3:4 ratio, &lt;1MB
                </p>
              </div>
            </div>
          </div>
          {book.type === 'PDF' && (
            <div className="space-y-2">
              <Label htmlFor="edit-book-pdf">Full-book PDF</Label>
              {book.pdfPath && (
                <a href={book.pdfPath} target="_blank" rel="noreferrer" className="block text-sm underline">
                  View current PDF
                </a>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="edit-book-pdf"
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={pdfUploading || saving}
                  onChange={handlePdfUpload}
                  className="min-w-0 flex-1"
                />
                <MediaAssetPicker
                  type="PDF"
                  disabled={pdfUploading || saving}
                  onSelect={(asset) => handleSelectBookAsset(asset.id, 'book-pdf')}
                />
              </div>
              <UploadFeedback progress={pdfUploadProgress} error={pdfUploadError} defaultLabel="Uploading PDF..." />
              <p className="text-sm text-muted-foreground">
                Choose a PDF to upload or replace it. Maximum 100 MB.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Chapters */}
      <Card id="chapters" tabIndex={-1} className="scroll-mt-24 focus-visible:outline-none">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>{book.type === 'PDF' ? 'Audio parts' : 'Chapters'}</CardTitle>
              <CardDescription>
                {book.type === 'PDF'
                  ? 'Add optional recordings for sections of the book PDF.'
                  : 'Manage your book chapters and content'}
              </CardDescription>
            </div>
            <Link href={`/dashboard/books/${book.id}/chapters/new`}>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                {book.type === 'PDF' ? 'Add Audio Part' : 'Add Chapter'}
              </Button>
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {chapters.length === 0 ? (
            <div className="text-center py-12">
              <FileText className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium text-foreground">
                {book.type === 'PDF' ? 'No audio parts yet' : 'No chapters yet'}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {book.type === 'PDF'
                  ? 'Your PDF can be published without audio, or you can add a recording.'
                  : 'Get started by adding your first chapter.'}
              </p>
              <Link href={`/dashboard/books/${book.id}/chapters/new`}>
                <Button className="mt-4">
                  <Plus className="mr-2 h-4 w-4" />
                  {book.type === 'PDF' ? 'Add First Audio Part' : 'Add First Chapter'}
                </Button>
              </Link>
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={chapters.map((c: any) => c.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {chapters.map((chapter: any, index: number) => (
                    <SortableChapterItem
                      key={chapter.id}
                      id={chapter.id}
                      chapter={chapter}
                      index={index}
                      bookId={book.id}
                      bookType={book.type}
                      onDelete={() => handleDeleteChapter(chapter)}
                      isDeleting={deletingChapterId === chapter.id}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </CardContent>
      </Card>

      {/* Publishing Guidelines */}
      {book.status === 'DRAFT' && (
        <Card className="border-border bg-accent">
          <CardHeader>
            <CardTitle className="text-accent-foreground">
              Pre-Publish Checklist
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-accent-foreground">
              <li className="flex items-center gap-2">
                <CheckCircle2
                  className={`h-4 w-4 ${book.title ? 'text-green-600' : 'text-muted-foreground'}`}
                />
                Book has a title
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2
                  className={`h-4 w-4 ${(book.type === 'PDF' ? book.pdfPath : book.chapters?.length) ? 'text-green-600' : 'text-muted-foreground'}`}
                />
                {book.type === 'PDF' ? 'Book has a PDF' : 'Book has at least one chapter'}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2
                  className={`h-4 w-4 ${book.coverImage ? 'text-green-600' : 'text-muted-foreground'}`}
                />
                Book has a cover image (recommended)
              </li>
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
