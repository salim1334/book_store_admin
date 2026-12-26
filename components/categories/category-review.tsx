'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

type Category = { id: string; nameEn: string; nameAm: string; nameAr: string };
type Book = { id: string; title: string; status: string; version: number;
  categoryId: string | null; deletedAt: string | null; author: { name: string } };

export function CategoryReview({ categoryId }: { categoryId?: string }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (after?: string) => {
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (categoryId) params.set('categoryId', categoryId);
      if (after) params.set('after', after);
      const response = await fetch('/api/categories/review?' + params, { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load books.');
      const data = await response.json();
      setBooks((old) => after ? [...old, ...data.items] : data.items);
      setCategories(data.categories);
      setCursor(data.nextCursor);
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load books.'); }
    finally { setBusy(false); }
  }, [categoryId]);
  useEffect(() => { void load(); }, [load]);

  async function assign(book: Book) {
    if (!selected[book.id]) return;
    setBusy(true);
    try {
      const response = await fetch('/api/categories/assign', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId: book.id, categoryId: selected[book.id], version: book.version }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? 'Assignment failed.');
      toast.success('Category assigned.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Assignment failed.'); }
    finally { setBusy(false); }
  }

  return <div className="space-y-4">
    <Link className="text-sm underline" href="/dashboard/categories">Back to categories</Link>
    <h1 className="text-3xl font-bold">{categoryId ? 'Review category assignments' : 'Classify unassigned books'}</h1>
    <p className="text-muted-foreground">Assigning a category here updates classification and preserves publication status. Deleted books are included for reference cleanup.</p>
    {error && <p role="alert" className="text-destructive">{error} <button className="underline" onClick={() => void load()}>Reload</button></p>}
    {!busy && books.length === 0 && <p>No matching books.</p>}
    {books.map((book) => <div key={book.id} className="space-y-2 rounded border p-4">
      <h2 className="font-semibold">{book.title}</h2>
      <p className="text-sm text-muted-foreground">{book.author.name} · {book.status}{book.deletedAt ? ' · Deleted' : ''}</p>
      <div className="flex flex-wrap gap-2">
        <select aria-label={'Category for ' + book.title} className="rounded border px-3 py-2"
          value={selected[book.id] ?? ''} onChange={(e) => setSelected({ ...selected, [book.id]: e.target.value })}>
          <option value="">Select category</option>
          {categories.filter((c) => c.id !== book.categoryId).map((c) =>
            <option key={c.id} value={c.id}>{c.nameEn} · {c.nameAm} · {c.nameAr}</option>)}
        </select>
        <Button disabled={busy || !selected[book.id]} onClick={() => void assign(book)}>Assign</Button>
      </div>
    </div>)}
    {busy && <p>Loading…</p>}
    {cursor && <Button disabled={busy} variant="outline" onClick={() => void load(cursor)}>Load more</Button>}
  </div>;
}
