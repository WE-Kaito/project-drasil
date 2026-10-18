# Divergences

### #1 Avatar picker: unselected sprites at full opacity — 2026-10-18

- Old: `ChooseAvatar.tsx` `SpriteButton`: opacity 0.5 unless chosen, 1 on hover.
- New: every sprite always at opacity 1; hover glow, selected outline and background unchanged.
- Kind: intentional redesign
- Approved by human: yes
