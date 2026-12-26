'use client';

import { useEffect, useState } from 'react';
import NextImage from 'next/image';
import { ArchiveRestore, BookOpen, FileText, Image as ImageIcon, Loader2, Music2, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormMessage } from '@/components/ui/form-message';
import { LoadingState } from '@/components/ui/loading-state';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

type ArchiveType = 'books' | 'chapters' | 'image-pages' | 'text-pages' | 'audio-narrations' | 'media';
interface ArchiveItem {
  id: string;
  kind: 'book' | 'chapter' | 'image-page' | 'text-page' | 'chapter-audio' | 'media';
  name: string;
  detail: string;
  deletedAt: string;
  ownerName: string;
  publicUrl?: string;
  usageCount?: number;
}
interface ArchiveResponse {
  items: ArchiveItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

const tabs: { id: ArchiveType; label: string; icon: typeof BookOpen }[] = [
  { id: 'books', label: 'Books', icon: BookOpen },
  { id: 'chapters', label: 'Chapters', icon: FileText },
  { id: 'image-pages', label: 'Image pages', icon: ImageIcon },
  { id: 'text-pages', label: 'Text pages', icon: FileText },
  { id: 'audio-narrations', label: 'Audio narrations', icon: Music2 },
  { id: 'media', label: 'Media files', icon: Music2 },
];

export function ArchiveLibrary({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const [type, setType] = useState<ArchiveType>('books');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/archive?type=${type}&page=${page}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load archived items.');
        return data as ArchiveResponse;
      })
      .then((data) => {
        setItems(data.items);
        setTotal(data.total);
        setHasMore(data.hasMore);
        setError(null);
      })
      .catch((cause) => {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        setError(cause instanceof Error ? cause.message : 'Could not load archived items.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, revision, type]);

  async function restore(item: ArchiveItem) {
    setRestoringId(item.id);
    try {
      const response = item.kind === 'media'
        ? await fetch(`/api/media-assets/${item.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ archived: false }),
          })
        : await fetch(`/api/archive/${item.kind}/${item.id}/restore`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not restore this item.');
      toast.success(`${item.name} restored.`);
      if (items.length === 1 && page > 1) {
        setLoading(true);
        setPage((current) => current - 1);
      } else {
        setLoading(true);
        setRevision((current) => current + 1);
      }
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Could not restore this item.');
    } finally {
      setRestoringId(null);
    }
  }

  async function permanentlyDelete(item: ArchiveItem) {
    setDeletingId(item.id);
    try {
      const response = await fetch(`/api/archive/${item.kind}/${item.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not permanently delete this item.');
      toast.success(`${item.name} permanently deleted.`);
      if (items.length === 1 && page > 1) {
        setLoading(true);
        setPage((current) => current - 1);
      } else {
        setLoading(true);
        setRevision((current) => current + 1);
      }
      return true;
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Could not permanently delete this item.');
      return false;
    } finally {
      setDeletingId(null);
    }
  }

  function changeType(nextType: ArchiveType) {
    if (nextType === type) return;
    setLoading(true);
    setType(nextType);
    setPage(1);
  }

  function changePage(nextPage: number) {
    setLoading(true);
    setPage(nextPage);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Archive</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Review, restore, or permanently delete archived content and media. Restored items return to their original book or library.
        </p>
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Archived item types">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const selected = type === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={selected}
              onClick={() => changeType(tab.id)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:bg-accent'}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && <FormMessage>{error}</FormMessage>}
      {loading ? (
        <LoadingState label="Loading archive..." className="min-h-48" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ArchiveRestore className="h-6 w-6" aria-hidden="true" />}
          title={`No archived ${tabs.find((tab) => tab.id === type)?.label.toLowerCase()}`}
          description="Items you delete or archive will appear here and can be restored."
        />
      ) : (
        <>
          <section className="space-y-3" aria-label={`${tabs.find((tab) => tab.id === type)?.label} archive results`}>
            {items.map((item) => (
              <Card key={`${item.kind}-${item.id}`}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    {item.kind === 'media' && item.publicUrl && item.detail.startsWith('IMAGE') ? (
                      <NextImage src={item.publicUrl} alt="" width={48} height={48} unoptimized className="h-12 w-12 rounded-md border border-border object-cover" />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        {item.kind === 'media' && item.detail.startsWith('AUDIO')
                          ? <Music2 className="h-5 w-5" />
                          : item.kind === 'image-page'
                            ? <ImageIcon className="h-5 w-5" />
                            : item.kind === 'book'
                              ? <BookOpen className="h-5 w-5" />
                              : <FileText className="h-5 w-5" />}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{item.detail}</p>
                      <p className="text-xs text-muted-foreground">
                        {isSuperAdmin && `${item.ownerName} · `}Archived {new Date(item.deletedAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  {item.kind === 'media' && item.usageCount ? (
                    <p className="w-full text-xs text-muted-foreground sm:w-auto">
                      Used by {item.usageCount} content item{item.usageCount === 1 ? '' : 's'}; remove those references first.
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 gap-2"
                      disabled={Boolean(restoringId || deletingId)}
                      onClick={() => void restore(item)}
                      aria-label={`Restore ${item.name}`}
                    >
                      {restoringId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                      Restore
                    </Button>
                    <ConfirmDialog
                      title={`Permanently delete ${item.name}?`}
                      description={item.kind === 'book'
                        ? 'This permanently deletes the book, its chapters, and their page records. Uploaded media stays in the Media Library. You cannot restore the book or content.'
                        : item.kind === 'chapter'
                          ? 'This permanently deletes the chapter, its pages, and its narration records. Uploaded media stays in the Media Library.'
                          : item.kind === 'media'
                            ? 'This permanently removes the stored file from cloud storage and deletes its Media Library record. You cannot restore it.'
                            : item.kind === 'chapter-audio'
                              ? 'This permanently deletes the archived narration record. Its file remains in the Media Library so it can still be reused or deleted there.'
                              : item.kind === 'image-page'
                                ? 'This permanently deletes the archived image page record. Its media file remains in the Media Library.'
                                : 'This permanently deletes the archived text page. You cannot restore it.'}
                      confirmLabel="Delete permanently"
                      destructive
                      onConfirm={() => permanentlyDelete(item)}
                      trigger={(
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 gap-2 text-destructive hover:text-destructive"
                          disabled={Boolean(restoringId || deletingId) || Boolean(item.kind === 'media' && item.usageCount)}
                          aria-label={item.kind === 'media' && item.usageCount
                            ? `Cannot permanently delete ${item.name} while it is in use`
                            : `Permanently delete ${item.name}`}
                          title={item.kind === 'media' && item.usageCount ? 'Remove content references before deleting this file.' : undefined}
                        >
                          {deletingId === item.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                          Delete permanently
                        </Button>
                      )}
                    />
                  </div>
                </CardContent>
              </Card>
            ))}
          </section>
          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <span>{total} archived item{total === 1 ? '' : 's'}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="min-h-10" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</Button>
              <span aria-live="polite">Page {page}</span>
              <Button variant="outline" size="sm" className="min-h-10" disabled={!hasMore} onClick={() => changePage(page + 1)}>Next</Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
