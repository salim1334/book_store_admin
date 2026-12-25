export interface AudioTimingPage {
  audioStartTime?: number | null;
  audioEndTime?: number | null;
}

/** Validate supplied page timings. Untimed pages and recordings are allowed. */
export function validateAudioTimings(
  pages: AudioTimingPage[] | null | undefined,
  hasAudio: boolean,
): string | null {
  const ranges: { start: number; end: number; index: number }[] = [];

  for (const [index, page] of (pages ?? []).entries()) {
    const start = page.audioStartTime;
    const end = page.audioEndTime;
    if (start == null && end == null) continue;
    if (!hasAudio) return 'Audio timing values must be removed when no audio is attached.';
    if (start == null || end == null) {
      return `Page ${index + 1} needs both audio start and end time when a timing link is supplied.`;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      return `Page ${index + 1} has invalid audio timing values.`;
    }
    if (start < 0) return `Page ${index + 1} audio start time cannot be negative.`;
    if (end <= start) return `Page ${index + 1} audio end time must be greater than the start time.`;
    ranges.push({ start, end, index });
  }

  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start < ranges[i - 1].end) {
      return `Audio timings overlap between page ${ranges[i - 1].index + 1} and page ${ranges[i].index + 1}.`;
    }
  }
  return null;
}
