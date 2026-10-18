import { AVATARS } from '@drasil/shared';
import { avatarUrl } from '../../../data/avatars';
import { useUpdateMe } from '../../../data/useUpdateMe';

export type AvatarPickerProps = { selectedId: string };

/**
 * Grid of every avatar sprite (no panel of its own; ProfilePage puts it in a GlassAccordion). A click saves immediately, as in the old app (its click sound is
 * ported with the sound feature later). Artist credit shows as the native tooltip.
 */
export function AvatarPicker({ selectedId }: AvatarPickerProps) {
  const update = useUpdateMe();

  return (
    // Padding keeps hover glow and selection outline clear of the clipping container and the
    // panel's rounded corners.
    <div className="p-3 pt-0">
      <div
        role="group"
        aria-label="Avatar selection"
        className="grid grid-cols-[repeat(auto-fill,minmax(48px,1fr))] gap-1 p-1 max-sm:grid-cols-[repeat(auto-fill,minmax(40px,1fr))]"
      >
        {AVATARS.map((avatar) => (
          <button
            key={avatar.id}
            type="button"
            aria-label={avatar.id}
            title={`✒️ ${avatar.artist}`}
            aria-pressed={avatar.id === selectedId}
            onClick={() => update.mutate({ avatarId: avatar.id })}
            className={
              'relative cursor-pointer justify-self-center rounded-[3px] outline-none ' +
              'transition-all duration-200 hover:z-10 ' +
              'hover:drop-shadow-[0_0_3px_#57a0ff] ' +
              'focus-visible:drop-shadow-[0_0_3px_#57a0ff] aria-pressed:bg-[rgb(220_220_220/0.2)] ' +
              'aria-pressed:outline-2 aria-pressed:outline-solid ' +
              'aria-pressed:outline-[dodgerblue]'
            }
          >
            <img
              src={avatarUrl(avatar.id)}
              alt=""
              loading="lazy"
              draggable={false}
              className="block size-12 max-sm:size-10"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
