// Just enough Markdown to show docs/METHODS.md: headings, paragraphs, lists and bold.
import type { ComponentChildren } from 'preact';

const inline = (s: string): ComponentChildren =>
  s.split(/(\*\*[^*]+\*\*)/).map((t) => (t.startsWith('**') ? <strong>{t.slice(2, -2)}</strong> : t));

export function Markdown({ text }: { text: string }) {
  return (
    <>
      {text.trim().split(/\n\s*\n/).flatMap((block) => {
        const lines = block.split('\n');
        const out: ComponentChildren[] = [];
        let para: string[] = [];
        let list: string[] = [];
        const flush = () => {
          if (para.length) out.push(<p>{inline(para.join(' '))}</p>);
          if (list.length) out.push(<ul>{list.map((l) => <li>{inline(l)}</li>)}</ul>);
          para = [];
          list = [];
        };
        for (const l of lines) {
          const h = /^(#{1,3}) (.*)$/.exec(l);
          if (h) {
            flush();
            // The page already has an h1 and an h2 above this text.
            if (h[1].length === 2) out.push(<h3>{inline(h[2])}</h3>);
            if (h[1].length === 3) out.push(<h4>{inline(h[2])}</h4>);
          } else if (l.startsWith('- ')) {
            if (para.length) flush();
            list.push(l.slice(2));
          } else para.push(l);
        }
        flush();
        return out;
      })}
    </>
  );
}
