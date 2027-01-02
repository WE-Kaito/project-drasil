import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { useId, type ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Height of the view box; both icons are scaled to it, like Font Awesome's own 1em height. */
const H = 100;
/** How far the cut leans: its top is this far left of the centre, its bottom as far right. */
const LEAN = 30;
/** Free strip on either side of the cut, measured along the x axis. */
const GAP = 7;

const aspect = (icon: IconDefinition) => icon.icon[0] / icon.icon[1];

function fitted(icon: IconDefinition, width: number) {
  const [w, h, , , data] = icon.icon;
  const scale = H / h;
  return {
    d: Array.isArray(data) ? data.join(' ') : data,
    transform: `translate(${(width - w * scale) / 2} 0) scale(${scale})`,
  };
}

/**
 * Two Font Awesome icons as one: both at their normal size on the same centre, cut along a
 * falling diagonal — left of the cut shows `first`, right of it `second` — with a thin line in the
 * cut (human 2027-01-02: the creator's "Dual" type, half Option, half Digimon; the cut falls so
 * the dragon keeps its head). 1em high and as
 * wide as the wider of the two, in the text colour. Dumb: two icon definitions in, an svg out.
 */
export function SplitIcon({
  first,
  second,
  className,
  ...props
}: { first: IconDefinition; second: IconDefinition } & Omit<ComponentProps<'svg'>, 'children'>) {
  const id = useId();
  const width = H * Math.max(aspect(first), aspect(second));
  const a = fitted(first, width);
  const b = fitted(second, width);
  const top = width / 2 - LEAN;
  const bottom = width / 2 + LEAN;
  return (
    <svg
      viewBox={`0 0 ${width} ${H}`}
      width={`${width / H}em`}
      height="1em"
      fill="currentColor"
      aria-hidden
      className={cn('inline-block shrink-0 align-[-0.125em]', className)}
      {...props}
    >
      <clipPath id={`${id}a`}>
        <polygon points={`0,0 ${top - GAP},0 ${bottom - GAP},${H} 0,${H}`} />
      </clipPath>
      <clipPath id={`${id}b`}>
        <polygon points={`${top + GAP},0 ${width},0 ${width},${H} ${bottom + GAP},${H}`} />
      </clipPath>
      <g clipPath={`url(#${id}a)`}>
        <path d={a.d} transform={a.transform} />
      </g>
      <g clipPath={`url(#${id}b)`}>
        <path d={b.d} transform={b.transform} />
      </g>
      <line
        x1={top}
        y1={2}
        x2={bottom}
        y2={H - 2}
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}
