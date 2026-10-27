import { useSyncExternalStore } from 'react';
import { showCardBackOnError } from '../../../../data/sleeves';
import { cardPreview } from '../../../../state/cardPreviewStore';

/**
 * The one floating card image beside the pointer while a log card reference is hovered. Fixed,
 * click-through, above the side panels; its position is set by `cardPreview` on the element
 * itself (no render per pointer move). Mounted once per board.
 */
export function CardPreview() {
  const { src, alt } = useSyncExternalStore(cardPreview.subscribe, cardPreview.getSnapshot);
  return (
    <div
      ref={(node) => {
        cardPreview.attach(node);
        return () => cardPreview.attach(null);
      }}
      aria-hidden="true"
      data-testid="log-card-preview"
      data-visible={src !== null}
      className="pointer-events-none fixed top-0 left-0 z-[60] hidden h-[210px] w-[150px] data-[visible=true]:block"
    >
      {src && (
        <img
          src={src}
          alt={alt}
          onError={showCardBackOnError}
          className="size-full rounded-[8px] object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.7)]"
        />
      )}
    </div>
  );
}
