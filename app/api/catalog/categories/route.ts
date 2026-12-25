import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { listCategories } from '@/lib/book-categories';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const body = JSON.stringify({ items: await listCategories() });
    const etag = '"' + createHash('sha256').update(body).digest('hex') + '"';
    const headers = { ETag: etag, 'Cache-Control': 'public, max-age=0, must-revalidate' };
    if (request.headers.get('if-none-match') === etag) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(body, {
      headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (error) {
    console.error('Category catalog unavailable', error);
    return NextResponse.json({ error: 'Category catalog unavailable' }, { status: 500 });
  }
}
