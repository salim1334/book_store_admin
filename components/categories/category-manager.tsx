'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import Link from 'next/link';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormMessage } from '@/components/ui/form-message';
import { LoadingState } from '@/components/ui/loading-state';
import { Tags } from 'lucide-react';

type Category = {
  id: string; nameAm: string; nameAr: string; nameEn: string;
  isSystem: boolean; sortOrder: number; _count: { books: number };
};
type Fields = Pick<Category, 'nameAm' | 'nameAr' | 'nameEn' | 'sortOrder'>;
const empty: Fields = { nameAm: '', nameAr: '', nameEn: '', sortOrder: 100 };

export function CategoryManager() {
  const [items, setItems] = useState<Category[]>([]);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [fields, setFields] = useState<Fields>(empty);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/categories?counts=1', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load categories.');
      setItems((await response.json()).items);
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load categories.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function start(item?: Category) {
    setFields(item ? { nameAm: item.nameAm, nameAr: item.nameAr, nameEn: item.nameEn, sortOrder: item.sortOrder } : empty);
    setEditing(item?.id ?? 'new');
    setError(null);
  }
  async function mutate(url: string, method: 'POST' | 'PATCH' | 'DELETE') {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' },
        ...(method === 'DELETE' ? {} : { body: JSON.stringify(fields) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? 'Category operation failed.');
      setEditing(null);
      toast.success('Categories updated.');
      await load();
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Category operation failed.';
      setError(message);
      toast.error(message);
      return false;
    }
    finally { setBusy(false); }
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-3xl font-bold">Book categories</h1>
        <p className="text-muted-foreground">Manage categories available to authors and readers.</p></div>
      <Button className="min-h-11" disabled={busy} onClick={() => start()}>Add category</Button>
    </div>
    {error && <div className="flex flex-wrap items-center gap-3">
      <FormMessage className="flex-1">{error}</FormMessage>
      <Button variant="outline" onClick={() => void load()}>Reload list</Button>
    </div>}
    <Link className="text-sm underline" href="/dashboard/categories/review">Review unassigned books</Link>
    {editing && <form className="space-y-4 rounded-lg border p-4" onSubmit={(e) => {
      e.preventDefault();
      void mutate(editing === 'new' ? '/api/categories' : '/api/categories/' + editing,
        editing === 'new' ? 'POST' : 'PATCH');
    }}>
      <h2 className="text-lg font-semibold">{editing === 'new' ? 'Add category' : 'Edit category'}</h2>
      {(['nameAm', 'nameAr', 'nameEn'] as const).map((key) => <div key={key} className="space-y-1">
        <Label htmlFor={key}>{{ nameAm: 'Amharic', nameAr: 'Arabic', nameEn: 'English' }[key]}</Label>
        <Input id={key} dir="auto" required maxLength={100} value={fields[key]}
          onChange={(e) => setFields({ ...fields, [key]: e.target.value })} />
      </div>)}
      <div className="space-y-1"><Label htmlFor="sortOrder">Custom category order</Label>
        <Input id="sortOrder" type="number" min={0} max={1000000} required value={fields.sortOrder}
          onChange={(e) => setFields({ ...fields, sortOrder: Number(e.target.value) })} />
      </div>
      <div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={busy} type="submit">Save</Button>
        <Button className="min-h-11" type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button></div>
    </form>}
    {loading && <LoadingState label="Loading categories..." />}
    {!loading && !error && items.length === 0 && (
      <div className="rounded-lg border">
        <EmptyState
          icon={<Tags className="h-8 w-8" />}
          title="No categories yet"
          description="Add a category to help authors organize their books."
          action={<Button onClick={() => start()}>Add category</Button>}
        />
      </div>
    )}
    <div className="space-y-2">{items.map((item) => <div key={item.id}
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
      <div><div className="font-semibold" dir="auto">{item.nameEn} · {item.nameAm} · {item.nameAr}</div>
        <div className="text-sm text-muted-foreground">{item.isSystem ? 'Protected built-in' : 'Custom'} ·{' '}
          <Link className="underline" href={'/dashboard/categories/review?categoryId=' + encodeURIComponent(item.id)}>{item._count.books} books</Link>
        </div></div>
      {!item.isSystem && <div className="flex gap-2">
        <Button className="min-h-11" variant="outline" disabled={busy} onClick={() => start(item)}>Edit</Button>
        <ConfirmDialog
          title={`Delete "${item.nameEn}"?`}
          description="This permanently removes the category. Move any assigned books before deleting it."
          confirmLabel="Delete category"
          destructive
          onConfirm={() => mutate('/api/categories/' + item.id, 'DELETE')}
          trigger={(
            <Button className="min-h-11" variant="outline" disabled={busy || item._count.books > 0}
              title={item._count.books > 0 ? 'Reassign books first' : 'Delete category'}>
              Delete
            </Button>
          )}
        />
      </div>}
    </div>)}</div>
    <p className="text-sm text-muted-foreground">Built-in categories are permanent. Reassign all books before deleting a custom category.</p>
  </div>;
}
