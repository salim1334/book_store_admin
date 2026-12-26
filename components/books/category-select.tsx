'use client';

import { useEffect, useState } from 'react';
import { Label } from '@/components/ui/label';

type Category = { id: string; nameAm: string; nameAr: string; nameEn: string };

export function CategorySelect({ value, onChange, disabled = false }: {
  value: string | null; onChange: (value: string | null) => void; disabled?: boolean;
}) {
  const [items, setItems] = useState<Category[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError(false);
    fetch('/api/catalog/categories', { signal: abort.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Category request failed');
        return response.json() as Promise<{ items: Category[] }>;
      })
      .then((data) => setItems(data.items))
      .catch(() => { if (!abort.signal.aborted) setError(true); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [attempt]);

  const matches = items.filter((item) =>
    [item.nameEn, item.nameAm, item.nameAr].some((name) =>
      name.toLowerCase().includes(query.trim().toLowerCase())));
  const selected = items.find((item) => item.id === value);
  const options = selected && !matches.some((item) => item.id === selected.id)
    ? [selected, ...matches] : matches;

  return <div className="space-y-2">
    <Label htmlFor="book-category">Category</Label>
    <input type="search" aria-label="Search categories" placeholder="Search categories"
      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      value={query} disabled={disabled || loading || error}
      onChange={(event) => setQuery(event.target.value)} />
    <select id="book-category" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      value={value ?? ''} disabled={disabled || loading || error}
      onChange={(event) => onChange(event.target.value || null)}>
      <option value="">Select a category</option>
      {value && !items.some((item) => item.id === value) && <option value={value}>Current category unavailable</option>}
      {options.map((item) => <option key={item.id} value={item.id}>
        {item.nameEn} · {item.nameAm} · {item.nameAr}
      </option>)}
    </select>
    {error ? <p role="alert" className="text-sm text-destructive">Could not load categories.{' '}
      <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
    </p> : <p className="text-sm text-muted-foreground">
      {loading ? 'Loading categories…' : query && matches.length === 0
        ? 'No matching categories.' : 'Required to publish. Drafts can remain unassigned.'}
    </p>}
  </div>;
}
