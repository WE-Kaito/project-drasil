/**
 * Types of Lightswind CLI files that stay untouched but fail our strict checks
 * (`noUncheckedIndexedAccess`), so `tsconfig.app.json` excludes them and Vite aliases the module
 * name to the file (ADR-077). Only the props we use are declared; keep in sync with the CLI file.
 */
declare module '@lightswind/range-slider' {
  import type { JSX, ReactNode } from 'react';

  export type RangeSliderVariant =
    'default' | 'primary' | 'cyan' | 'emerald' | 'purple' | 'amber' | 'rose' | 'glass';
  export type RangeSliderSize = 'sm' | 'md' | 'lg';

  export interface RangeSliderProps {
    value?: number | number[];
    defaultValue?: number | number[];
    min?: number;
    max?: number;
    step?: number;
    snapToStepWhileDragging?: boolean;
    onValueChange?: (val: number | number[]) => void;
    onChange?: (val: number) => void;
    onValueCommit?: (val: number | number[]) => void;
    disabled?: boolean;
    showTicks?: boolean;
    tickType?: 'line' | 'dot';
    tickCount?: number;
    showTooltip?: 'always' | 'hover' | 'drag' | 'never';
    formatTooltip?: (val: number) => string;
    variant?: RangeSliderVariant;
    size?: RangeSliderSize;
    label?: string;
    leftLabel?: ReactNode;
    rightValue?: ReactNode;
    showValue?: boolean;
    showLabels?: boolean;
    className?: string;
    trackClassName?: string;
    rangeClassName?: string;
    thumbClassName?: string;
  }

  export function RangeSlider(props: RangeSliderProps): JSX.Element;
  export default RangeSlider;
}
