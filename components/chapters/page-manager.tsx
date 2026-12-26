'use client';

import { useState, useEffect, useRef } from 'react';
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
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { RichPageEditor } from './rich-text/rich-page-editor';
import { RichPreview } from './rich-text/rich-preview';
import type { RichDocument } from '@/lib/rich-text/document';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { UploadFeedback } from '@/components/ui/upload-feedback';
import { MediaAssetPicker, type PickableMediaAsset } from '@/components/media/media-asset-picker';
import {
  Trash2,
  Plus,
  FileText,
  Image as ImageIcon,
  Upload,
  Loader2,
  GripVertical,
  Timer,
} from 'lucide-react';
import {
  uploadLimits,
  MAX_IMAGE_SIZE_BYTES,
  MAX_TEXT_PAGE_CHARS,
  isSupportedImageType,
} from '@/lib/config/upload-limits';
import {
  xhrUpload,
  formatBytes,
  type UploadProgress,
} from '@/lib/upload/xhr-upload';

interface Page {
  id: string;
  version?: number;
  documentJson?: unknown;
  content?: string;
  imagePath?: string;
  mediaAssetId?: string | null;
  orderIndex: number;
  audioStartTime?: number | null;
  audioEndTime?: number | null;
}

interface PageManagerProps {
  bookType: 'TEXT' | 'IMAGE';
  pages: Page[];
  chapterId: string;
  bookId: string;
  bookTitle?: string;
  chapterTitle?: string;
  bookStatus?: string;
  onEditingChange?: (editing: boolean) => void;
  hasAudio: boolean;
  audioPath?: string | null;
  // onUpdate now expects a data object with the new pages array
  onUpdate: (data: { pages: Page[] }) => void;
}

const imageTypeLabels: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
};

// Renders page content with lightweight formatting:
// lines starting with "# " are titles, "## " are subtitles.
function renderContentPreview(content?: string) {
  const lines = (content || '').split('\n');
  return lines.map((line, i) => {
    if (line.startsWith('## ')) {
      return (
        <p key={i} className="text-base font-semibold text-foreground">
          {line.slice(3)}
        </p>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <p key={i} className="text-xl font-bold text-foreground">
          {line.slice(2)}
        </p>
      );
    }
    return (
      <p key={i} className="whitespace-pre-wrap text-sm min-h-[1.25em]">
        {line}
      </p>
    );
  });
}

function SortablePage({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: (drag: {
    attributes: Record<string, any>;
    listeners: Record<string, any> | undefined;
  }) => React.ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
    opacity: isDragging ? 0.5 : 1,
    position: 'relative',
  };

  return (
    <div ref={setNodeRef} style={style} className={className}>
      {children({ attributes, listeners })}
    </div>
  );
}

export function PageManager({
  bookType,
  pages: initialPages,
  chapterId,
  bookId,
  bookTitle,
  chapterTitle,
  bookStatus,
  onEditingChange,
  hasAudio,
  audioPath,
  onUpdate,
}: PageManagerProps) {
  // Local state for instant UI updates
  const [pages, setPages] = useState<Page[]>(initialPages);
  const [loading, setLoading] = useState<string | null>(null);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [focusModeActive, setFocusModeActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<
    (UploadProgress & { label: string }) | null
  >(null);
  const [uploadError, setUploadError] = useState<{
    message: string;
    guideHref: string;
  } | null>(null);
  const [optimizeImages, setOptimizeImages] = useState(true);
  const audioPlayerRef = useRef<HTMLAudioElement>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const supportedImageLabels = uploadLimits.supportedImageTypes
    .map((t) => imageTypeLabels[t] || t)
    .join(', ');
  const maxImageLabel = `${uploadLimits.imageMaxSizeMb}MB`;
  const acceptImageTypes = uploadLimits.supportedImageTypes.join(',');

  const clearUploadFeedback = () => {
    setUploadProgress(null);
    setUploadError(null);
  };

  const handleTimeChange = (
    pageId: string,
    field: 'audioStartTime' | 'audioEndTime',
    value: string,
  ) => {
    const numericValue = value === '' ? null : parseFloat(value);
    if (value !== '' && isNaN(numericValue!)) return; // Ignore invalid input

    const updatedPages = pages.map((p) =>
      p.id === pageId ? { ...p, [field]: numericValue } : p,
    );
    setPages(updatedPages);
    notifyParent(updatedPages);
  };

  // Sync local state when parent updates the pages prop
  useEffect(() => {
    setPages(initialPages);
  }, [initialPages]);

  // Helper: call onUpdate with the current pages array
  const notifyParent = (newPages: Page[]) => {
    onUpdate({ pages: newPages });
  };

  const validateImageFile = (file: File): string | null => {
    if (!isSupportedImageType(file.type)) {
      return `Invalid file type (${file.type}). Supported: ${supportedImageLabels}`;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return `File too large (${formatBytes(file.size)}). Max: ${maxImageLabel}`;
    }
    return null;
  };

  const createTextPage = async () => {
    if (bookType === 'TEXT') {
      if (editingPageId) { toast.error('Finish editing the current page first.'); return; }
      setLoading('add-text');
      try {
        const response = await fetch(`/api/chapters/${chapterId}/pages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: '' }),
        });

        if (response.ok) {
          const newPage = await response.json(); // expects { id, content, orderIndex }
          // Optimistically add the new page to local state
          const updatedPages = [...pages, newPage];
          setPages(updatedPages);
          notifyParent(updatedPages);
          setEditingPageId(newPage.id);
          onEditingChange?.(true);
          toast.success('Page added successfully.');
        } else {
          const error = await response.json();
          toast.error(error.error || 'Failed to add page');
        }
      } catch (error) {
        console.error('Error adding page:', error);
        toast.error('An error occurred');
      } finally {
        setLoading(null);
      }
    }
  };

  const handleAddPage = () => {
    if (bookStatus === 'PUBLISHED') {
      toast('Add a page to this published book?', {
        description: 'The book will be removed from the catalog until published again.',
        action: { label: 'Add page', onClick: () => void createTextPage() },
        cancel: { label: 'Cancel', onClick: () => {} },
      });
    } else void createTextPage();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    clearUploadFeedback();
    for (const file of files) {
      const validationError = validateImageFile(file);
      if (validationError) {
        setUploadError({
          message: `${file.name}: ${validationError}`,
          guideHref: '/dashboard/guide#preparing-images',
        });
        toast.error(validationError);
        e.target.value = '';
        return;
      }
    }

    // Upload in filename order so multi-selects keep their page order
    const sortedFiles = [...files].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );

    setLoading('add-image');
    let updatedPages = [...pages];
    try {
      for (let i = 0; i < sortedFiles.length; i++) {
        const file = sortedFiles[i];
        const label =
          sortedFiles.length > 1
            ? `${file.name} (${i + 1}/${sortedFiles.length})`
            : file.name;
        setUploadProgress({
          percent: 0,
          loaded: 0,
          total: file.size,
          etaSeconds: 0,
          label,
        });
        const newPage = await xhrUpload<Page>({
          method: 'POST',
          endpoint: `/api/chapters/${chapterId}/pages`,
          file,
          fieldName: 'image',
          extraFields: { optimize: optimizeImages ? 'true' : 'false' },
          onProgress: (p) => setUploadProgress({ ...p, label }),
        });
        updatedPages = [...updatedPages, newPage];
        setPages(updatedPages);
        notifyParent(updatedPages);
      }
      toast.success(
        sortedFiles.length > 1
          ? `${sortedFiles.length} pages added successfully.`
          : 'Page added successfully.',
      );
      clearUploadFeedback();
    } catch (error: any) {
      console.error('Error uploading image:', error);
      const message = error?.message || 'Failed to upload image';
      setUploadError({
        message,
        guideHref: '/dashboard/guide#preparing-images',
      });
      toast.error(message);
    } finally {
      setLoading(null);
      e.target.value = '';
    }
  };

  const handleDeletePage = async (pageId: string) => {
    if (editingPageId) {
      toast.error('Finish editing the current page first.');
      return false;
    }
    setLoading(pageId);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/pages/${pageId}`, { method: 'DELETE' });
      if (response.ok) {
        const updatedPages = pages.filter((p) => p.id !== pageId);
        setPages(updatedPages);
        notifyParent(updatedPages);
        toast.success('Page moved to Archive.');
        return true;
      }
      const error = await response.json();
      toast.error(error.error || 'Failed to delete page');
      return false;
    } catch (error) {
      console.error('Error deleting page:', error);
      toast.error('An error occurred');
      return false;
    } finally {
      setLoading(null);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    if (editingPageId) { toast.error('Finish editing the current page first.'); return; }
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = pages.findIndex((p) => p.id === active.id);
    const newIndex = pages.findIndex((p) => p.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const previousPages = pages;
    const newPages = arrayMove(pages, oldIndex, newIndex);
    setPages(newPages);

    setLoading('reorder');
    try {
      const pageIds = newPages.map((p) => p.id);
      const response = await fetch(`/api/chapters/${chapterId}/pages/reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageIds }),
      });

      if (response.ok) {
        notifyParent(newPages);
        toast.success('Pages reordered successfully.');
      } else {
        const error = await response.json();
        toast.error(error.error || 'Failed to reorder pages');
        setPages(previousPages);
      }
    } catch (error) {
      console.error('Error reordering pages:', error);
      toast.error('An error occurred');
      setPages(previousPages);
    } finally {
      setLoading(null);
    }
  };

  // Capture the audio player's current position into a page timing field
  const setTimeFromPlayer = (
    pageId: string,
    field: 'audioStartTime' | 'audioEndTime',
  ) => {
    const player = audioPlayerRef.current;
    if (!player) {
      toast.error('Audio player is not available.');
      return;
    }
    const time = Math.round(player.currentTime * 10) / 10;
    handleTimeChange(pageId, field, time.toString());
  };

  const handleReplaceImage = async (pageId: string, file: File) => {
    clearUploadFeedback();
    const validationError = validateImageFile(file);
    if (validationError) {
      setUploadError({
        message: validationError,
        guideHref: '/dashboard/guide#preparing-images',
      });
      toast.error(validationError);
      return;
    }

    setLoading(pageId);
    setUploadProgress({
      percent: 0,
      loaded: 0,
      total: file.size,
      etaSeconds: 0,
      label: file.name,
    });

    try {
      const updatedPage = await xhrUpload<{ imagePath: string; mediaAssetId?: string | null }>({
        method: 'PATCH',
        endpoint: `/api/chapters/${chapterId}/pages/${pageId}`,
        file,
        fieldName: 'image',
        extraFields: { optimize: optimizeImages ? 'true' : 'false' },
        onProgress: (p) => setUploadProgress({ ...p, label: file.name }),
      });
      const updatedPages = pages.map((p) =>
        p.id === pageId ? { ...p, imagePath: updatedPage.imagePath, mediaAssetId: updatedPage.mediaAssetId } : p,
      );
      setPages(updatedPages);
      notifyParent(updatedPages);
      toast.success('Image changed successfully.');
      clearUploadFeedback();
    } catch (error: any) {
      console.error('Error changing image:', error);
      const message = error?.message || 'Failed to change image';
      setUploadError({
        message,
        guideHref: '/dashboard/guide#preparing-images',
      });
      toast.error(message);
    } finally {
      setLoading(null);
    }
  };

  const handleUseLibraryImage = async (asset: PickableMediaAsset, pageId?: string) => {
    clearUploadFeedback();
    const loadingKey = pageId ?? 'add-image';
    setLoading(loadingKey);
    try {
      const response = await fetch(`/api/media-assets/${asset.id}/use`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'chapter-page', chapterId, ...(pageId && { pageId }) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not use this image.');
      const selectedPage = result as Page;
      const updatedPages = pageId
        ? pages.map((page) => page.id === pageId ? { ...page, ...selectedPage } : page)
        : [...pages, selectedPage].sort((first, second) => first.orderIndex - second.orderIndex);
      setPages(updatedPages);
      notifyParent(updatedPages);
      toast.success(pageId ? 'Page image replaced from your library.' : 'Page added from your library.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not use this image.';
      setUploadError({ message, guideHref: '/dashboard/guide#preparing-images' });
      toast.error(message);
      throw error;
    } finally {
      setLoading(null);
    }
  };

  const startEditing = (page: Page) => {
    if (editingPageId && editingPageId !== page.id) {
      toast.error('Finish editing the current page first.');
      return;
    }
    setEditingPageId(page.id);
    onEditingChange?.(true);
  };
  // ---- Render logic (unchanged) ----
  if (pages.length === 0) {
    return (
      <div className="space-y-4">
        <UploadFeedback progress={uploadProgress} error={uploadError} defaultLabel="Uploading images..." />

        <div className="rounded-lg border-2 border-dashed px-4 py-8 text-center">
          {bookType === 'TEXT' ? (
            <>
              <FileText className="mx-auto h-10 w-10 text-muted-foreground" />
              <p className="mt-2 text-sm text-muted-foreground">No pages yet</p>
              <Button
                className="mt-4 min-h-11"
                onClick={handleAddPage}
                disabled={loading === 'add-text'}
              >
                {loading === 'add-text' ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Adding...
                  </>
                ) : (
                  <>
                    <Plus className="mr-2 h-4 w-4" /> Add First Page
                  </>
                )}
              </Button>
            </>
          ) : (
            <>
              <ImageIcon className="mx-auto h-10 w-10 text-muted-foreground" />
              <p className="mt-2 text-sm text-muted-foreground">No images yet</p>
              <p className="text-xs text-muted-foreground mt-1">
                Supported formats: {supportedImageLabels} (max {maxImageLabel})
              </p>
              <p className="text-xs text-muted-foreground mt-2">
                Tip: If your files are big, enable optimization below to resize
                and compress automatically on upload.
              </p>
              <div className="flex items-center justify-center gap-2 mt-3 text-sm">
                <input
                  id="optimize-images-empty"
                  type="checkbox"
                  checked={optimizeImages}
                  onChange={(e) => setOptimizeImages(e.target.checked)}
                  className="h-4 w-4 rounded border-input text-emerald-600 focus:ring-emerald-500"
                />
                <Label
                  htmlFor="optimize-images-empty"
                  className="text-xs text-muted-foreground font-normal cursor-pointer"
                >
                  Optimize images on upload
                </Label>
              </div>
              <Button
                className="mt-3 min-h-11"
                aria-label="Upload first page images"
                onClick={() => document.getElementById('first-image-upload')?.click()}
                disabled={loading === 'add-image'}
                type="button"
              >
                  {loading === 'add-image' ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />{' '}
                      Uploading...
                    </>
                  ) : (
                    <>
                      <Upload className="mr-2 h-4 w-4" /> Upload First Images
                    </>
                  )}
              </Button>
              <div className="mt-2 flex justify-center">
                <MediaAssetPicker
                  type="IMAGE"
                  disabled={loading === 'add-image'}
                  onSelect={(asset) => handleUseLibraryImage(asset)}
                />
              </div>
              <input
                id="first-image-upload"
                type="file"
                accept={acceptImageTypes}
                multiple
                onChange={handleImageUpload}
                aria-label="Choose first page images"
                tabIndex={-1}
                className="sr-only"
              />
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <UploadFeedback progress={uploadProgress} error={uploadError} defaultLabel="Uploading images..." />

      {hasAudio && audioPath && (
        <div className="rounded-lg border bg-muted p-3 space-y-2">
          <p className="text-xs text-muted-foreground">
            Timing helper: play or pause the audio at the right moment, then use
            the <Timer className="inline h-3 w-3" /> buttons on each page to
            capture the current position.
          </p>
          <audio
            ref={audioPlayerRef}
            src={audioPath}
            controls
            className="w-full"
          />
        </div>
      )}

      {bookType === 'TEXT' ? (
        <>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={pages.map((p) => p.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="space-y-4">
                {pages.map((page, index) => (
                  <SortablePage key={page.id} id={page.id}>
                    {({ attributes, listeners }) => (
                      <Card>
                        <CardContent className="pt-6">
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                {...attributes}
                                {...listeners}
                                className="inline-flex h-11 w-11 touch-none select-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-grab active:cursor-grabbing"
                                title="Drag to reorder"
                                aria-label={`Reorder page ${index + 1}`}
                              >
                                <GripVertical className="h-4 w-4" />
                              </button>
                              <h4 className="font-medium text-sm text-foreground">
                                Page {index + 1}
                              </h4>
                            </div>
                            <div className="flex items-center gap-2">
                              {editingPageId !== page.id && <Button className="min-h-11" type="button" variant="outline" size="sm"
                                onClick={() => startEditing(page)}>Edit</Button>}
                              <ConfirmDialog
                                title={`Move page ${index + 1} to Archive?`}
                                description="This moves the page to Archive. You can restore it later."
                                confirmLabel="Move to Archive"
                                destructive
                                onConfirm={() => handleDeletePage(page.id)}
                                trigger={(
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={loading === page.id || Boolean(editingPageId)}
                                    className="min-h-11 min-w-11 text-destructive hover:text-destructive"
                                    aria-label={`Move page ${index + 1} to Archive`}
                                  >
                                    {loading === page.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                  </Button>
                                )}
                              />
                            </div>
                          </div>

                          {editingPageId === page.id ? (
                            <RichPageEditor
                              page={{ ...page, version: page.version ?? 1 }}
                              chapterId={chapterId}
                              bookId={bookId}
                              bookTitle={bookTitle}
                              chapterTitle={chapterTitle}
                              pageNumber={index + 1}
                              pageCount={pages.length}
                              previousPageId={pages[index - 1]?.id}
                              nextPageId={pages[index + 1]?.id}
                              focusModeActive={focusModeActive}
                              onFocusModeChange={setFocusModeActive}
                              onNavigatePage={setEditingPageId}
                              autoSave={bookStatus !== 'PUBLISHED'}
                              onClose={() => {
                                setFocusModeActive(false);
                                setEditingPageId(null);
                                onEditingChange?.(false);
                              }}
                              onDiscard={() => {
                                void (async () => {
                                  try {
                                    const response = await fetch(`/api/chapters/${chapterId}`);
                                    if (!response.ok) throw new Error();
                                    const data = await response.json();
                                    const refreshed: Page[] = [...data.texts].sort(
                                      (a, b) => a.orderIndex - b.orderIndex,
                                    );
                                    setPages(refreshed); notifyParent(refreshed);
                                  } catch { toast.error('Reload the chapter to see the latest saved pages.'); }
                                  setFocusModeActive(false);
                                  setEditingPageId(null); onEditingChange?.(false);
                                })();
                              }}
                              onSaved={saved => {
                                const updated = pages.map(p => p.id === saved.id ? { ...p, ...saved } : p);
                                setPages(updated);
                                notifyParent(updated);
                              }}
                            />
                          ) : (
                            <div
                              role="button"
                              tabIndex={0}
                              aria-label={`Edit page ${index + 1}`}
                              className="prose prose-sm max-w-none cursor-pointer rounded border p-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              onClick={() => startEditing(page)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault();
                                  startEditing(page);
                                }
                              }}
                            >
                              {page.documentJson
                                ? <RichPreview doc={(page.documentJson as RichDocument).doc} />
                                : renderContentPreview(page.content)}
                            </div>
                          )}

                          {hasAudio && (
                            <div className="mt-4 pt-4 border-t">
                              <h5 className="text-sm font-medium mb-2">
                                Audio Timing (seconds)
                              </h5>
                              <div className="flex items-center gap-4">
                                <div className="flex-1 space-y-1">
                                  <Label
                                    htmlFor={`start-time-${page.id}`}
                                    className="text-xs"
                                  >
                                    Start Time
                                  </Label>
                                  <div className="flex gap-1">
                                    <Input
                                      id={`start-time-${page.id}`}
                                      type="number"
                                      step="0.1"
                                      placeholder="e.g., 0.0"
                                      value={page.audioStartTime ?? ''}
                                      onChange={(e) =>
                                        handleTimeChange(
                                          page.id,
                                          'audioStartTime',
                                          e.target.value,
                                        )
                                      }
                                    />
                                    {audioPath && (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        title="Set from player position"
                                        onClick={() =>
                                          setTimeFromPlayer(
                                            page.id,
                                            'audioStartTime',
                                          )
                                        }
                                      >
                                        <Timer className="h-3 w-3" />
                                      </Button>
                                    )}
                                  </div>
                                </div>
                                <div className="flex-1 space-y-1">
                                  <Label
                                    htmlFor={`end-time-${page.id}`}
                                    className="text-xs"
                                  >
                                    End Time
                                  </Label>
                                  <div className="flex gap-1">
                                    <Input
                                      id={`end-time-${page.id}`}
                                      type="number"
                                      step="0.1"
                                      placeholder="e.g., 5.5"
                                      value={page.audioEndTime ?? ''}
                                      onChange={(e) =>
                                        handleTimeChange(
                                          page.id,
                                          'audioEndTime',
                                          e.target.value,
                                        )
                                      }
                                    />
                                    {audioPath && (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        title="Set from player position"
                                        onClick={() =>
                                          setTimeFromPlayer(
                                            page.id,
                                            'audioEndTime',
                                          )
                                        }
                                      >
                                        <Timer className="h-3 w-3" />
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    )}
                  </SortablePage>
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <Button
            onClick={handleAddPage}
            disabled={loading === 'add-text'}
            variant="outline"
            className="w-full"
          >
            {loading === 'add-text' ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Adding...
              </>
            ) : (
              <>
                <Plus className="mr-2 h-4 w-4" /> Add Page
              </>
            )}
          </Button>
        </>
      ) : (
        <>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={pages.map((p) => p.id)}
              strategy={rectSortingStrategy}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pages.map((page, index) => (
                  <SortablePage key={page.id} id={page.id} className="group">
                    {({ attributes, listeners }) => (
                      <div className="relative">
                        <div className="aspect-3/4 bg-muted rounded-lg border overflow-hidden">
                          <img
                            src={page.imagePath}
                            alt={`Page ${index + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="touch-visible-controls absolute top-2 right-2 opacity-100 transition-opacity flex flex-wrap justify-end gap-1 max-w-[calc(100%-0.5rem)] md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                          <button
                            type="button"
                            {...attributes}
                            {...listeners}
                            className="inline-flex h-11 w-11 touch-none select-none items-center justify-center rounded-md border bg-background text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-grab active:cursor-grabbing"
                            title="Drag to reorder"
                            aria-label={`Reorder page ${index + 1}`}
                          >
                            <GripVertical className="h-4 w-4" />
                          </button>
                          <Button
                              variant="outline"
                              size="sm"
                              className="h-11 min-w-11 bg-background"
                              aria-label={`Replace image on page ${index + 1}`}
                              onClick={() =>
                                document
                                  .getElementById(`replace-${page.id}`)
                                  ?.click()
                              }
                              disabled={loading === page.id}
                              type="button"
                            >
                              {loading === page.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Upload className="h-4 w-4" />
                              )}
                          </Button>
                            <MediaAssetPicker
                              type="IMAGE"
                              triggerLabel="Library"
                              disabled={loading === page.id}
                              onSelect={(asset) => handleUseLibraryImage(asset, page.id)}
                            />
                            <input
                              id={`replace-${page.id}`}
                              type="file"
                              accept={acceptImageTypes}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  handleReplaceImage(page.id, file);
                                }
                                e.target.value = '';
                              }}
                              aria-label={`Choose replacement image for page ${index + 1}`}
                              tabIndex={-1}
                              className="sr-only"
                            />
                          <ConfirmDialog
                            title={`Move page ${index + 1} to Archive?`}
                            description="This moves the page to Archive. You can restore it later."
                            confirmLabel="Move to Archive"
                            destructive
                            onConfirm={() => handleDeletePage(page.id)}
                            trigger={(
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-11 min-w-11 bg-background text-destructive hover:text-destructive"
                                disabled={loading === page.id}
                                aria-label={`Move page ${index + 1} to Archive`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          />
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 text-center">
                          Page {index + 1}
                        </p>
                        {hasAudio && (
                          <div className="mt-2 space-y-2">
                            <div className="space-y-1">
                              <Label
                                htmlFor={`start-time-${page.id}`}
                                className="text-xs sr-only"
                              >
                                Start Time
                              </Label>
                              <div className="flex gap-1">
                                <Input
                                  id={`start-time-${page.id}`}
                                  type="number"
                                  step="0.1"
                                  placeholder="Start (s)"
                                  value={page.audioStartTime ?? ''}
                                  onChange={(e) =>
                                    handleTimeChange(
                                      page.id,
                                      'audioStartTime',
                                      e.target.value,
                                    )
                                  }
                                  className="h-11 text-sm"
                                />
                                {audioPath && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-11 w-11 px-0"
                                    aria-label={`Set page ${index + 1} start time from audio position`}
                                    title="Set from player position"
                                    onClick={() =>
                                      setTimeFromPlayer(
                                        page.id,
                                        'audioStartTime',
                                      )
                                    }
                                  >
                                    <Timer className="h-3 w-3" />
                                  </Button>
                                )}
                              </div>
                            </div>
                            <div className="space-y-1">
                              <Label
                                htmlFor={`end-time-${page.id}`}
                                className="text-xs sr-only"
                              >
                                End Time
                              </Label>
                              <div className="flex gap-1">
                                <Input
                                  id={`end-time-${page.id}`}
                                  type="number"
                                  step="0.1"
                                  placeholder="End (s)"
                                  value={page.audioEndTime ?? ''}
                                  onChange={(e) =>
                                    handleTimeChange(
                                      page.id,
                                      'audioEndTime',
                                      e.target.value,
                                    )
                                  }
                                  className="h-11 text-sm"
                                />
                                {audioPath && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-11 w-11 px-0"
                                    aria-label={`Set page ${index + 1} end time from audio position`}
                                    title="Set from player position"
                                    onClick={() =>
                                      setTimeFromPlayer(page.id, 'audioEndTime')
                                    }
                                  >
                                    <Timer className="h-3 w-3" />
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </SortablePage>
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <div className="flex min-h-11 items-center gap-3 text-sm">
            <input
              id="optimize-images"
              type="checkbox"
              checked={optimizeImages}
              onChange={(e) => setOptimizeImages(e.target.checked)}
              className="h-4 w-4 rounded border-input text-emerald-600 focus:ring-emerald-500"
            />
            <Label
              htmlFor="optimize-images"
              className="text-xs text-muted-foreground font-normal cursor-pointer"
            >
              Optimize images on upload (resize to{' '}
              {uploadLimits.imageOptimizeMaxWidth}×
              {uploadLimits.imageOptimizeMaxHeight}, WebP, quality{' '}
              {uploadLimits.imageOptimizeQuality})
            </Label>
          </div>

          <Button
              onClick={() =>
                document.getElementById('add-image-upload')?.click()
              }
              disabled={loading === 'add-image'}
              variant="outline"
              className="min-h-11 w-full"
              type="button"
              aria-label="Add page images"
            >
              {loading === 'add-image' ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Uploading...
                </>
              ) : (
                <>
                  <Plus className="mr-2 h-4 w-4" /> Add Images
                </>
              )}
          </Button>
          <MediaAssetPicker
            type="IMAGE"
            disabled={loading === 'add-image'}
            onSelect={(asset) => handleUseLibraryImage(asset)}
          />
          <input
            id="add-image-upload"
            type="file"
            accept={acceptImageTypes}
            multiple
            onChange={handleImageUpload}
            aria-label="Choose page images"
            tabIndex={-1}
            className="sr-only"
          />
        </>
      )}
    </div>
  );
}
