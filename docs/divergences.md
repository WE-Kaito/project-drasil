# Divergences

### #1 Avatar picker: unselected sprites at full opacity — 2026-10-18

- Old: `ChooseAvatar.tsx` `SpriteButton`: opacity 0.5 unless chosen, 1 on hover.
- New: every sprite always at opacity 1; hover glow, selected outline and background unchanged.
- Kind: intentional redesign
- Approved by human: yes

### #2 Deck panel type icons: Font Awesome instead of legacy PNGs — 2026-10-18

- Old: `cardtype_icons/{gammamon,tamer,option,egg}.png`, 22px high, next to the Digimon / Tamer / Option / Egg counts.
- New: Font Awesome solid `faDragon`, `faChild`, `faMicrochip`, `faEgg` in a 22px box, ghostwhite.
- Extended 2026-10-18 (deck view): the same four Font Awesome icons replace the PNGs in the card details header (30px box, two icons for "Digimon/Option") and in the deck stats bar (45px box, 50px for Option; 35px / 40px below 500px). The MUI icons of the effect headings become Font Awesome too: `Lock` → `faLock` (SECURITY), `CallMade` → `faArrowRight` rotated −45° (INHERITED).
- Kind: intentional redesign
- Approved by human: yes

### #3 /decks: loading view instead of panels while card data loads — 2026-10-18

- Old: deck panels render before the card list has arrived; every card resolves to the fallback token (Digimon count = deck size, empty level chart and colour stripe, no cover) until the fetch completes.
- New: a centred loader with "Loading cards…" (`LoadingView`, CSS comet spinner after Lightswind magic-loader) replaces the panels until the card query has settled; errors keep the retry message.
- Kind: intentional redesign
- Approved by human: yes

### #4 Deck view: fallback stack in its sorted position — 2026-10-18

- Old: `DeckSelection.tsx` grouped the sorted cards in a plain object keyed by unique card number; JS enumerates integer-like keys first, so the fallback card "1110101" always showed as the first stack.
- New: `groupStacks` uses a `Map` (insertion order after `sortDeck`); the fallback stack sits where its type and level sort it (Digimon, level 1).
- Kind: old bug — fixed with approval
- Approved by human: yes

### #5 Deck view: card details as a dialog on phones — 2026-10-18

- Old: below 500px the details column wrapped above the deck (`flex-wrap: wrap-reverse`) at full width; details changed on hover/click like on desktop.
- New: below 768px there is no details column; tapping a card opens a glass dialog (native `<dialog>`) with the big image and the details; Escape, backdrop or the close button close it and clear the selection. Keyword tooltips open by tap there.
- Kind: intentional redesign
- Approved by human: yes

### #6 Deck view: fixed stack card sizes per breakpoint — 2026-10-18

- Old: `DeckbuilderCard` `StyledImage` set `width: 100px!important` for deck cards; the media-query widths (95px ≥768px, 5.9vw ≥1000px, 80px ≤700px and ≥800px high, 61px ≤390px) carry no `!important` and never apply. Deck cards were 100px wide at every viewport, height from the image.
- New: fixed width × height per breakpoint, 5:7, no vw: 61×85 up to 390px, 70×98 from 391px, 80×112 from 500px, 90×126 from 768px, 100×140 from 1000px. The stack panels follow the card size.
- Kind: old bug — fixed with approval (human decision)
- Approved by human: yes

### #7 Card details tooltips: Floating UI popper in a portal — 2026-10-18

- Old: MUI tooltips (portal, arrow, centred above the trigger) for the keyword pills (deepOrange[100]), the type/attribute icons and the ACE badge (indigo[500]).
- New: `molecules/Tooltip.tsx` on Floating UI (ADR-031): portal at `document.body` (inside the modal dialog when it is open), above the trigger with `flip`/`shift`, 8px offset and an arrow; opens on hover/focus after 80ms, on touch screens on tap; Escape or an outside tap closes. Same colours, font and content as before (the keyword bubble keeps its Rulings link and stays open while the pointer moves into it). The interim CSS-only tooltip was removed.
- Kind: intentional redesign (resolved: close to the old behavior)
- Approved by human: yes

### #8 Card details: centred header and image/details toggle — 2026-10-18

- Old: name and traits left-aligned; the details column showed the big image and the details text below it at the same time.
- New: name and traits line are centred; the big image fills the column width (7:10, no 380px height cap) in the panel and the mobile dialog. A switch at the top of the details column and of the mobile dialog (`ViewToggle`: "Image" with `faImage` / "Details" with `faTableList`) shows either the big image only (default) or the details without the image. The choice lives in the card selection store for the session, so hovering other cards keeps it.
- Since 2026-10-19: on desktop the toggle is replaced by the resizable image/details split column (#12); the mobile dialog keeps the toggle.
- Kind: intentional redesign
- Approved by human: yes

### #9 Deck view: name only in the page bar, glass stack panels, fanned stacks, pale pink stats bar — 2026-10-18

- Old: name in a square blue input (`rgba(15,50,145,.3)`); stats bar `rgba(56,111,240,.5)` 16px wider than the stack area; stack area with a 2px blue border, drop shadow and the 5s `neon-inset-glow`; each stack on a hatched backdrop with copies 2–4 offset 5/10/15px down-right on top of the first card.
- New: in view mode the name appears only as the page bar title (no name pill; the editor will add a `GlassInput`). Stats bar background `rgba(255, 214, 231, 0.24)` (pale baby pink, ghostwhite text with a soft dark text shadow), 12px top radius, exactly as wide as the stack area. The stack area keeps the old framed box (2px border, gap 10px instead of 16px, padding `8px 0 10px 12px`, max height `calc(100vh - 250px)` with its own scroll), recoloured: border `rgba(255, 214, 231, 0.35)`, faint tint `rgba(255, 214, 231, 0.06)`, 12px bottom radius under the stats bar as its header; no glow, not glass. Each stack is its own small `GlassPanel` (no blur, glare off, `rounded-lg`, 4px padding) that just frames four fanned cards: the front card at the bottom edge, copies 2–4 each 5px higher at the same x behind it (decreasing z-index), so all panels share one size. The count sits in a second `GlassTile` pill attached flush (1px overlap) to the tile's bottom edge, same width, centred (the editor's −/+ go there too). No hatch backdrop. Stack tiles and pills are `GlassTile` (plain div, no framer-motion).
- Since #13 (2026-10-19): the pink stats bar and the framed pink stack box are replaced by the Vista-style deck window; stack tiles and count pills unchanged.
- Kind: intentional redesign
- Approved by human: yes

### #10 Card details: empty column instead of the card back — 2026-10-18

- Old: with nothing hovered or selected the details column showed the card back image (`(hoverCard ?? selectedCard)?.imgUrl ?? cardBackSrc`) above an empty 500px block.
- New: with nothing hovered or selected the column renders nothing at all (no image, no hint, no toggle); its width stays reserved by the grid, so the deck does not move when a card is hovered. The card back is only the `onError` fallback of a broken card image.
- Since #12 (2026-10-19): the 5px glass frame and the separator stay visible while empty; only the image and details boxes are empty.
- Kind: intentional redesign
- Approved by human: yes

### #11 Deck view on phones: full-width stack box, compact stats bar without level chart — 2026-10-18

- Old: below 500px the stats bar scaled its numbers to 0.9 (icons 35px / 40px, gaps 8px) and kept the level chart; the deck column kept its side margins.
- New: below 768px the stack box with the stats bar as its head spans the full screen width (no side gutters, no side borders, no radius) and reaches down to the bottom of the screen (no bottom border); it scrolls internally, the page itself does not scroll. The stats bar uses AwsumSans 18px, 28px icon boxes (32px for Option) and 10px gaps, and the level chart is not rendered at all. The stats bar will be fully refactored later (human note 2026-10-18).
- Since #13 (2026-10-19): the stats sit in the deck window's title bar (AwsumSans 14px, 16px icons on all breakpoints); the window spans the full width and ends at the screen bottom.
- Kind: intentional redesign
- Approved by human: yes

### #12 Card details: resizable image/details split column on desktop — 2026-10-19

- Old: the details column showed the big image and the details text below it in one scrolling column (since #8: either image or details via a toggle).
- New: from 768px the page itself no longer scrolls (as on phones since #11): the main takes the remaining shell height and the details column fills it down to the viewport bottom (16px gutter), framed by a 5px glass band with 5% rounded corners. The image box sits on top (card image fully visible, 7:10, centred), the scrollable details box below, separated by a 5px glass line that joins the outer frame with concave fillets. The separator is draggable (pointer and keyboard: ArrowUp/ArrowDown ±2, Home/End 10/90); the image share (10..90 %, default 50) is persisted in `localStorage` (`drasil.cardDetailsSplit`). Hover/selection precedence unchanged; the mobile dialog keeps the image/details toggle.
- Since 2026-10-20 (ADR-033): the column is one title-less `GlassWindow` (deck window frame with `--glass-gradient-window`); the image and details are two tinted panes in its client area, connected by a 6px frame band that is the separator. The 5px masked frame with fillets is gone. Split behaviour and persistence unchanged.
- Kind: intentional redesign
- Approved by human: yes (requested by human)

### #13 Deck view: Vista-style glass window with title-bar stats and sort buttons — 2026-10-19

- Old: stats bar on top of a framed stack box with a max height of `calc(100vh - 250px)` and its own scroll; stacks always in the deck order (type, level, card number); no sorting controls.
- New: stats header and stack area form one Windows Vista Aero style window (`organisms/GlassWindow.tsx`): a single glass frame (token blur, gradient, border, saturation, 1px inner light edge `inset 0 0 0 1px rgba(255,255,255,0.18)`, rounded top corners) with a 36px title bar and 6px side/bottom borders around an unblurred client area tinted `rgba(8,10,14,0.35)`. The pale pink of #9 stays only as a faint accent in the title bar gloss. No fixed max height: the window fills the deck column down to the bottom of the main area (desktop 16px gutter, phones the screen bottom) and the stack area scrolls inside. The title bar holds the stats, smaller (AwsumSans 14px, Font Awesome icons 16px; level chart from md scaled to a 12px tallest bar, not rendered below md). Top right, in Vista's window-buttons spot, three small glass sort buttons DP, Lv and Cost (play/use cost) cycle neutral → descending → ascending → neutral (`faGenderless` / `faCaretDown` / `faCaretUp`); only one key is active at a time. Sorting (`shared/src/decks/sortStacks.ts`) is a stable sort of the stacks by the field with missing values last in both directions, ties in the deck order; neutral is the deck order unchanged. The choice is local to the view and not persisted.
- Kind: intentional redesign
- Approved by human: yes (requested by human)

### #14 Deck view: neon select cursor on stack cards — 2026-10-20

- Old: deck cards (DeckbuilderCard, location "deck") showed the `help` question-mark cursor.
- New: stack cards in the deck view use the button/interactable cursor `neon-select.cur` (`cursor-select` utility, `auto` fallback). Keyword pills in the card details keep `help`.
- Kind: intentional redesign
- Approved by human: yes (requested by human)
