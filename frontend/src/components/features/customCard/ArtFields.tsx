import { faRotateLeft, faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useState } from 'react';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassInput } from '../../atoms/GlassInput';
import { GlassRangeSlider } from '../../atoms/GlassRangeSlider';
import { DEFAULT_ART, useCustomCardStore } from './customCardStore';

const smallButton = 'h-[27px] min-h-0 rounded-[4px] px-2 text-xs max-sm:min-h-0';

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

/** Art: image URL (= `Card.imgUrl`; no local files, human 2026-11-16), offset, zoom, turn. */
export function ArtFields() {
  const imgUrl = useCustomCardStore((s) => s.card.imgUrl);
  const art = useCustomCardStore((s) => s.art);
  const update = useCustomCardStore((s) => s.update);
  const setArt = useCustomCardStore((s) => s.setArt);
  const rotateArt = useCustomCardStore((s) => s.rotateArt);
  // Position, zoom, turn and their reset stay off until a valid image URL is entered (human
  // 2026-12-31): there is nothing to move before.
  const noArt = !useArtLoads(imgUrl.trim());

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
        {/* Quarter turns (human 2026-12-31). */}
        <div className="flex gap-2">
          {(
            [
              [-1, 'Rotate art left', faRotateLeft],
              [1, 'Rotate art right', faRotateRight],
            ] as const
          ).map(([direction, label, icon]) => (
            <GlassButton
              key={label}
              type="button"
              size="icon"
              blur={false}
              aria-label={label}
              title={label}
              disabled={noArt}
              onClick={() => rotateArt(direction)}
              className="h-[27px] min-h-0 w-10 rounded-[4px] max-sm:min-h-9"
            >
              <FontAwesomeIcon icon={icon} className="text-xs" />
            </GlassButton>
          ))}
        </div>
        <span data-testid="custom-card-art-rotation" className="text-right tabular-nums">
          {art.rotation}°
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
