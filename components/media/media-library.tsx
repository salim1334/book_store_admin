'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Music2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormMessage } from '@/components/ui/form-message';
import { LoadingState } from '@/components/ui/loading-state';
import { UploadFeedback } from '@/components/ui/upload-feedback';
import { formatBytes } from '@/lib/upload/xhr-upload';
import { xhrUpload, type UploadProgress } from '@/lib/upload/xhr-upload';

type MediaType = 'IMAGE' | 'AUDIO' | 'PDF';
interface MediaAssetItem {
  id: string;
  ownerName: string;
  type: MediaType;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  tags: string[];
  archivedAt: string | null;
  createdAt: string;
  publicUrl: string;
  usageCount: number;
  usageLabels: string[];
  hasMoreUsages: boolean;
}

interface AssetResponse {
  assets: MediaAssetItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export function MediaLibrary() {
  const [assets, setAssets] = useState<MediaAssetItem[]>([]);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState<MediaType | ''>('');
  const [tag, setTag] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const [uploadType, setUploadType] = useState<MediaType>('IMAGE');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTags, setUploadTags] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [uploadError, setUploadError] = useState<{ message: string; guideHref?: string } | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadAssets = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ page: String(page) });
    if (search) params.set('search', search);
    if (type) params.set('type', type);
    if (tag.trim()) params.set('tag', tag.trim());
    if (includeArchived) params.set('archived', 'true');
    try {
      const response = await fetch(`/api/media-assets?${params}`, { signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load the media library.');
      const result = data as AssetResponse;
      setAssets(result.assets);
      setTotal(result.total);
      setHasMore(result.hasMore);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Could not load the media library.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [includeArchived, page, search, tag, type]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadAssets(controller.signal), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadAssets]);

  const updateAsset = async (assetId: string, body: Record<string, unknown>) => {
    setPendingAction(assetId);
    setError(null);
    try {
      const response = await fetch(`/api/media-assets/${assetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update this asset.');
      await loadAssets();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this asset.');
      return false;
    } finally {
      setPendingAction(null);
    }
  };

  const deleteAsset = async (assetId: string) => {
    setPendingAction(assetId);
    try {
      const response = await fetch(`/api/media-assets/${assetId}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not delete this asset.');
      await loadAssets();
      return true;
    } finally {
      setPendingAction(null);
    }
  };

  const uploadAsset = async () => {
    if (!uploadFile) return;
    setUploading(true);
    setUploadError(null);
    setUploadProgress({ percent: 0, loaded: 0, total: uploadFile.size, etaSeconds: 0 });
    try {
      await xhrUpload<{ id: string }>({
        method: 'POST',
        endpoint: '/api/media-assets',
        file: uploadFile,
        fieldName: 'file',
        extraFields: { type: uploadType, tags: uploadTags },
        onProgress: setUploadProgress,
      });
      setUploadFile(null);
      setUploadTags('');
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      await loadAssets();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not upload this file.';
      setUploadError({ message });
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Media Library</h1>
        <p className="text-sm text-muted-foreground">
          Browse your uploaded images, audio, and PDFs. Assets stay with their owner and show where they are used.
        </p>
      </header>

      <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="Upload media to the library">
        <h2 className="font-semibold">Add media</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Media type
            <select className="min-h-11 rounded-md border bg-background px-3 text-sm text-foreground" value={uploadType}
              onChange={(event) => { setUploadType(event.target.value as MediaType); setUploadFile(null); if (uploadInputRef.current) uploadInputRef.current.value = ''; }}>
              <option value="IMAGE">Image</option><option value="AUDIO">Audio</option><option value="PDF">PDF</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium text-muted-foreground sm:col-span-2">
            File
            <Input ref={uploadInputRef} className="min-h-11 text-sm text-foreground" type="file"
              accept={uploadType === 'IMAGE' ? 'image/jpeg,image/png,image/webp' : uploadType === 'AUDIO' ? 'audio/*' : 'application/pdf,.pdf'}
              disabled={uploading} onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)} />
          </label>
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            Tags, separated by commas
            <Input className="min-h-11 text-sm text-foreground" value={uploadTags} onChange={(event) => setUploadTags(event.target.value)} placeholder="lesson, cover" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" className="min-h-11" disabled={!uploadFile || uploading} onClick={() => void uploadAsset()}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            {uploading ? 'Uploading…' : 'Upload to library'}
          </Button>
          {uploadFile && <span className="text-sm text-muted-foreground">{uploadFile.name} · {formatBytes(uploadFile.size)}</span>}
        </div>
        <UploadFeedback progress={uploadProgress} error={uploadError} defaultLabel={`Uploading ${uploadType.toLowerCase()}...`} />
      </section>

      <section aria-label="Media library filters" className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative sm:col-span-2">
          <span className="sr-only">Search media</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="min-h-11 pl-9" value={query} onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }} placeholder="Search filenames" />
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Type
          <select className="min-h-11 rounded-md border bg-background px-3 text-sm text-foreground" value={type}
            onChange={(event) => { setType(event.target.value as MediaType | ''); setPage(1); }}>
            <option value="">All media</option>
            <option value="IMAGE">Images</option>
            <option value="AUDIO">Audio</option>
            <option value="PDF">PDFs</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Tag
          <Input className="min-h-11 text-sm text-foreground" value={tag} onChange={(event) => {
            setTag(event.target.value);
            setPage(1);
          }} placeholder="Filter by tag" />
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
          <input type="checkbox" className="h-4 w-4 rounded border-input" checked={includeArchived}
            onChange={(event) => { setIncludeArchived(event.target.checked); setPage(1); }} />
          Include archived assets
        </label>
      </section>

      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{total} {total === 1 ? 'asset' : 'assets'}</span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" disabled={page <= 1 || loading}
            aria-label="Previous media page" onClick={() => setPage((current) => current - 1)}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span>Page {page}</span>
          <Button type="button" variant="outline" size="icon" className="min-h-11 min-w-11" disabled={!hasMore || loading}
            aria-label="Next media page" onClick={() => setPage((current) => current + 1)}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>

      {loading ? <LoadingState label="Loading media library..." className="min-h-48" /> : assets.length === 0 ? (
        <EmptyState title="No matching media" description={search || type || tag ? 'Try another search or filter.' : 'Uploaded assets will appear here.'} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {assets.map((asset) => (
            <article key={asset.id} className="min-w-0 overflow-hidden rounded-xl border bg-card">
              <div className="flex h-44 items-center justify-center overflow-hidden bg-muted/50">
                {asset.type === 'IMAGE' ? (
                  // The CloudFront hostname is environment-configured per deployment.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={asset.publicUrl} alt={asset.fileName} className="h-full w-full object-contain" loading="lazy" />
                ) : asset.type === 'AUDIO' ? (
                  <Music2 className="h-12 w-12 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <FileText className="h-12 w-12 text-muted-foreground" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-3 p-4">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold" title={asset.fileName}>{asset.fileName}</h2>
                  <p className="text-xs text-muted-foreground">
                    {asset.type} · {formatBytes(asset.fileSizeBytes)}
                    {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
                    {asset.durationSeconds ? ` · ${Math.floor(asset.durationSeconds / 60)}:${String(asset.durationSeconds % 60).padStart(2, '0')}` : ''}
                  </p>
                  {asset.ownerName && <p className="mt-1 truncate text-xs text-muted-foreground">Owner: {asset.ownerName}</p>}
                </div>
                {asset.type === 'AUDIO' && (
                  <audio controls preload="none" src={asset.publicUrl} className="h-10 w-full" aria-label={`Preview ${asset.fileName}`} />
                )}
                {asset.tags.length > 0 && <div className="flex flex-wrap gap-1" aria-label="Tags">
                  {asset.tags.map((assetTag) => <span key={assetTag} className="rounded-full bg-muted px-2 py-1 text-xs">#{assetTag}</span>)}
                </div>}
                <div className="space-y-1 rounded-lg bg-muted/40 p-2 text-xs">
                  <p className="font-medium">{asset.usageCount === 0 ? 'Not used yet' : `Used in ${asset.usageCount} ${asset.usageCount === 1 ? 'place' : 'places'}`}</p>
                  {asset.usageLabels.map((usage, index) => <p key={`${usage}-${index}`} className="truncate text-muted-foreground">{usage}</p>)}
                  {asset.hasMoreUsages && <p className="text-muted-foreground">and more…</p>}
                </div>
                <div className="space-y-2">
                  <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                    Tags, separated by commas
                    <Input className="min-h-10 text-sm text-foreground" value={tagDrafts[asset.id] ?? asset.tags.join(', ')}
                      onChange={(event) => setTagDrafts((current) => ({ ...current, [asset.id]: event.target.value }))}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void updateAsset(asset.id, { tags: (tagDrafts[asset.id] ?? asset.tags.join(', ')).split(',') });
                        }
                      }} />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={pendingAction === asset.id}
                      onClick={() => void updateAsset(asset.id, { tags: (tagDrafts[asset.id] ?? asset.tags.join(', ')).split(',') })}>
                      Save tags
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={pendingAction === asset.id}
                      onClick={() => void updateAsset(asset.id, { archived: !asset.archivedAt })}>
                      {asset.archivedAt ? <ArchiveRestore className="h-4 w-4" aria-hidden="true" /> : <Archive className="h-4 w-4" aria-hidden="true" />}
                      {asset.archivedAt ? 'Restore' : 'Archive'}
                    </Button>
                    <ConfirmDialog
                      title={`Delete ${asset.fileName}?`}
                      description="This permanently removes the stored file and its catalog entry."
                      confirmLabel="Delete asset"
                      destructive
                      onConfirm={() => deleteAsset(asset.id)}
                      trigger={(
                        <Button type="button" variant="outline" size="sm" className="min-h-11 text-destructive hover:text-destructive"
                          disabled={asset.usageCount > 0 || pendingAction === asset.id}
                          aria-label={asset.usageCount > 0 ? `${asset.fileName} is in use` : `Delete ${asset.fileName}`}>
                          {pendingAction === asset.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                          Delete
                        </Button>
                      )}
                    />
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
