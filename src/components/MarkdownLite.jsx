import React from 'react';

/**
 * 轻量 Markdown 渲染器（无第三方依赖、无 dangerouslySetInnerHTML）
 * 支持：标题、段落、粗体/斜体/行内代码/链接、有序与无序列表、引用、分隔线、代码块、简单表格。
 */

const INLINE_RE =
  /(\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\))/g;

function safeHref(url) {
  const u = String(url || '').trim();
  if (/^https?:\/\//i.test(u) || /^mailto:/i.test(u)) return u;
  return null;
}

function renderInline(text, keyPrefix = 'i') {
  const source = String(text ?? '');
  const nodes = [];
  let lastIndex = 0;
  let match;
  let idx = 0;
  // A fresh RegExp per call keeps recursion (bold > italic > code) from sharing lastIndex state.
  const re = new RegExp(INLINE_RE.source, 'g');

  while ((match = re.exec(source)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(source.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('**') || token.startsWith('__')) {
      const inner = token.slice(2, -2);
      nodes.push(<strong key={key}>{renderInline(inner, key)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('[')) {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      const href = m ? safeHref(m[2]) : null;
      if (m && href) {
        nodes.push(
          <a key={key} href={href} target="_blank" rel="noopener noreferrer">
            {m[1]}
          </a>
        );
      } else {
        nodes.push(m ? m[1] : token);
      }
    } else if (token.startsWith('*')) {
      const inner = token.slice(1, -1);
      nodes.push(<em key={key}>{renderInline(inner, key)}</em>);
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < source.length) nodes.push(source.slice(lastIndex));
  return nodes;
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

const RE_FENCE = /^\s*```/;
const RE_HEADING = /^\s*(#{1,4})\s+(.*)$/;
const RE_HR = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const RE_UL = /^\s*[-*+•]\s+(.*)$/;
const RE_OL = /^\s*(\d+)[.)]\s+(.*)$/;
const RE_QUOTE = /^\s*>\s?(.*)$/;
const RE_TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;

function parseBlocks(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 代码块
    if (RE_FENCE.test(line)) {
      const code = [];
      i += 1;
      while (i < lines.length && !RE_FENCE.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1; // skip closing fence
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }

    // 标题
    const h = RE_HEADING.exec(line);
    if (h) {
      blocks.push({ type: 'heading', level: h[1].length, text: h[2].trim() });
      i += 1;
      continue;
    }

    // 分隔线
    if (RE_HR.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // 表格
    if (line.includes('|') && i + 1 < lines.length && RE_TABLE_SEP.test(lines[i + 1])) {
      const header = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    // 引用
    if (RE_QUOTE.test(line)) {
      const quote = [];
      while (i < lines.length && RE_QUOTE.test(lines[i])) {
        quote.push(RE_QUOTE.exec(lines[i])[1]);
        i += 1;
      }
      blocks.push({ type: 'quote', text: quote.join(' ') });
      continue;
    }

    // 无序列表
    if (RE_UL.test(line)) {
      const items = [];
      while (i < lines.length) {
        const m = RE_UL.exec(lines[i]);
        if (m) {
          items.push(m[1].trim());
          i += 1;
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // 有序列表
    if (RE_OL.test(line)) {
      const items = [];
      while (i < lines.length) {
        const m = RE_OL.exec(lines[i]);
        if (m) {
          items.push(m[2].trim());
          i += 1;
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // 段落
    const para = [line.trim()];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !RE_FENCE.test(lines[i]) &&
      !RE_HEADING.test(lines[i]) &&
      !RE_HR.test(lines[i]) &&
      !RE_UL.test(lines[i]) &&
      !RE_OL.test(lines[i]) &&
      !RE_QUOTE.test(lines[i])
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'p', text: para.join(' ') });
  }

  return blocks;
}

export default function MarkdownLite({ text, className = '' }) {
  const blocks = parseBlocks(text);

  return (
    <div className={`ai-md ${className}`.trim()}>
      {blocks.map((b, i) => {
        const key = `b-${i}`;
        switch (b.type) {
          case 'heading': {
            const Tag = `h${Math.min(4, Math.max(2, b.level))}`;
            return <Tag key={key}>{renderInline(b.text, key)}</Tag>;
          }
          case 'hr':
            return <hr key={key} />;
          case 'code':
            return (
              <pre key={key}>
                <code>{b.text}</code>
              </pre>
            );
          case 'quote':
            return <blockquote key={key}>{renderInline(b.text, key)}</blockquote>;
          case 'ul':
            return (
              <ul key={key}>
                {b.items.map((it, j) => (
                  <li key={`${key}-${j}`}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key}>
                {b.items.map((it, j) => (
                  <li key={`${key}-${j}`}>{renderInline(it, `${key}-${j}`)}</li>
                ))}
              </ol>
            );
          case 'table':
            return (
              <div className="ai-md-table-wrap" key={key}>
                <table>
                  <thead>
                    <tr>
                      {b.header.map((h, j) => (
                        <th key={`${key}-h-${j}`}>{renderInline(h, `${key}-h-${j}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={`${key}-r-${r}`}>
                        {row.map((cell, c) => (
                          <td key={`${key}-r-${r}-c-${c}`}>{renderInline(cell, `${key}-r-${r}-c-${c}`)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          default:
            return <p key={key}>{renderInline(b.text, key)}</p>;
        }
      })}
    </div>
  );
}
