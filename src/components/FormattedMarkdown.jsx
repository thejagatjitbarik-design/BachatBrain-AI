import React from 'react';

function renderInlineFormatting(text, keyPrefix) {
  if (!text) return null;
  // Matches **bold**, __underline__, *italic*, or `code`
  const tokenRegex = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|`[^`]+`)/g;
  const parts = String(text).split(tokenRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-white">
          {renderInlineFormatting(part.slice(2, -2), `${key}-b`)}
        </strong>
      );
    }
    if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
      return (
        <u key={key} className="underline decoration-emerald-400 underline-offset-2 text-emerald-100">
          {renderInlineFormatting(part.slice(2, -2), `${key}-u`)}
        </u>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic text-slate-200">
          {renderInlineFormatting(part.slice(1, -1), `${key}-i`)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-900 text-emerald-300 font-mono text-[11px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

export function FormattedMarkdown({ text }) {
  const lines = String(text || '').split(/\r?\n/);
  const blocks = [];
  let listBuffer = null;

  function flushList() {
    if (!listBuffer) return;
    blocks.push({ ...listBuffer });
    listBuffer = null;
  }

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }

    // Headings (### / ## / #)
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2],
        key: `h-${index}`,
      });
      return;
    }

    // Bullet list (- item or * item)
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!listBuffer || listBuffer.listType !== 'ul') {
        flushList();
        listBuffer = { type: 'list', listType: 'ul', items: [], key: `ul-${index}` };
      }
      listBuffer.items.push(bulletMatch[1]);
      return;
    }

    // Numbered list (1. item)
    const numMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (numMatch) {
      if (!listBuffer || listBuffer.listType !== 'ol') {
        flushList();
        listBuffer = { type: 'list', listType: 'ol', items: [], key: `ol-${index}` };
      }
      listBuffer.items.push(numMatch[1]);
      return;
    }

    flushList();
    blocks.push({ type: 'p', text: line, key: `p-${index}` });
  });

  flushList();

  return (
    <div className="space-y-2 text-xs leading-relaxed text-slate-100">
      {blocks.map((block) => {
        if (block.type === 'heading') {
          return (
            <div
              key={block.key}
              className="font-semibold text-emerald-300 text-xs uppercase tracking-wide pt-1"
            >
              {renderInlineFormatting(block.text, block.key)}
            </div>
          );
        }

        if (block.type === 'list') {
          if (block.listType === 'ol') {
            return (
              <ol key={block.key} className="space-y-1.5 pl-1">
                {block.items.map((item, i) => (
                  <li key={`${block.key}-${i}`} className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span className="flex-1">{renderInlineFormatting(item, `${block.key}-${i}`)}</span>
                  </li>
                ))}
              </ol>
            );
          }
          return (
            <ul key={block.key} className="space-y-1.5 pl-1">
              {block.items.map((item, i) => (
                <li key={`${block.key}-${i}`} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1.5" />
                  <span className="flex-1">{renderInlineFormatting(item, `${block.key}-${i}`)}</span>
                </li>
              ))}
            </ul>
          );
        }

        return <p key={block.key}>{renderInlineFormatting(block.text, block.key)}</p>;
      })}
    </div>
  );
}
