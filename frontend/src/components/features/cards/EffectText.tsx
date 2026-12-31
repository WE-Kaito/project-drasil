import type { EffectToken } from '@drasil/shared';
import { Tooltip } from '../../molecules/Tooltip';

// Chip styles of the old HighlightedKeyWords.tsx, verbatim.
const square = 'rounded-[3px] px-[3px] pt-[4px] pb-[2px] mr-[2px] text-[ghostwhite]';
const timingBg = {
  pink: 'bg-[linear-gradient(to_top,#5e173c,#b5485d)]',
  blue: 'bg-[linear-gradient(to_top,#292E96FF,#454dd9)]',
} as const;
const rule = `${square} relative mr-[8px]! bg-[linear-gradient(to_top,#0c0c0c,#2a2a2a)] font-medium leading-[0.5] tracking-[1px] after:absolute after:top-[7px] after:right-[-3px] after:-z-10 after:size-[8px] after:rotate-45 after:bg-[linear-gradient(320deg,#151515,#212121)] after:content-['_']`;
const nameChip =
  'border border-[#e7e7e7] bg-[rgba(15,0,30,0.5)] px-[2px] pt-[3px] font-normal text-[ghostwhite]';
const traitChip =
  'rounded-[4px] border border-[#8c6b23ff] bg-[rgba(15,0,30,0.5)] px-[2px] pt-[3px] font-normal text-[ghostwhite]';
const specialBase =
  'mr-[4px] rounded-[2px] px-[3px] pt-[4px] pb-[2px] font-normal text-[ghostwhite]';
const special = `${specialBase} bg-[linear-gradient(0deg,rgb(35,140,81)_0%,rgb(11,105,68)_100%)]`;
const evolution = `${specialBase} bg-[linear-gradient(0deg,rgb(4,76,94)_0%,rgb(6,164,159)_100%)]`;

/**
 * A keyword pill too long for its line never breaks inside itself: it stays on one line and its
 * font shrinks until it fits (human 2026-12-29, divergence #158; the long "Decode (…)" keywords).
 * The app notices it by measuring: every pill's width in its own em (`--kw-w`; paddings and tips
 * are em-sized, so the number holds at every font size) is written onto the pill, and the rule in
 * `index.css` turns it into a font size against the text's line width (`[data-kw-fit]`, a size
 * container). One shared observer, outside React: it measures a pill when it is laid out and again
 * when its size changes (web font loaded, text shrunk). The tolerance keeps the pixel rounding of
 * a shrunk pill from writing a new value each time; the value is written in the next frame, not
 * inside the observer's delivery (that would resize an observed element: "ResizeObserver loop").
 */
const KW_STEP = 0.05;
const KW_TOLERANCE = 0.15;
function measurePill(el: HTMLElement) {
  const fontSize = Number.parseFloat(getComputedStyle(el).fontSize);
  if (!el.offsetWidth || !fontSize) return;
  const em = Math.ceil(el.offsetWidth / fontSize / KW_STEP) * KW_STEP;
  const known = Number.parseFloat(el.style.getPropertyValue('--kw-w'));
  if (!(Math.abs(em - known) <= KW_TOLERANCE)) el.style.setProperty('--kw-w', em.toFixed(2));
}
const pillSizes =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver((entries) => {
        const pills = entries.map((entry) => entry.target as HTMLElement);
        requestAnimationFrame(() => pills.forEach(measurePill));
      });
function fitPill(el: HTMLSpanElement) {
  pillSizes?.observe(el);
  return () => pillSizes?.unobserve(el);
}

/** Angle-bracket keyword pill with its explanation + Rulings link (old KeywordTooltip). */
function KeywordChip({ token }: { token: Extract<EffectToken, { type: 'keyword' }> }) {
  return (
    <Tooltip
      arrowColor="#ffccbc"
      className="bg-[#ffccbc] font-sans text-[1.1rem] font-normal text-black"
      content={
        <>
          {token.explanation + ' '}
          <a
            href={token.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-[20px] w-fit items-center rounded-[5px] border border-[rgb(22,171,255)] bg-[rgb(56,111,240)] pt-[3px] pr-[3px] pb-[1px] font-medium text-[ghostwhite] shadow-[inset_5px_5px_5px_5px_rgba(255,255,255,0.3)]"
          >
            ℹ️ Rulings
          </a>
        </>
      }
    >
      {/* `--kw-h`: the old pill's height (23 px at 16 px: content + 4 / 2 px padding). */}
      <span
        ref={fitPill}
        data-keyword
        className="keyword-tag mr-[2px] cursor-help bg-[linear-gradient(to_top,#883b09,#ce570d)] pt-[3px] pb-[3px] text-[ghostwhite] [--kw-h:1.4375em]"
      >
        {token.label}
      </span>
    </Tooltip>
  );
}

function renderToken(token: EffectToken, key: number) {
  switch (token.type) {
    case 'text':
      return <span key={key}>{token.text}</span>;
    case 'br':
      return <br key={key} />;
    case 'timing':
      return (
        <span key={key} data-chip="timing" className={`${square} ${timingBg[token.variant]}`}>
          {token.label}
        </span>
      );
    case 'rule':
      return (
        <span key={key} data-chip="rule" className={rule}>
          {token.label}
        </span>
      );
    case 'trait':
      return (
        <span key={key} data-chip="trait" className={traitChip}>
          {token.label}
        </span>
      );
    case 'special':
    case 'burst-chip':
      return (
        <span key={key} data-chip="special" className={special}>
          {token.label}
        </span>
      );
    case 'evolution':
      return (
        <span key={key} data-chip="evolution" className={evolution}>
          {token.label}
        </span>
      );
    case 'name':
      return (
        <span key={key} data-chip="name" className={nameChip}>
          {token.label}
        </span>
      );
    case 'keyword':
      return <KeywordChip key={key} token={token} />;
  }
}

/**
 * Highlighted effect text from precomputed tokens. Keys are token positions: a token list never
 * changes for a card, so index keys are stable.
 */
export function EffectText({ tokens }: { tokens: readonly EffectToken[] }) {
  return <>{tokens.map(renderToken)}</>;
}
