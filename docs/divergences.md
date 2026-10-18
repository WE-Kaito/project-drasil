# Divergences

### #1 Avatar picker: unselected sprites at full opacity — 2026-10-18

- Old: `ChooseAvatar.tsx` `SpriteButton`: opacity 0.5 unless chosen, 1 on hover.
- New: every sprite always at opacity 1; hover glow, selected outline and background unchanged.
- Kind: intentional redesign
- Approved by human: yes

### #2 Deck panel type icons: Font Awesome instead of legacy PNGs — 2026-10-18

- Old: `cardtype_icons/{gammamon,tamer,option,egg}.png`, 22px high, next to the Digimon / Tamer / Option / Egg counts.
- New: Font Awesome solid `faDragon`, `faChild`, `faMicrochip`, `faEgg` in a 22px box, ghostwhite.
- Kind: intentional redesign
- Approved by human: yes

### #3 /decks: loading view instead of panels while card data loads — 2026-10-18

- Old: deck panels render before the card list has arrived; every card resolves to the fallback token (Digimon count = deck size, empty level chart and colour stripe, no cover) until the fetch completes.
- New: a centred loader with "Loading cards…" (`LoadingView`, CSS comet spinner after Lightswind magic-loader) replaces the panels until the card query has settled; errors keep the retry message.
- Kind: intentional redesign
- Approved by human: yes
