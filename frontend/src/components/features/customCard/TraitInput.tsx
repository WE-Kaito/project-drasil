import { CUSTOM_CARD_SHORT_MAX, CUSTOM_CARD_TRAITS_MAX } from '@drasil/shared';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type KeyboardEvent } from 'react';

/**
 * Tag input for traits: Enter, comma or leaving the field adds the typed trait, × or Backspace on
 * an empty field removes one. Tint-only surface (sits on a glass panel). Value in, `onChange` out.
 */
export function TraitInput({
  value,
  onChange,
  label,
}: {
  value: readonly string[];
  onChange: (traits: string[]) => void;
  label: string;
}) {
  const [text, setText] = useState('');

  function commit() {
    const trait = text.trim().replace(/,$/, '').trim();
    // At most the server's number of traits, each at most its length (ADR-091).
    if (trait && !value.includes(trait) && value.length < CUSTOM_CARD_TRAITS_MAX)
      onChange([...value, trait.slice(0, CUSTOM_CARD_SHORT_MAX)]);
    setText('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Backspace' && text === '' && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className="flex min-h-[29px] flex-wrap items-center gap-1 rounded-[4px] border border-[color:var(--glass-border)] bg-[#0b1220]/60 bg-[image:var(--glass-gradient)] px-1 py-[2px] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] focus-within:ring-2 focus-within:ring-sky-300">
      {value.map((trait) => (
        <span
          key={trait}
          data-testid="trait-tag"
          className="flex items-center gap-1 rounded-[4px] border border-[#8c6b23] bg-[rgba(15,0,30,0.5)] py-px pr-[2px] pl-[6px] text-[12px] text-[ghostwhite]"
        >
          {trait}
          <button
            type="button"
            aria-label={`Remove trait ${trait}`}
            onClick={() => onChange(value.filter((t) => t !== trait))}
            className="flex size-4 cursor-pointer items-center justify-center rounded-[3px] text-neutral-300 hover:bg-white/15 hover:text-white"
          >
            <FontAwesomeIcon icon={faXmark} className="text-[10px]" />
          </button>
        </span>
      ))}
      <input
        aria-label={label}
        value={text}
        placeholder={value.length === 0 ? 'Add trait, Enter' : ''}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={commit}
        className="min-w-[6rem] flex-1 bg-transparent px-1 text-[13px] text-[ghostwhite] outline-none placeholder:text-neutral-500"
      />
    </div>
  );
}
