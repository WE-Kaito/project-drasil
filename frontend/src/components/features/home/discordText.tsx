import type { ReactNode } from 'react';

/*
 * Tiny, safe Discord markdown subset for the home news feed (ADR-086): React text nodes only,
 * never HTML. Supported: **bold**, *italic* / _italic_, `code`, http(s) links (bare, <wrapped>
 * and [masked](url)); custom emoji → `:name:`, mentions → `@user` / `@role` / `#channel`,
 * `<t:unix:style>` → a local date. Everything else stays as typed.
 */

const linkClass = 'text-sky-300 underline-offset-2 hover:underline';

/** Discord's `<…>` tokens to plain text; wrapped `<https://…>` loses its brackets. */
export function plainDiscordTokens(text: string): string {
  return text
    .replace(/<a?:(\w+):\d+>/g, ':$1:')
    .replace(/<@!?\d+>/g, '@user')
    .replace(/<@&\d+>/g, '@role')
    .replace(/<#\d+>/g, '#channel')
    .replace(/<t:(-?\d+)(?::[tTdDfFR])?>/g, (_, s: string) =>
      new Date(Number(s) * 1000).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    )
    .replace(/<(https?:\/\/[^\s>]+)>/g, '$1');
}

const INLINE =
  /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|`([^`\n]+)`|\*\*([^\n]+?)\*\*|\*([^*\n]+)\*|(?<!\w)_([^_\n]+)_(?!\w)|(https?:\/\/[^\s<>]+)/g;

/** A bare URL without trailing sentence punctuation (the punctuation stays text). */
function splitUrl(url: string): [string, string] {
  const m = /[.,!?:;)'"]+$/.exec(url);
  return m ? [url.slice(0, m.index), m[0]] : [url, ''];
}

const link = (href: string, label: ReactNode, key: string) => (
  <a key={key} href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
    {label}
  </a>
);

function inline(text: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const key = `${keyPrefix}${i++}`;
    if (m.index > last) out.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    const [, maskText, maskUrl, code, bold, star, under, url] = m;
    if (maskUrl !== undefined) out.push(link(maskUrl, maskText, key));
    else if (code !== undefined)
      out.push(
        <code key={key} className="rounded bg-black/30 px-1 font-mono text-[0.9em]">
          {code}
        </code>,
      );
    else if (bold !== undefined)
      out.push(
        <strong key={key} className="font-semibold">
          {inline(bold, `${key}.`)}
        </strong>,
      );
    else if (star !== undefined || under !== undefined)
      out.push(<em key={key}>{inline((star ?? under)!, `${key}.`)}</em>);
    else if (url !== undefined) {
      const [href, rest] = splitUrl(url);
      out.push(link(href, href, key));
      if (rest) out.push(rest);
    }
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Discord message text as React nodes (render inside a `whitespace-pre-wrap` element). */
export function renderDiscordText(text: string): ReactNode[] {
  return inline(plainDiscordTokens(text), 'k');
}
