import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassPanel } from '../../atoms/GlassPanel';
import { GlassRangeSlider } from '../../atoms/GlassRangeSlider';
import { DEFAULT_ART, useCustomCardStore } from './customCardStore';

const panel = 'flex flex-col gap-3 p-4 max-sm:p-3';
const heading = 'text-sm font-semibold tracking-[1px] text-neutral-200 uppercase';
const smallButton = 'h-[27px] min-h-0 rounded-[4px] px-2 text-xs max-sm:min-h-0';

/** Art: image URL (= `Card.imgUrl`; no local files, human 2026-11-16), offset + zoom. */
export function ArtPanel() {
  const imgUrl = useCustomCardStore((s) => s.card.imgUrl);
  const art = useCustomCardStore((s) => s.art);
  const update = useCustomCardStore((s) => s.update);
  const setArt = useCustomCardStore((s) => s.setArt);

  return (
    <GlassPanel glare={false} className={panel} aria-labelledby="cc-art">
      <h2 id="cc-art" className={heading}>
        Art
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <GlassInput
          compact
          aria-label="Art image URL"
          placeholder="https://… image URL"
          value={imgUrl}
          onChange={(event) => update({ imgUrl: event.target.value })}
          className="h-[27px] min-w-0 flex-1 basis-56 [&_input]:text-left"
        />
      </div>
      <p className="text-xs text-neutral-400">
        Image URLs only (https). The image is checked for prohibited content when you save.
      </p>
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-2 text-xs text-neutral-300">
        <span>Left / right</span>
        <GlassRangeSlider
          label="Art horizontal position"
          min={-50}
          max={50}
          value={art.x}
          onValueChange={(x) => setArt({ x })}
        />
        <span className="text-right tabular-nums">{art.x}%</span>
        <span>Up / down</span>
        <GlassRangeSlider
          label="Art vertical position"
          min={-50}
          max={50}
          value={art.y}
          onValueChange={(y) => setArt({ y })}
        />
        <span className="text-right tabular-nums">{art.y}%</span>
        <span>Zoom</span>
        <GlassRangeSlider
          label="Art zoom"
          min={50}
          max={300}
          step={5}
          value={art.scale}
          onValueChange={(scale) => setArt({ scale })}
        />
        <span className="text-right tabular-nums">{art.scale}%</span>
      </div>
      <GlassButton
        type="button"
        size="sm"
        blur={false}
        onClick={() => setArt({ x: DEFAULT_ART.x, y: DEFAULT_ART.y, scale: DEFAULT_ART.scale })}
        className={`${smallButton} self-start`}
      >
        Reset position
      </GlassButton>
    </GlassPanel>
  );
}
