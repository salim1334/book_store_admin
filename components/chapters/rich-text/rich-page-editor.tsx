'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import type { JSONContent } from '@tiptap/core';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { legacyDocument, safeLink, type RichDocument } from '@/lib/rich-text/document';
import { Callout, Footnote, StableBlocks } from './extensions';
import { RichPreview } from './rich-preview';
import type { RichNode } from '@/lib/rich-text/document';
import './rich-prose.css';

export type RichPage = {
  id: string; content?: string; version: number; documentJson?: unknown;
};

export function RichPageEditor({ page, chapterId, bookId, autoSave, onSaved, onClose, onDiscard }: {
  page: RichPage; chapterId: string; bookId: string;
  autoSave: boolean;
  onSaved: (page: RichPage) => void; onClose: () => void; onDiscard: () => void;
}) {
  const version = useRef(page.version);
  const latest = useRef<RichDocument | null>(null);
  const dirty = useRef(false);
  const mounted = useRef(true);
  const flight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef<() => Promise<boolean>>(async () => false);
  const savedCallback = useRef(onSaved);
  savedCallback.current = onSaved;
  const [status, setStatus] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const [preview, setPreview] = useState(false);
  const [panel, setPanel] = useState<'link' | 'image' | 'footnote' | null>(null);
  const [value, setValue] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [previewWidth, setPreviewWidth] = useState<'phone' | 'desktop'>('phone');
  const [recovery, setRecovery] = useState<{ version: number; document: RichDocument } | null>(null);
  const [draftExport, setDraftExport] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const initial = useRef(
    (page.documentJson as RichDocument | null)?.doc ?? legacyDocument(page.content ?? '', page.id).doc,
  );
  const draftKey = `rich-draft:${bookId}:${chapterId}:${page.id}`;

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    if (flight.current) {
      const ok = await flight.current;
      return ok && dirty.current ? saveRef.current() : ok;
    }
    if (!dirty.current || !latest.current) return true;
    const snapshot = latest.current;
    const task = (async () => {
      if (mounted.current) setStatus('saving');
      try {
        const response = await fetch(`/api/chapters/${chapterId}/pages/${page.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ documentJson: snapshot, expectedVersion: version.current }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not save page');
        version.current = data.version;
        dirty.current = latest.current !== snapshot;
        if (!dirty.current) {
          try { sessionStorage.removeItem(draftKey); } catch { /* Storage may be disabled. */ }
        } else {
          try { sessionStorage.setItem(draftKey, JSON.stringify({ version: version.current, document: latest.current })); }
          catch { /* Storage may be disabled. */ }
        }
        if (mounted.current) {
          savedCallback.current(data);
          setStatus(dirty.current ? 'dirty' : 'saved');
        }
        return true;
      } catch (error) {
        if (mounted.current) {
          setStatus('error');
          toast.error(error instanceof Error ? error.message : 'Could not save page');
        }
        return false;
      }
    })();
    flight.current = task;
    const ok = await task;
    flight.current = null;
    return ok;
  }, [chapterId, page.id, draftKey]);
  saveRef.current = flush;

  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false } }),
      StableBlocks, Callout, Footnote, Image.configure({ allowBase64: false }), TableKit,
    ],
    content: initial.current as JSONContent,
    editorProps: {
      attributes: { class: 'rich-prose', 'aria-label': 'Page content' },
      transformPastedHTML: html => html.replace(/<img\b[^>]*>/gi, ''),
    },
    onUpdate: ({ editor: current }) => {
      latest.current = { schemaVersion: 1, doc: current.getJSON() as RichDocument['doc'] };
      dirty.current = true;
      try { sessionStorage.setItem(draftKey, JSON.stringify({ version: version.current, document: latest.current })); }
      catch { /* The server save still works without browser storage. */ }
      setStatus('dirty');
      if (timer.current) clearTimeout(timer.current);
      if (autoSave) timer.current = setTimeout(() => void saveRef.current(), 900);
    },
  });

  useEffect(() => {
    mounted.current = true;
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      window.removeEventListener('beforeunload', warn);
    };
  }, []);

  useEffect(() => {
    if (!editor) return;
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft?.document?.schemaVersion === 1 && draft.document.doc?.type === 'doc') {
          setRecovery(draft);
          editor.setEditable(false, false);
        }
      }
    } catch { /* Ignore invalid or unavailable browser storage. */ }
  }, [editor, draftKey]);

  if (!editor) return <p>Loading editor…</p>;
  const command = (label: string, active: boolean, action: () => void) => (
    <Button key={label} type="button" size="sm" variant={active ? 'default' : 'outline'}
      aria-pressed={active} onMouseDown={event => event.preventDefault()} onClick={action}>
      {label}
    </Button>
  );
  const openPanel = (next: typeof panel) => {
    setValue(next === 'link' ? String(editor.getAttributes('link').href ?? '') : '');
    setFile(null); setCaption(''); setPanel(next);
  };
  const insert = async () => {
    if (panel === 'link') {
      if (!safeLink(value)) { toast.error('Enter a valid https, http or email link.'); return; }
      editor.chain().focus().extendMarkRange('link').setLink({ href: value }).run();
    } else if (panel === 'footnote') {
      if (!value.trim() || value.length > 2000) { toast.error('Enter a footnote up to 2,000 characters.'); return; }
      editor.chain().focus().insertContent({ type: 'footnote', attrs: { text: value.trim() } }).run();
    } else if (panel === 'image') {
      if (!file || !value.trim()) { toast.error('Choose an image and add alternative text.'); return; }
      setUploading(true);
      try {
        const form = new FormData(); form.set('image', file);
        const response = await fetch(`/api/books/${bookId}/text-assets`, { method: 'POST', body: form });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Image upload failed');
        editor.chain().focus().setImage({ src: data.src, alt: value.trim(), title: caption.trim() || undefined }).run();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Image upload failed'); return;
      } finally { setUploading(false); }
    }
    setPanel(null);
  };
  const setBlockAttr = (attrs: Record<string, string>) => {
    const type = ['heading', 'codeBlock', 'paragraph'].find(name => editor.isActive(name));
    if (type) editor.chain().focus().updateAttributes(type, attrs).run();
  };
  const copyDraft = (document: RichDocument | null) => {
    const json = JSON.stringify(document, null, 2);
    if (!navigator.clipboard) { setDraftExport(json); return; }
    void navigator.clipboard.writeText(json).then(
      () => toast.success('Draft copied'), () => setDraftExport(json),
    );
  };
  const headings: { text: string; position: number; level: number }[] = [];
  editor.state.doc.descendants((node, position) => {
    if (node.type.name === 'heading') headings.push({
      text: node.textContent || 'Untitled heading', position, level: Number(node.attrs.level),
    });
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-sm text-muted-foreground">
          {{ saved: 'Saved', saving: 'Saving…', dirty: 'Unsaved changes', error: 'Save failed' }[status]}
        </span>
        <div className="flex gap-2">
          {!autoSave && status !== 'saved' && <Button type="button" size="sm"
            disabled={status === 'saving'} onClick={() => void flush()}>Save</Button>}
          <Button type="button" variant="outline" size="sm" onClick={() => {
            setPreview(!preview); editor.setEditable(preview && !recovery, false);
          }}>{preview ? 'Edit' : 'Preview'}</Button>
          {status === 'error' && <Button type="button" size="sm" onClick={() => void flush()}>Retry</Button>}
          {status === 'error' && <Button type="button" variant="outline" size="sm" onClick={() => {
            copyDraft(latest.current);
          }}>Copy draft</Button>}
          {status === 'error' && <Button type="button" variant="outline" size="sm" onClick={() => {
            toast('Discard unsaved changes?', {
              description: 'The saved page will remain on the server.',
              action: { label: 'Discard', onClick: () => {
                dirty.current = false;
                try { sessionStorage.removeItem(draftKey); } catch {}
                onDiscard();
              } },
              cancel: { label: 'Cancel', onClick: () => {} },
            });
          }}>Discard changes</Button>}
          <Button type="button" size="sm" onClick={async () => {
            if (await flush() && !dirty.current) onClose();
            else if (dirty.current && await flush() && !dirty.current) onClose();
          }}>{!autoSave && status !== 'saved' ? 'Save and close' : 'Done'}</Button>
        </div>
      </div>
      {!autoSave && <p className="text-sm text-muted-foreground">
        Saving changes to a published book removes it from the catalog until it is published again.
      </p>}
      {recovery && <div className="rounded border p-3 space-y-2">
        <p className="text-sm">An unsaved draft was found in this tab.</p>
        <div className="flex flex-wrap gap-2">
          {recovery.version === version.current && <Button type="button" size="sm" onClick={() => {
            editor.setEditable(true, false);
            editor.commands.setContent(recovery.document.doc as JSONContent, { emitUpdate: true });
            setRecovery(null);
          }}>Recover draft</Button>}
          <Button type="button" variant="outline" size="sm" onClick={() => {
            copyDraft(recovery.document);
          }}>Copy draft</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => {
            try { sessionStorage.removeItem(draftKey); } catch {}
            setRecovery(null); editor.setEditable(!preview, false);
          }}>Discard draft</Button>
        </div>
      </div>}
      {draftExport && <div className="space-y-2">
        <p className="text-sm">Select and copy your draft:</p>
        <textarea className="w-full rounded border p-2 font-mono text-xs" rows={6} readOnly value={draftExport} />
        <Button type="button" variant="outline" size="sm" onClick={() => setDraftExport(null)}>Close</Button>
      </div>}
      {preview && <div className="flex gap-2">
        {(['phone', 'desktop'] as const).map(width => <Button key={width} type="button" size="sm"
          variant={previewWidth === width ? 'default' : 'outline'} onClick={() => setPreviewWidth(width)}>{width}</Button>)}
      </div>}
      {!preview && <fieldset disabled={!!recovery} className="flex flex-wrap gap-1 rounded-lg border p-2" aria-label="Formatting">
        {command('Text', editor.isActive('paragraph'), () => { editor.chain().focus().setParagraph().run(); })}
        {([1, 2, 3] as const).map(level => command('H' + level, editor.isActive('heading', { level }),
          () => { editor.chain().focus().toggleHeading({ level }).run(); }))}
        {command('Bold', editor.isActive('bold'), () => { editor.chain().focus().toggleBold().run(); })}
        {command('Italic', editor.isActive('italic'), () => { editor.chain().focus().toggleItalic().run(); })}
        {command('Underline', editor.isActive('underline'), () => { editor.chain().focus().toggleUnderline().run(); })}
        {command('Strike', editor.isActive('strike'), () => { editor.chain().focus().toggleStrike().run(); })}
        {command('Bullets', editor.isActive('bulletList'), () => { editor.chain().focus().toggleBulletList().run(); })}
        {command('Numbered', editor.isActive('orderedList'), () => { editor.chain().focus().toggleOrderedList().run(); })}
        {command('Quote', editor.isActive('blockquote'), () => { editor.chain().focus().toggleBlockquote().run(); })}
        {command('Code', editor.isActive('code'), () => { editor.chain().focus().toggleCode().run(); })}
        {command('Code block', editor.isActive('codeBlock'), () => { editor.chain().focus().toggleCodeBlock().run(); })}
        {command('Divider', false, () => { editor.chain().focus().setHorizontalRule().run(); })}
        {command('Link', editor.isActive('link'), () => openPanel('link'))}
        {command('Tip', editor.isActive('callout', { kind: 'tip' }), () => {
          if (editor.isActive('callout')) editor.chain().focus().lift('callout').run();
          else editor.chain().focus().wrapIn('callout', { kind: 'tip' }).run();
        })}
        {(['note', 'warning'] as const).map(kind => command(kind === 'note' ? 'Note' : 'Warning',
          editor.isActive('callout', { kind }), () => {
            if (editor.isActive('callout')) editor.chain().focus().lift('callout').run();
            else editor.chain().focus().wrapIn('callout', { kind }).run();
          }))}
        {command('Image', false, () => openPanel('image'))}
        {command('Table', false, () => { editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run(); })}
        {editor.isActive('table') && command('Delete table', false, () => { editor.chain().focus().deleteTable().run(); })}
        {editor.isActive('table') && command('Add row', false, () => { editor.chain().focus().addRowAfter().run(); })}
        {editor.isActive('table') && command('Add column', false, () => { editor.chain().focus().addColumnAfter().run(); })}
        {command('Footnote', false, () => openPanel('footnote'))}
        {command('Undo', false, () => { editor.chain().focus().undo().run(); })}
        {command('Redo', false, () => { editor.chain().focus().redo().run(); })}
        <select aria-label="Paragraph direction" className="rounded border px-2 text-sm" defaultValue="auto"
          onChange={event => setBlockAttr({ dir: event.target.value })}>
          <option value="auto">Auto direction</option><option value="rtl">RTL</option><option value="ltr">LTR</option>
        </select>
        <select aria-label="Paragraph language" className="rounded border px-2 text-sm" defaultValue=""
          onChange={event => setBlockAttr({ lang: event.target.value })}>
          <option value="">Auto language</option><option value="ar">Arabic</option>
          <option value="am">Amharic</option><option value="en">English</option>
        </select>
      </fieldset>}
      {!preview && panel && <div className="flex flex-wrap gap-2 rounded border p-3">
        {panel === 'image' && <Input type="file" accept="image/jpeg,image/png,image/webp"
          onChange={event => setFile(event.target.files?.[0] ?? null)} />}
        <Input aria-label={panel === 'image' ? 'Alternative text' : panel}
          placeholder={panel === 'link' ? 'https://…' : panel === 'image' ? 'Alternative text' : 'Footnote text'}
          value={value} onChange={event => setValue(event.target.value)} />
        {panel === 'image' && <Input aria-label="Caption" placeholder="Caption (optional)"
          value={caption} onChange={event => setCaption(event.target.value)} />}
        <Button type="button" disabled={uploading} onClick={() => void insert()}>Insert</Button>
        {panel === 'link' && <Button type="button" variant="outline" onClick={() => {
          editor.chain().focus().unsetLink().run(); setPanel(null);
        }}>Remove link</Button>}
        <Button type="button" variant="outline" onClick={() => setPanel(null)}>Cancel</Button>
      </div>}
      <div className="flex flex-col gap-4 lg:flex-row">
        {!preview && headings.length > 0 && <details className="rounded border p-3 lg:w-48 lg:shrink-0" open>
          <summary className="cursor-pointer text-sm font-semibold">Page outline</summary>
          <div className="mt-2 space-y-1">
            {headings.map(h => <button key={h.position} type="button" className="block text-start text-sm hover:underline"
              style={{ paddingInlineStart: (h.level - 1) * 8 }} onClick={() => {
                editor.chain().focus().setTextSelection(h.position + 1).scrollIntoView().run();
              }}>{h.text}</button>)}
          </div>
        </details>}
        <div className={`mx-auto w-full min-w-0 rounded-lg border bg-background p-4 md:p-6 ${preview && previewWidth === 'phone' ? 'max-w-[390px]' : ''}`}>
          {preview ? <RichPreview doc={editor.getJSON() as RichNode} /> : <EditorContent editor={editor} />}
        </div>
      </div>
    </div>
  );
}
