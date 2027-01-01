import { CUSTOM_CARD_ART_CROP_MAX, CUSTOM_CARD_ART_ROTATION_MAX } from '@drasil/shared';
import { useEffect, useState } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassRangeSlider } from '../../atoms/GlassRangeSlider';
import { artCropOf } from './cardFrames';
import { DEFAULT_ART, useCustomCardStore } from './customCardStore';

const smallButton = 'h-[27px] min-h-0 rounded-[4px] px-2 text-xs max-sm:min-h-0';

/** Dragging catches at upright, upside down and the quarter turns. */
const ROTATION_SNAPS = [-180, -90, 0, 90, 180];

/**
 * Whether `url` shows an image: it has loaded in the browser (the preview's own request; a typo,
 * a page that is no image or an unreachable host never do). Until then the art cannot be moved.
 */
function useArtLoads(url: string): boolean {
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => {
    if (url === '') return;
    let live = true;
    const probe = new Image();
    probe.onload = () => {
      if (live) setLoaded(url);
    };
    probe.src = url;
    return () => {
      live = false;
    };
  }, [url]);
  return url !== '' && loaded === url;
}

/**
 * Art: image URL (= `Card.imgUrl`; no local files, human 2026-11-16), offset, zoom, turn, and the
 * place of the small art crop.
 */
export function ArtFields() {
  const imgUrl = useCustomCardStore((s) => s.card.imgUrl);
  const art = useCustomCardStore((s) => s.art);
  const update = useCustomCardStore((s) => s.update);
  const setArt = useCustomCardStore((s) => s.setArt);
  // Position, zoom, turn and their reset stay off until a valid image URL is entered (human
  // 2026-12-31): there is nothing to move before.
  const noArt = !useArtLoads(imgUrl.trim());
  // The small picture in the inherited box / a Link card's DP tab; not every frame has one.
  const noCrop = useCustomCardStore((s) => artCropOf(s.card) === null) || noArt;

  return (
    <>
      <label className="flex flex-col gap-1 text-xs text-neutral-300">
        <span>Card art</span>
        <GlassInput
          compact
          aria-label="Art image URL"
          placeholder="https://… image URL"
          value={imgUrl}
          onChange={(event) => update({ imgUrl: event.target.value })}
          className="h-[27px] w-full [&_input]:text-left"
        />
      </label>
      <p className="text-xs text-neutral-400">
        Image URLs only (https). The image is checked for prohibited content when you save.
      </p>
      <div
        data-testid="custom-card-art-controls"
        data-disabled={noArt}
        title={noArt ? 'Enter a valid image URL first.' : undefined}
        className="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-2 text-xs text-neutral-300 data-[disabled=true]:text-neutral-500"
      >
        <span>Left / right</span>
        <GlassRangeSlider
          label="Art horizontal position"
          min={-50}
          max={50}
          value={art.x}
          onValueChange={(x) => setArt({ x })}
          disabled={noArt}
        />
        <span className="text-right tabular-nums">{art.x}%</span>
        <span>Up / down</span>
        <GlassRangeSlider
          label="Art vertical position"
          min={-50}
          max={50}
          value={art.y}
          onValueChange={(y) => setArt({ y })}
          disabled={noArt}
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
          disabled={noArt}
        />
        <span className="text-right tabular-nums">{art.scale}%</span>
        <span>Rotate</span>
        {/* 0° in the middle (human 2027-01-01; before: a button per quarter turn). */}
        <GlassRangeSlider
          label="Rotate art"
          min={-CUSTOM_CARD_ART_ROTATION_MAX}
          max={CUSTOM_CARD_ART_ROTATION_MAX}
          value={art.rotation}
          onValueChange={(rotation) => setArt({ rotation })}
          snapPoints={ROTATION_SNAPS}
          snapWithin={3}
          disabled={noArt}
          data-testid="custom-card-art-rotate"
        />
        <span data-testid="custom-card-art-rotation" className="text-right tabular-nums">
          {art.rotation}°
        </span>
      </div>
      {/*
        The small art crop (human 2027-01-01): only moved, left / right and up / down, in % of the
        image; the same two values for the inherited box and a Link card's DP tab.
      */}
      <div
        data-testid="custom-card-crop-controls"
        data-disabled={noCrop}
        title={
          noArt
            ? 'Enter a valid image URL first.'
            : noCrop
              ? 'This card shows no small art picture.'
              : undefined
        }
        className="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-2 text-xs text-neutral-300 data-[disabled=true]:text-neutral-500"
      >
        <span className="col-span-3">Small art picture (inherited box / Link)</span>
        <span>Left / right</span>
        <GlassRangeSlider
          label="Art crop horizontal position"
          min={-CUSTOM_CARD_ART_CROP_MAX}
          max={CUSTOM_CARD_ART_CROP_MAX}
          step={0.5}
          value={art.cropX}
          onValueChange={(cropX) => setArt({ cropX })}
          disabled={noCrop}
        />
        <span data-testid="custom-card-crop-x" className="text-right tabular-nums">
          {art.cropX}%
        </span>
        <span>Up / down</span>
        <GlassRangeSlider
          label="Art crop vertical position"
          min={-CUSTOM_CARD_ART_CROP_MAX}
          max={CUSTOM_CARD_ART_CROP_MAX}
          step={0.5}
          value={art.cropY}
          onValueChange={(cropY) => setArt({ cropY })}
          disabled={noCrop}
        />
        <span data-testid="custom-card-crop-y" className="text-right tabular-nums">
          {art.cropY}%
        </span>
      </div>
      <GlassButton
        type="button"
        size="sm"
        blur={false}
        disabled={noArt}
        onClick={() => setArt(DEFAULT_ART)}
        className={`${smallButton} self-start`}
      >
        Reset position
      </GlassButton>
    </>
  );
}
