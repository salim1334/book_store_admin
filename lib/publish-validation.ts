import { validateAudioTimings } from './audio-timing';
import { MAX_TEXT_PAGE_CHARS } from './config/upload-limits';
import { parseRichDocument } from './rich-text/document';

interface PublishTextPage {
  content: string | null;
  documentJson?: unknown;
  audioStartTime?: number | null;
  audioEndTime?: number | null;
}

interface PublishImagePage {
  imagePath: string | null;
  audioStartTime?: number | null;
  audioEndTime?: number | null;
}

interface PublishChapter {
  title: string;
  pages: PublishImagePage[];
  texts: PublishTextPage[];
  audios: { audioPath: string | null }[];
}

interface PublishBook {
  title: string;
  type: 'IMAGE' | 'TEXT' | string;
  coverImage: string | null;
  pdfPath?: string | null;
  audioParts?: {
    audioPath: string | null;
    timingLinks?: unknown;
    pageRange?: unknown;
  }[];
  chapters: PublishChapter[];
}

function validatePartMetadata(part: NonNullable<PublishBook['audioParts']>[number]): string | null {
  if (!part.audioPath?.trim()) return 'Audio file is missing.';
  if (part.pageRange != null) {
    const range = part.pageRange as { startPage?: number; endPage?: number };
    if (!Number.isInteger(range.startPage) || !Number.isInteger(range.endPage) ||
      range.startPage! < 1 || range.endPage! < range.startPage!) {
      return 'Page range must contain valid start and end pages.';
    }
  }
  if (part.timingLinks != null) {
    if (!Array.isArray(part.timingLinks)) return 'Timing links must be an array.';
    for (const link of part.timingLinks) {
      if (!link || !Number.isFinite(link.startTime) || !Number.isFinite(link.endTime) ||
        link.startTime < 0 || link.endTime <= link.startTime ||
        !Number.isInteger(link.page) || link.page < 1) {
        return 'A timing link needs valid start and end times and a page number.';
      }
    }
  }
  return null;
}

/**
 * Validates a book before publishing.
 * Returns a list of human-readable issues; an empty list means the book
 * is ready to publish.
 */
export function validateBookForPublish(book: PublishBook): string[] {
  const issues: string[] = [];

  if (!book.title?.trim()) {
    issues.push('Book must have a title.');
  }

  for (const [index, part] of (book.audioParts ?? []).entries()) {
    const error = validatePartMetadata(part);
    if (error) issues.push(`Audio part ${index + 1}: ${error}`);
  }

  if (book.type === 'PDF') {
    if (!book.pdfPath?.trim()) issues.push('PDF books must have an uploaded PDF.');
    return issues;
  }

  if (!book.chapters || book.chapters.length === 0) {
    if (!book.pdfPath?.trim()) issues.push('Book must have a PDF or at least one chapter.');
    return issues;
  }

  book.chapters.forEach((chapter, chapterIndex) => {
    const label = `Chapter ${chapterIndex + 1} ("${chapter.title}")`;
    const pages = book.type === 'IMAGE' ? chapter.pages : chapter.texts;

    if (!pages || pages.length === 0) {
      issues.push(`${label} has no pages.`);
      return;
    }

    if (book.type === 'TEXT') {
      chapter.texts.forEach((page, pageIndex) => {
        const content = page.content?.trim() ?? '';
        if (page.documentJson != null) {
          try { parseRichDocument(page.documentJson); }
          catch { issues.push(`${label}, page ${pageIndex + 1} has invalid rich content.`); }
          if (!content) issues.push(`${label}, page ${pageIndex + 1} is empty.`);
          return;
        }
        if (!content) {
          issues.push(`${label}, page ${pageIndex + 1} is empty.`);
        } else if (content.length > MAX_TEXT_PAGE_CHARS) {
          issues.push(
            `${label}, page ${pageIndex + 1} exceeds the ${MAX_TEXT_PAGE_CHARS} character limit. Move the extra text to an additional page.`,
          );
        }
      });
    } else {
      chapter.pages.forEach((page, pageIndex) => {
        if (!page.imagePath) {
          issues.push(`${label}, page ${pageIndex + 1} is missing its image.`);
        }
      });
    }

    const hasAudio = !!chapter.audios?.[0]?.audioPath;
    const timingError = validateAudioTimings(pages, hasAudio);
    if (timingError) {
      issues.push(`${label}: ${timingError}`);
    }
  });

  return issues;
}
