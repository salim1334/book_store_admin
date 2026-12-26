import Link from 'next/link';
import { FormMessage } from '@/components/ui/form-message';
import { formatBytes, formatEta, type UploadProgress } from '@/lib/upload/xhr-upload';

interface UploadFeedbackProps {
  progress?: (UploadProgress & { label?: string }) | null;
  error?: { message: string; guideHref?: string } | null;
  defaultLabel: string;
}

export function UploadFeedback({ progress, error, defaultLabel }: UploadFeedbackProps) {
  if (!progress && !error) return null;

  const label = progress?.label || defaultLabel;

  return (
    <div className="space-y-3">
      {error && (
        <FormMessage>
          <p className="font-medium">{error.message}</p>
          <p className="mt-1">
            Select the file again to retry.
            {error.guideHref && (
              <>
                {' '}For preparation tips, see the{' '}
                <Link href={error.guideHref} className="font-medium underline underline-offset-4">
                  Content Guide
                </Link>.
              </>
            )}
          </p>
        </FormMessage>
      )}

      {progress && (
        <div className="space-y-2 rounded-lg border p-4" role="group" aria-label={`${label} progress`}>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium">{label}</span>
            <span className="shrink-0 text-muted-foreground">{progress.percent}%</span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
          >
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{formatBytes(progress.loaded)} / {formatBytes(progress.total)}</span>
            <span>About {formatEta(progress.etaSeconds)} remaining</span>
          </div>
        </div>
      )}
    </div>
  );
}
