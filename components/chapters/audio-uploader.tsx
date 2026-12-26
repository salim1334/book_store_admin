'use client';

import { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { UploadFeedback } from '@/components/ui/upload-feedback';
import { MediaAssetPicker } from '@/components/media/media-asset-picker';
import { Music, Upload, Trash2, Loader2, Play, Pause } from 'lucide-react';
import {
  uploadLimits,
  MAX_AUDIO_SIZE_BYTES,
  isSupportedAudioType,
} from '@/lib/config/upload-limits';
import {
  xhrUpload,
  formatBytes,
  type UploadProgress,
} from '@/lib/upload/xhr-upload';

interface AudioUploaderProps {
  chapterId: string;
  audioPath?: string | null;
  onUpdate: (data: { audioPath: string | null }) => void;
}

const audioTypeLabels: Record<string, string> = {
  'audio/mpeg': 'MP3',
  'audio/mp4': 'MP4/M4A',
  'audio/x-m4a': 'M4A',
  'audio/aac': 'AAC',
};

export function AudioUploader({
  chapterId,
  audioPath,
  onUpdate,
}: AudioUploaderProps) {
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentAudioPath, setCurrentAudioPath] = useState<string | null>(
    audioPath || null,
  );
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(
    null,
  );
  const [uploadError, setUploadError] = useState<{
    message: string;
    guideHref: string;
  } | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const supportedAudioLabels = uploadLimits.supportedAudioTypes
    .map((t) => audioTypeLabels[t] || t)
    .join(', ');
  const maxAudioLabel = `${uploadLimits.audioMaxSizeMb}MB`;
  const acceptAudioTypes = uploadLimits.supportedAudioTypes.join(',');

  const clearUploadFeedback = () => {
    setUploadProgress(null);
    setUploadError(null);
  };

  // Sync local state when parent updates the audioPath prop
  useEffect(() => {
    setCurrentAudioPath(audioPath || null);
  }, [audioPath]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    clearUploadFeedback();

    if (!isSupportedAudioType(file.type)) {
      const message = `Invalid file type (${file.type}). Supported: ${supportedAudioLabels}`;
      setUploadError({
        message,
        guideHref: '/dashboard/guide#preparing-audio',
      });
      toast.error(message);
      e.target.value = '';
      return;
    }

    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      const message = `File too large (${formatBytes(file.size)}). Max: ${maxAudioLabel}`;
      setUploadError({
        message,
        guideHref: '/dashboard/guide#preparing-audio',
      });
      toast.error(message);
      e.target.value = '';
      return;
    }

    setLoading(true);
    setUploadProgress({
      percent: 0,
      loaded: 0,
      total: file.size,
      etaSeconds: 0,
    });

    try {
      const data = await xhrUpload<{ audioPath: string }>({
        method: 'POST',
        endpoint: `/api/chapters/${chapterId}/audio`,
        file,
        fieldName: 'audio',
        onProgress: setUploadProgress,
      });

      setCurrentAudioPath(data.audioPath);
      onUpdate({ audioPath: data.audioPath });
      toast.success('Audio uploaded successfully.');
      clearUploadFeedback();
    } catch (error: any) {
      console.error('Error uploading audio:', error);
      const message = error?.message || 'Failed to upload audio';
      setUploadError({
        message,
        guideHref: '/dashboard/guide#preparing-audio',
      });
      toast.error(message);
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  const handleUseLibraryAudio = async (assetId: string) => {
    setLoading(true);
    clearUploadFeedback();
    try {
      const response = await fetch(`/api/media-assets/${assetId}/use`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'chapter-audio', chapterId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not use this audio.');
      setCurrentAudioPath(data.audioPath);
      onUpdate({ audioPath: data.audioPath });
      toast.success('Audio selected from your library.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not use this audio.';
      setUploadError({ message, guideHref: '/dashboard/guide#preparing-audio' });
      toast.error(message);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/chapters/${chapterId}/audio`, { method: 'DELETE' });
      if (response.ok) {
        setCurrentAudioPath(null);
        onUpdate({ audioPath: null });
        toast.success('Audio deleted successfully.');
        return;
      }
      const error = await response.json();
      toast.error(error.error || 'Failed to delete audio');
      return false;
    } catch (error) {
      console.error('Error deleting audio:', error);
      toast.error('An error occurred');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const togglePlay = () => {
    if (!audioRef.current) return;

    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      audioRef.current.play();
      setPlaying(true);
    }
  };

  const handleAudioEnded = () => {
    setPlaying(false);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2">
              <Music className="h-5 w-5 shrink-0" />
              Audio Narration
            </CardTitle>
            <CardDescription>
              Add optional audio narration. Supported formats:{' '}
              {supportedAudioLabels} (max {maxAudioLabel}).
            </CardDescription>
          </div>
          {!currentAudioPath && (
            <>
              <Button
                variant="outline"
                disabled={loading}
                onClick={() => uploadInputRef.current?.click()}
                type="button"
                className="min-h-11 w-full sm:w-auto"
                aria-label="Upload audio narration"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="mr-2 h-4 w-4" />
                    Upload Audio
                  </>
                )}
              </Button>
              <MediaAssetPicker type="AUDIO" disabled={loading} onSelect={(asset) => handleUseLibraryAudio(asset.id)} />
              <input
                ref={uploadInputRef}
                type="file"
                accept={acceptAudioTypes}
                onChange={handleUpload}
                aria-label="Choose audio narration file"
                tabIndex={-1}
                className="sr-only"
              />
            </>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <UploadFeedback progress={uploadProgress} error={uploadError} defaultLabel="Uploading audio..." />

        {!currentAudioPath ? (
          <div className="rounded-lg border-2 border-dashed py-8 text-center">
            <Music className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="mt-2 text-sm text-muted-foreground">No audio narration yet</p>
            <p className="text-xs text-muted-foreground mt-1">
              Supported formats: {supportedAudioLabels} (max {maxAudioLabel})
            </p>
            <p className="text-xs text-muted-foreground mt-2">
              Tip: Export as MP3 or M4A at 64–96 kbps for voice. A 30-min
              chapter should be under 15MB.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-4 border rounded-lg bg-muted">
              <div className="shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={togglePlay}
                  className="h-11 w-11 rounded-full"
                  aria-label={playing ? 'Pause audio preview' : 'Play audio preview'}
                >
                  {playing ? (
                    <Pause className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4 ml-0.5" />
                  )}
                </Button>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">Audio Narration</p>
                <p className="text-xs text-muted-foreground truncate">
                  {currentAudioPath}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                    variant="outline"
                    size="sm"
                    disabled={loading}
                    onClick={() => replaceInputRef.current?.click()}
                    type="button"
                    className="min-h-11"
                    aria-label="Replace audio narration"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Replacing...
                      </>
                    ) : (
                      <>
                        <Upload className="mr-2 h-4 w-4" />
                        Replace
                      </>
                    )}
                </Button>
                <MediaAssetPicker type="AUDIO" disabled={loading} onSelect={(asset) => handleUseLibraryAudio(asset.id)} />
                <input
                    ref={replaceInputRef}
                    type="file"
                    accept={acceptAudioTypes}
                    onChange={handleUpload}
                    aria-label="Choose replacement audio file"
                    tabIndex={-1}
                    className="sr-only"
                />
                <ConfirmDialog
                  title="Delete audio narration?"
                  description="This removes the narration from this chapter. You can upload another file later."
                  confirmLabel="Delete audio"
                  destructive
                  onConfirm={handleDelete}
                  trigger={(
                    <Button variant="outline" size="sm" className="min-h-11 text-destructive hover:text-destructive" aria-label="Delete audio narration">
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </Button>
                  )}
                />
              </div>
            </div>
            <audio
              ref={audioRef}
              src={currentAudioPath}
              onEnded={handleAudioEnded}
              className="w-full"
              controls
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
