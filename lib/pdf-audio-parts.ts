type BookAudioPart = {
  id: string;
  title: string;
  audioPath: string;
  orderIndex: number;
};

type AudioChapter = {
  title: string;
  orderIndex: number;
  audios: { id: string; audioPath: string; version: number }[];
};

// The author editor uses chapters to organize recordings for a full-book PDF.
// Expose those recordings through the same contract as standalone PDF audio parts.
export function withPdfAudioParts<T extends {
  type: string;
  audioParts: BookAudioPart[];
  chapters: AudioChapter[];
}>(book: T) {
  if (book.type !== 'PDF') return book;

  const chapterParts = book.chapters.flatMap((chapter) => {
    const audio = chapter.audios[0];
    return audio?.audioPath ? [{
      id: audio.id,
      title: chapter.title,
      audioPath: audio.audioPath,
      version: audio.version,
      orderIndex: chapter.orderIndex,
    }] : [];
  });

  return {
    ...book,
    audioParts: [...book.audioParts, ...chapterParts]
      .sort((a, b) => a.orderIndex - b.orderIndex),
  };
}
