import { Extension, Node, mergeAttributes } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';

const blockId = () => globalThis.crypto?.randomUUID?.() ??
  'b_' + Math.random().toString(36).slice(2) + Date.now().toString(36);

/** IDs survive edits and moves; split and pasted blocks receive fresh IDs. */
export const StableBlocks = Extension.create({
  name: 'stableBlocks',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading', 'codeBlock'],
      attributes: {
        id: { default: null, parseHTML: element => element.getAttribute('data-block-id'),
          renderHTML: attrs => attrs.id ? { 'data-block-id': attrs.id } : {} },
        dir: { default: 'auto', parseHTML: element => element.getAttribute('dir') || 'auto',
          renderHTML: attrs => ({ dir: attrs.dir || 'auto' }) },
        lang: { default: null, parseHTML: element => element.getAttribute('lang'),
          renderHTML: attrs => attrs.lang ? { lang: attrs.lang } : {} },
      },
    }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction(transactions, _old, state) {
        if (!transactions.some(t => t.docChanged)) return null;
        const seen = new Set<string>();
        const tr = state.tr;
        state.doc.descendants((node, pos) => {
          if (!['paragraph', 'heading', 'codeBlock'].includes(node.type.name)) return;
          const id = node.attrs.id as string | null;
          if (!id || seen.has(id)) tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: blockId() });
          else seen.add(id);
        });
        return tr.docChanged ? tr : null;
      },
    })];
  },
});

export const Callout = Node.create({
  name: 'callout', group: 'block', content: 'block+', defining: true,
  addAttributes() { return { kind: { default: 'note' } }; },
  parseHTML() { return [{ tag: 'aside[data-callout]' }]; },
  renderHTML({ node, HTMLAttributes }) {
    return ['aside', mergeAttributes(HTMLAttributes, { 'data-callout': node.attrs.kind, class: 'rich-callout' }), 0];
  },
});

export const Footnote = Node.create({
  name: 'footnote', group: 'inline', inline: true, atom: true,
  addAttributes() { return { text: { default: '' } }; },
  parseHTML() { return [{ tag: 'span[data-footnote]' }]; },
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-footnote': node.attrs.text,
      title: node.attrs.text, class: 'rich-footnote', contenteditable: 'false' }), '※'];
  },
});
