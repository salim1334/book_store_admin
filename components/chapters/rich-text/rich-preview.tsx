import { Fragment, type ReactNode } from 'react';
import { safeLink, textAssetPath, type RichNode } from '@/lib/rich-text/document';

function render(node: RichNode, key: number): ReactNode {
  const children = node.content?.map(render);
  const attrs = node.attrs ?? {};
  if (node.type === 'text') {
    let text: ReactNode = node.text;
    for (const mark of node.marks ?? []) {
      if (mark.type === 'bold') text = <strong>{text}</strong>;
      else if (mark.type === 'italic') text = <em>{text}</em>;
      else if (mark.type === 'underline') text = <u>{text}</u>;
      else if (mark.type === 'strike') text = <s>{text}</s>;
      else if (mark.type === 'code') text = <code>{text}</code>;
      else if (mark.type === 'link' && safeLink(mark.attrs?.href))
        text = <a href={mark.attrs.href} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>{text}</a>;
    }
    return <Fragment key={key}>{text}</Fragment>;
  }
  const props = { key, dir: (attrs.dir === 'rtl' || attrs.dir === 'ltr' ? attrs.dir : 'auto') as 'rtl' | 'ltr' | 'auto',
    lang: typeof attrs.lang === 'string' ? attrs.lang : undefined };
  switch (node.type) {
    case 'paragraph': return <p {...props}>{children}</p>;
    case 'heading': return attrs.level === 1 ? <h1 {...props}>{children}</h1> :
      attrs.level === 2 ? <h2 {...props}>{children}</h2> : <h3 {...props}>{children}</h3>;
    case 'bulletList': return <ul key={key}>{children}</ul>;
    case 'orderedList': return <ol key={key} start={Number(attrs.start ?? 1)}>{children}</ol>;
    case 'listItem': return <li key={key}>{children}</li>;
    case 'blockquote': return <blockquote key={key}>{children}</blockquote>;
    case 'codeBlock': return <pre {...props}><code>{children}</code></pre>;
    case 'hardBreak': return <br key={key} />;
    case 'horizontalRule': return <hr key={key} />;
    case 'callout': return <aside key={key} className="rich-callout">{children}</aside>;
    case 'footnote': return <sup key={key} title={String(attrs.text)} className="rich-footnote">※</sup>;
    case 'image': return textAssetPath(attrs.src) ? <figure key={key}>
      <img src={attrs.src} alt={String(attrs.alt ?? '')} />
      {typeof attrs.title === 'string' && <figcaption>{attrs.title}</figcaption>}
    </figure> : null;
    case 'table': return <table key={key}><tbody>{children}</tbody></table>;
    case 'tableRow': return <tr key={key}>{children}</tr>;
    case 'tableCell': return <td key={key} colSpan={Number(attrs.colspan ?? 1)} rowSpan={Number(attrs.rowspan ?? 1)}>{children}</td>;
    case 'tableHeader': return <th key={key} colSpan={Number(attrs.colspan ?? 1)} rowSpan={Number(attrs.rowspan ?? 1)}>{children}</th>;
    default: return <Fragment key={key}>{children}</Fragment>;
  }
}

export function RichPreview({ doc }: { doc: RichNode }) {
  return <div className="rich-prose">{doc.content?.map(render)}</div>;
}
