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

### #15 Deck editor: new deck redirects to its editor after saving — 2026-10-20

- Old: saving a new deck stayed on the empty deckbuilder (deck cleared) and showed a "Deck saved!" toast.
- New: after `POST /api/decks` the page replaces `/decks/new` with `/decks/<id>`, the editor of the saved deck. No toast.
- Kind: intentional redesign
- Approved by human: yes

### #16 /decks: deck panels render from stored statistics, no card list — 2026-10-20

- Old: `/decks` loaded the whole card list and resolved every deck entry in the browser; unresolved entries showed a crimson "n missing cards" label and the Hackmon cover.
- New: counts, level chart and colour stripe come from `statistics` stored on the deck (computed server-side on every save, ADR-034) and, for starter decks, from `GET /api/decks/starters`. `/decks` makes no `/api/cards` request. The "missing cards" label and the Hackmon cover are gone: the panel shows the stored cover. Unknown cards still count as Digimon (fallback card) in the statistics. Rows saved before migration 0005 get their statistics computed on read until their next save.
- Kind: intentional redesign
- Approved by human: yes

### #17 32 decks per account, enforced by the server — 2026-10-20

- Old: 16 decks, checked only by the client (`SAVE (n/16)` / `16/16 Decks`).
- New: `MAX_DECKS = 32` in shared; `POST /api/decks` answers 409 `deck_limit` at 32. `GET /api/decks/quota` drives the disabled new-deck tile and Save button (tooltip "32 / 32 decks").
- Kind: intentional redesign
- Approved by human: yes

### #18 Card search: 0 values filter — 2026-10-20

- Old: DP, play cost, digivolve cost and level filters were skipped for 0 (`if (dp)` truthiness), so "Cost 0" showed nothing filtered.
- New: 0 filters like any other value (`filterCards` checks `!== null`).
- Kind: bug fix
- Approved by human: yes

### #19 Deck editor draft: only on /decks/new, ids only — 2026-10-20

- Old: the deckbuilder's main/egg lists (whole card objects) and name lived in `localStorage` for every deckbuilder visit, also while editing a saved deck.
- New: only `/decks/new` keeps a draft, in `localStorage["drasil.deckDraft"]` as `{ name, main, egg, coverCardNumber, mainSleeveId, eggSleeveId }` with unique card numbers; it is cleared after a successful create. Editing a saved deck keeps no draft.
- Kind: intentional redesign
- Approved by human: yes

### #20 Deck editor layout: third column, +/− on the stack pill, copy-limit glow — 2026-10-20

- Old: search form and results beside the deck, the save buttons under the deck, the old stack +/− controls, the copy count turned yellow above 4.
- New: the editor is the deck view plus a third column (from xl `380px · deck · 440px`, all three fill the height; md..xl one column without page scroll: search form, results window, deck window (the two sharing the remaining height evenly), assets row at the bottom; below md the same order with results and deck as one horizontally scrolling row each and the effect text sharing its row with the three colour selects, the page scrolls vertically only if needed; below xl the card details come from the dialog): row 1 cover / main sleeve / egg sleeve buttons with picker dialogs (`GlassDialog`, responsive grid, selected ring, artist tooltip), row 2 the search form in a `GlassWindow` (glass tokens, `GlassInput compact`, `GlassSelect`, `GlassCheckbox`), row 3 the results in a `GlassWindow` without title bar (the count is announced in a screen-reader-only status). Name input and Save / Delete icon buttons sit in the page bar. The stack pill shows − (`#721b39`) · count · + (`#1d6c63`), + disabled when the deck rules refuse a copy. A stack over the copy limit (more than 4 per base number in its list, rule cards and the fallback card exempt) gets a yellow glow around tile and pill in view and edit mode; the yellow count is gone. On the fallback stack + is disabled and − removes one unknown entry.
- Kind: intentional redesign
- Approved by human: yes

### #21 Deck save also stores cover and sleeves — 2026-10-20

- Old: `PUT` sent only name and lists; cover and sleeves were set by separate immediate requests from the deck panel's dialogs.
- New: cover and sleeves are chosen in the editor and saved with the deck (`POST` and `PUT`); omitted on `PUT` they stay unchanged. The deck panel on `/decks` has no pickers any more.
- Kind: intentional redesign
- Approved by human: yes

### #22 Deck delete: confirmation dialog, available for every own deck — 2026-10-20

- Old: two clicks on the delete button ("DELETE" → "DELETE PERMANENTLY?"), hidden when it was the account's last deck.
- New: a `GlassDialog` asks "Delete deck <name>?" with Cancel / Delete; `DELETE /api/decks/:id`, then `/decks`. Shown for every own deck, also the last one.
- Kind: intentional redesign
- Approved by human: yes

### #23 Card search: no stale debounce overwrite; CLEAR keeps the alt-arts setting — 2026-10-20

- Old: text fields and DP applied 1400ms after their last change with the filter as it was at that change; a select or checkbox change in between applied at once but did not cancel that timer, so the timer re-applied the older select values and the results no longer matched the visible selects. CLEAR applied the empty filter with alt arts on even when the checkbox stayed off.
- New: the debounced run always applies the latest complete filter (`createSearchScheduler` in `shared/src/decks/filter.ts`), so the result reflects the last input; CLEAR resets everything but "Alt. Arts", cancels a pending text run and applies the current alt-arts setting.
- Kind: old bug — fixed with approval
- Approved by human: yes

### #24 Deck editor: cover follows the deck when its card is removed — 2026-10-20

- Old: the cover stayed whatever it was, even after the cover card's last copy left the deck.
- New: when a removal takes out the last card showing the cover, the cover becomes the default cover (`reconcileCover` in `shared/src/decks/rules.ts`: last card of the sorted main deck, else last egg, else none); the assets row updates at once. A cover no deck card shows (e.g. an image-only variant) is left alone.
- Kind: intentional redesign
- Approved by human: yes (requested by human)

### #25 Deck import / export: dialog from the page bar; "Add to my collection" — 2026-10-20

- Old: an inline panel under the deck (DeckImport) with IMPORT / EXPORT buttons, PD / TTS / Text radios and a textarea; only in the deckbuilder.
- New: a dodgerblue `faUpDown` button in the page bar opens an Import / Export `GlassDialog` (segmented PD / TTS / Text control of native radios, `GlassTextarea`, Export `faUpload`, Import `faDownload`). Formats, parsing, validation and the 3.5s "Copied" / "Imported" / "INVALID!" (crimson) states are the old ones (`shared/src/decks/importExport.ts`). On a deck the user cannot edit (starter decks) the dialog offers Export and, new, "Add to my collection" (`faFolderPlus`): `POST /api/decks` with the deck's name, lists, cover and sleeves, disabled at 32 / 32 decks, then the copy opens in the editor. Save icon aquamarine, Delete icon lightcoral.
- Kind: intentional redesign (copy-to-collection is new)
- Approved by human: yes
