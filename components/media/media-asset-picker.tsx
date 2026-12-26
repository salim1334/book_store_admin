'use client';

import { useEffect, useState } from 'react';
import { FileText, Image as ImageIcon, Loader2, Music2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormMessage } from '@/components/ui/form-message';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type MediaType = 'IMAGE' | 'AUDIO' | 'PDF';
export interface PickableMediaAsset {
  id: string;
  type: MediaType;
  fileName: string;
  fileSizeBytes: number;
  publicUrl: string;
  width: number | null;
  height: number | null;
  tags: string[];
}

interface PickerResponse {
  assets: PickableMediaAsset[];
  hasMore: boolean;
}

export function MediaAssetPicker({
  type,
  onSelect,
  disabled = false,
  triggerLabel = 'Choose from library',
}: {
  type: MediaType;
  onSelect: (asset: PickableMediaAsset) => void | Promise<void>;
  disabled?: boolean;
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [assets, setAssets] = useState<PickableMediaAsset[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ type, page: String(page) });
      if (search) params.set('search', search);
      void fetch(`/api/media-assets?${params}`, { signal: controller.signal })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || 'Could not load media assets.');
          const result = data as PickerResponse;
          setAssets(result.assets);
          setHasMore(result.hasMore);
        })
        .catch((cause: unknown) => {
          if (cause instanceof DOMException && cause.name === 'AbortError') return;
          setError(cause instanceof Error ? cause.message : 'Could not load media assets.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, page, search, type]);

  const select = async (asset: PickableMediaAsset) => {
    setPendingId(asset.id);
    setError(null);
    try {
      await onSelect(asset);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not use this asset.');
    } finally {
      setPendingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button type="button" className="min-h-11" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        {triggerLabel}
      </Button>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader className="pr-10">
          <DialogTitle>Choose {type.toLowerCase()} from your library</DialogTitle>
          <DialogDescription>Only assets owned by this book’s author are available here.</DialogDescription>
        </DialogHeader>
        <label className="grid gap-1 text-sm font-medium">
          Search filenames
          <Input autoFocus className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {error && <FormMessage>{error}</FormMessage>}
        {loading ? <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading assets…
        </div> : assets.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            No matching {type.toLowerCase()} assets. Upload a new file to add one to the library.
          </p>
        ) : (
          <div className="grid max-h-[55dvh] gap-2 overflow-y-auto sm:grid-cols-2">
            {assets.map((asset) => (
              <article key={asset.id} className="flex min-w-0 items-center gap-3 rounded-lg border p-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
                  {asset.type === 'IMAGE' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={asset.publicUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : asset.type === 'AUDIO' ? <Music2 className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
                    : <FileText className="h-7 w-7 text-muted-foreground" aria-hidden="true" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={asset.fileName}>{asset.fileName}</p>
                  {asset.tags.length > 0 && <p className="truncate text-xs text-muted-foreground">{asset.tags.map((tag) => `#${tag}`).join(' ')}</p>}
                  {asset.type === 'AUDIO' && <audio controls preload="none" src={asset.publicUrl} className="mt-1 h-8 w-full" aria-label={`Preview ${asset.fileName}`} />}
                </div>
                <Button type="button" className="min-h-11 shrink-0" size="sm" disabled={pendingId !== null}
                  onClick={() => void select(asset)}>
                  {pendingId === asset.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImageIcon className="h-4 w-4" aria-hidden="true" />}
                  Use
                </Button>
              </article>
            ))}
          </div>
        )}
        <div className="flex items-center justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" className="min-h-11" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</Button>
          <span className="text-sm text-muted-foreground">Page {page}</span>
          <Button type="button" variant="outline" className="min-h-11" disabled={!hasMore || loading} onClick={() => setPage((current) => current + 1)}>Next</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
