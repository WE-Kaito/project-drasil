import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export type InlineSvgProps = Omit<
  ComponentProps<'span'>,
  'children' | 'dangerouslySetInnerHTML'
> & {
  /** The markup of a static, bundled SVG file (`import icon from './icon.svg?raw'`), never user input. */
  svg: string;
};

/**
 * A bundled SVG inlined into a span (so `fill="currentColor"` follows the text colour); the SVG
 * fills the span. Dumb: size, colour and labels come from the caller.
 */
export function InlineSvg({ svg, className, ...props }: InlineSvgProps) {
  return (
    <span
      className={cn('inline-flex shrink-0 [&>svg]:size-full', className)}
      // Static build-time asset (`?raw`), not user content.
      dangerouslySetInnerHTML={{
        __html: svg.replace('<svg', '<svg aria-hidden="true" focusable="false"'),
      }}
      {...props}
    />
  );
}
