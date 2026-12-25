/** Shared wire contract. Only these nodes and marks may be persisted. */
export type RichNode = {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: RichNode[];
};

export type RichDocument = { schemaVersion: 1; doc: RichNode };

const nodes = new Set([
  'doc', 'paragraph', 'heading', 'text', 'hardBreak', 'bulletList',
  'orderedList', 'listItem', 'blockquote', 'horizontalRule', 'codeBlock',
  'callout', 'image', 'table', 'tableRow', 'tableCell', 'tableHeader', 'footnote',
]);
const marks = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'link']);
const textBlocks = new Set(['paragraph', 'heading', 'codeBlock']);
const languages = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/;
const ids = /^[a-zA-Z0-9_-]{1,100}$/;

export function safeLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(value).protocol);
  } catch { return false; }
}

export function textAssetPath(value: unknown): value is string {
  return typeof value === 'string' && /^\/api\/text-assets\/[a-zA-Z0-9_-]+$/.test(value);
}

/** Validate and copy only supported attributes. Never render stored HTML. */
export function parseRichDocument(input: unknown): RichDocument {
  if (!input || typeof input !== 'object') throw new Error('Invalid document');
  const envelope = input as Record<string, unknown>;
  if (envelope.schemaVersion !== 1) throw new Error('Unsupported document version');
  let count = 0, chars = 0;
  const seen = new Set<string>();
  function visit(raw: unknown, depth: number): RichNode {
    if (!raw || typeof raw !== 'object' || depth > 16 || ++count > 5000)
      throw new Error('Document is too complex');
    const n = raw as Record<string, unknown>;
    if (typeof n.type !== 'string' || !nodes.has(n.type)) throw new Error('Unsupported content type');
    const result: RichNode = { type: n.type };
    const a = (n.attrs && typeof n.attrs === 'object' ? n.attrs : {}) as Record<string, unknown>;
    const attrs: Record<string, unknown> = {};
    if (textBlocks.has(n.type)) {
      if (typeof a.id !== 'string' || !ids.test(a.id) || seen.has(a.id)) throw new Error('Invalid or duplicate block ID');
      seen.add(String(a.id)); attrs.id = a.id;
      if (a.dir != null) {
        if (!['auto', 'rtl', 'ltr'].includes(String(a.dir))) throw new Error('Invalid text direction');
        attrs.dir = a.dir;
      }
      if (a.lang != null && a.lang !== '') {
        if (typeof a.lang !== 'string' || !languages.test(a.lang)) throw new Error('Invalid language');
        attrs.lang = a.lang;
      }
    }
    if (n.type === 'heading') {
      if (![1, 2, 3].includes(Number(a.level))) throw new Error('Invalid heading level');
      attrs.level = Number(a.level);
    }
    if (n.type === 'orderedList') {
      const start = Number(a.start ?? 1);
      if (!Number.isInteger(start) || start < 1 || start > 9999) throw new Error('Invalid list start');
      attrs.start = start;
    }
    if (n.type === 'codeBlock' && typeof a.language === 'string' && /^[\w+-]{1,30}$/.test(a.language))
      attrs.language = a.language;
    if (n.type === 'callout') {
      if (!['note', 'tip', 'warning'].includes(String(a.kind))) throw new Error('Invalid callout');
      attrs.kind = a.kind;
    }
    if (n.type === 'image') {
      if (!textAssetPath(a.src) || typeof a.alt !== 'string' || !a.alt.trim() || a.alt.length > 500)
        throw new Error('Image requires a managed asset and alternative text');
      attrs.src = a.src; attrs.alt = a.alt;
      if (typeof a.title === 'string') attrs.title = a.title.slice(0, 1000);
    }
    if (n.type === 'footnote') {
      if (typeof a.text !== 'string' || !a.text.trim() || a.text.length > 2000) throw new Error('Invalid footnote');
      attrs.text = a.text;
    }
    if (n.type === 'tableCell' || n.type === 'tableHeader') {
      for (const key of ['colspan', 'rowspan']) {
        const value = Number(a[key] ?? 1);
        if (value !== 1) throw new Error('Merged table cells are not supported yet');
        attrs[key] = value;
      }
      // Fixed column widths from desktop editors are intentionally ignored.
    }
    if (Object.keys(attrs).length) result.attrs = attrs;
    if (n.type === 'text') {
      if (typeof n.text !== 'string' || (chars += n.text.length) > 50000) throw new Error('Text is too long');
      result.text = n.text;
      if (n.marks != null) {
        if (!Array.isArray(n.marks)) throw new Error('Invalid formatting');
        result.marks = n.marks.map((mark: unknown) => {
          if (!mark || typeof mark !== 'object') throw new Error('Invalid formatting');
          const m = mark as { type?: unknown; attrs?: { href?: unknown } };
          if (typeof m.type !== 'string' || !marks.has(m.type)) throw new Error('Unsupported formatting');
          if (m.type === 'link') {
            if (!safeLink(m.attrs?.href)) throw new Error('Unsafe link');
            return { type: 'link', attrs: { href: m.attrs.href } };
          }
          return { type: m.type };
        });
      }
    } else if (n.content != null) {
      if (!Array.isArray(n.content)) throw new Error('Invalid content');
      result.content = n.content.map(child => visit(child, depth + 1));
    }
    return result;
  }
  const doc = visit(envelope.doc, 0);
  if (doc.type !== 'doc') throw new Error('Document root required');
  const inline = new Set(['text', 'hardBreak', 'footnote']);
  const blocks = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote',
    'horizontalRule', 'codeBlock', 'callout', 'image', 'table']);
  function check(n: RichNode) {
    const allowed = n.type === 'doc' || n.type === 'blockquote' || n.type === 'callout' ||
      n.type === 'listItem' || n.type === 'tableCell' || n.type === 'tableHeader' ? blocks :
      n.type === 'paragraph' || n.type === 'heading' ? inline :
      n.type === 'codeBlock' ? new Set(['text']) :
      n.type === 'bulletList' || n.type === 'orderedList' ? new Set(['listItem']) :
      n.type === 'table' ? new Set(['tableRow']) :
      n.type === 'tableRow' ? new Set(['tableCell', 'tableHeader']) : new Set<string>();
    for (const child of n.content ?? []) {
      if (!allowed.has(child.type)) throw new Error('Invalid content nesting');
      check(child);
    }
  }
  check(doc);
  return { schemaVersion: 1, doc };
}

export function documentPlainText(doc: RichNode): string {
  if (doc.type === 'text') return doc.text ?? '';
  if (doc.type === 'hardBreak') return '\n';
  if (doc.type === 'image') return String(doc.attrs?.alt ?? '');
  if (doc.type === 'footnote') return ` [${String(doc.attrs?.text ?? '')}]`;
  const parts = (doc.content ?? []).map(documentPlainText);
  const text = parts.join(['paragraph', 'heading', 'codeBlock'].includes(doc.type) ? '' : '\n');
  if (doc.type === 'heading') return `${'#'.repeat(Math.min(2, Number(doc.attrs?.level ?? 1)))} ${text}`;
  return text;
}

/** Stable IDs for legacy lines are scoped to the existing page ID. */
export function legacyDocument(content: string, pageId: string): RichDocument {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const children: RichNode[] = lines.map((line, index) => {
    const match = /^(#{1,2}) (.*)$/.exec(line.trimStart());
    const value = match ? match[2] : line;
    return {
      type: match ? 'heading' : 'paragraph',
      attrs: { id: `${pageId}_${index}`, dir: 'auto', ...(match ? { level: match[1].length } : {}) },
      ...(value ? { content: [{ type: 'text', text: value }] } : {}),
    };
  });
  return { schemaVersion: 1, doc: { type: 'doc', content: children } };
}
