/**
 * Shared look of the page-bar view switches (`SegmentedControl`, `SegmentedSwitch`): the track
 * (the `ViewToggle` track surface without backdrop blur, they sit on the glass page bar), the
 * selected pill (light fill, `--glass-glow` inner glow) and the segment text.
 */
export const SEGMENT_TRACK =
  'h-9 rounded-full border p-0.5 border-[color:var(--glass-border)] bg-[color:var(--glass-tint)] bg-[image:var(--glass-gradient)] saturate-[var(--glass-saturate)] shadow-[inset_0_1px_4px_rgba(0,0,0,0.35)]';

export const SEGMENT_PILL =
  'rounded-full bg-white/15 shadow-[inset_0_0_10px_0_var(--glass-glow),0_0_0_1px_var(--glass-border)]';

export const SEGMENT_TEXT = 'gap-2 px-3 text-sm font-medium select-none';
