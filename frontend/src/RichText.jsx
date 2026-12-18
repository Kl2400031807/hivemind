import React from 'react';

// Renders the small Markdown subset Hindsight answers use (headings, lists,
// **bold**, *italic*, `code`) as React elements. Text is never injected as
// HTML, so model output cannot add markup or scripts to the page.
function inline(text, key) {
  const parts = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    const k = `${key}-${match.index}`;
    if (token.startsWith('**')) parts.push(<strong key={k}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('`')) parts.push(<code key={k}>{token.slice(1, -1)}</code>);
    else parts.push(<em key={k}>{token.slice(1, -1)}</em>);
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function RichText({ text }) {
  const blocks = [];
  let list = null;
  const flush = () => {
    if (list) blocks.push(list);
    list = null;
  };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.type !== type) {
        flush();
        list = { type, items: [] };
      }
      list.items.push(<li key={i}>{inline((bullet || numbered)[1], i)}</li>);
      return;
    }
    flush();
    if (!line) return;
    if (heading) blocks.push(<h4 key={i}>{inline(heading[1], i)}</h4>);
    else blocks.push(<p key={i}>{inline(line, i)}</p>);
  });
  flush();
  return (
    <div className="rich-text">
      {blocks.map((b, i) =>
        b.type === 'ul' ? (
          <ul key={`l${i}`}>{b.items}</ul>
        ) : b.type === 'ol' ? (
          <ol key={`l${i}`}>{b.items}</ol>
        ) : (
          b
        ),
      )}
    </div>
  );
}
