import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { documentPlainText, parseRichDocument, textAssetPath, type RichNode } from './document';

export class RichTextError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export async function readPageBody(request: Request): Promise<Record<string, unknown>> {
  const limit = 256 * 1024;
  if (Number(request.headers.get('content-length') ?? 0) > limit)
    throw new RichTextError('Page request is too large.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new RichTextError('Request body is required.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new RichTextError('Page request is too large.', 413); }
    chunks.push(value);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new RichTextError('Invalid JSON body.'); }
}

function imagePaths(node: RichNode): string[] {
  return [
    ...(node.type === 'image' && textAssetPath(node.attrs?.src) ? [node.attrs.src] : []),
    ...(node.content ?? []).flatMap(imagePaths),
  ];
}

export async function saveRichPage(input: {
  chapterId: string; pageId: string; expectedVersion: number; document: unknown;
}) {
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1)
    throw new RichTextError('A page revision is required.');
  let document;
  try { document = parseRichDocument(input.document); }
  catch (error) { throw new RichTextError(error instanceof Error ? error.message : 'Invalid document'); }
  const content = documentPlainText(document.doc);
  if (!content.trim()) throw new RichTextError('Page content is required.');
  const paths = imagePaths(document.doc);
  return prisma.$transaction(async tx => {
    const chapter = await tx.chapter.findUnique({ where: { id: input.chapterId }, include: { book: true } });
    if (!chapter || chapter.deletedAt || chapter.book.deletedAt || chapter.book.type !== 'TEXT')
      throw new RichTextError('Text chapter not found.', 404);
    for (const path of [...new Set(paths)].sort()) {
      const id = path.split('/').pop()!;
      // Serialize against the asset cleanup command before saving references.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM text_assets WHERE id = ${id} AND bookId = ${chapter.bookId} FOR UPDATE
      `;
      if (!rows.length) throw new RichTextError('An image does not belong to this book.');
    }
    const updated = await tx.chapterText.updateMany({
      where: { id: input.pageId, chapterId: input.chapterId, version: input.expectedVersion, deletedAt: null },
      data: { content, documentJson: document as unknown as Prisma.InputJsonValue, version: { increment: 1 } },
    });
    if (!updated.count) throw new RichTextError('This page changed. Reload before saving.', 409);
    await tx.chapter.update({ where: { id: chapter.id }, data: { version: { increment: 1 } } });
    await tx.book.updateMany({
      where: { id: chapter.bookId, status: 'PUBLISHED' },
      data: { status: 'UNPUBLISHED_CHANGES', version: { increment: 1 } },
    });
    return tx.chapterText.findUniqueOrThrow({ where: { id: input.pageId } });
  });
}
