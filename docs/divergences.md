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

### #26 Game: same-zone moves are a plain reorder — 2026-10-20

- Old: a card dropped into its own zone was re-appended (`moveCard`), or the zone was cleared and refilled 10ms later with the card in front (`moveCardToStack`), and hand → hand set the card face down on the server; the server also untilted it.
- New: the card is removed and inserted at the requested position (`top` / `bottom` / hand `index`); facing, modifiers and the stack's suspension stay unless the action passes `faceUp`. A lone battle-area card dropped on a new position moves its stack (same id, same suspension).
- Kind: intentional redesign (timing hacks removed)
- Approved by human: yes

### #27 Game: Petrification token has its own id — 2026-10-20

- Old: `petrificationToken.uniqueCardNumber` was "AthoRenePor-TOKEN", the same as Atho, Rene & Por; tokens were looked up by name, so it never mattered.
- New: card instances reference the catalog by id, so Petrification is "Petrification-TOKEN"; every other token keeps its legacy id.
- Kind: old bug — fixed because the id is now the key
- Approved by human: yes

### #28 Game: unknown token id is rejected — 2026-10-20

- Old: `findTokenByName` fell back to `generalToken` ("Token", Hackmon image) for an unknown name.
- New: `createToken` with an id outside the catalog is rejected (`unknown-token`); `generalToken` is not in the catalog (the blank token "_BLANK" keeps the id "TOKEN").
- Kind: robustness
- Approved by human: yes

### #29 Game: modifiers are not reset when a card enters security (server rule) — 2026-10-20

- Old: the client reset modifiers on hand / deck / eggDeck / trash / security; the server reset only on hand / deck / eggDeck / trash and broadcast its state, so after the next sync the server's result was what both players saw.
- New: the reducer follows the server (no reset on security, none on reveal).
- Kind: client/server mismatch — reproduced server-side
- Approved by human: yes

### #30 Game: draw / hatch / reveal on an empty pile are no-ops — 2026-10-20

- Old: clicking an empty deck or egg deck read `[0].id` of an empty array and threw.
- New: the action is rejected (`empty-deck`, `empty-egg-deck`, `empty-security`) and nothing happens.
- Kind: old bug — fixed with approval
- Approved by human: yes

### #31 Game: security shuffle is a real action — 2026-10-20

- Old: `shuffleSecurity` shuffled only the local store with `crypto.getRandomValues`; it was never sent, so the opponent and the server kept the old order.
- New: `shuffle { zone: 'security', order }` with the permutation resolved server-side, like deck and egg deck.
- Kind: old bug — fixed with approval
- Approved by human: yes

### #32 Game: card facing follows the server rule order — 2026-10-20

- Old: client: from eggDeck / to reveal / to trash → up, then to hand / "myDeck" (never matched, the zone is "myDeckField") → down, then from hand → up. Server: to anything containing "Hand" or "Deck" (also EggDeck) → down first, then from EggDeck / to Reveal / to Trash / from Hand → up. The server state was broadcast after every move.
- New: the server order: eggDeck → hand stays face down, a card entering the egg deck is face down, hand → security is face up unless the action passes `faceUp` (the security buttons do).
- Kind: client/server mismatch — reproduced server-side
- Approved by human: yes

### #33 Game: modifier inheritance only when stacking onto a stack — 2026-10-20

- Old: the server applied the stacking rule to every non-empty destination of `moveCard`, also piles: a card appended to security or reveal inherited the last card's +DP / +sec. attacks / keywords and reset it.
- New: inheritance happens only on a stack top (battle area, breeding). In hand / deck / eggDeck / trash it never mattered (both cards are reset there).
- Kind: old quirk — not reproduced (piles are not stacks)
- Approved by human: yes

### #34 Game: "deck top → security" from the context menu works — 2026-10-20

- Old: the context menu sent `/moveCardToStack:<opponentName>:Top:…`, one field too many; the server parsed "Top" as the card id, rejected the command and resynced, so the move was undone. The deck utility button sent the correct message.
- New: one `deckTopToSecurity` action (face down, security top) for both entry points.
- Kind: old bug — fixed
- Approved by human: yes

### #35 Game: reveal is blocked while the opponent reveals, from every entry point — 2026-10-20

- Old: only the deck utility reveal button was disabled while `opponentReveal` was not empty; the deck context menu revealed anyway.
- New: `revealFromDeck` is rejected (`opponent-revealing`) in both cases.
- Kind: unification
- Approved by human: yes

### #36 Game: no tamer row — one stacking rule for every stack — 2026-10-20

- Old: tamer slots `Digi17..21` stored their stack top-first; a card stacked onto a suspended tamer did not take the suspension (the slot ended up unsuspended); stack drags between tamer and Digimon slots reversed the order; training went to the end (`Bottom`) there.
- New: tamers are ordinary battle-area stacks (bottom → top), the suspension stays on the stack for every stack, no reversing.
- Kind: consequence of the approved `battleArea` (ADR-036)
- Approved by human: yes

### #37 Game: a moved stack arrives unsuspended; linked cards stay behind — 2026-10-20

- Old: `moveCardStack` moved the cards one by one; each card landing on a non-empty slot took the slot top's tilt, so a whole suspended stack (two or more cards) arrived unsuspended, a single suspended card kept its tilt. Link cards lived in `LinkN` and stayed when `DigiN` was emptied.
- New: reproduced: `moveStack` replays the per-card moves (whole multi-card stack → unsuspended, lone card → keeps it, a partial slice leaves the suspended top behind) and linked cards stay on the old stack, which remains (no cards, linked only) until its linked cards leave.
- Kind: old quirk — reproduced
- Approved by human: yes
- Resolution 2026-10-21: old bug — fixed with approval: a whole moved stack keeps `suspended` (also a multi-card stack) and its linked cards move with it (onto the destination stack, or into the pile); a partial slice still leaves the top and the linked cards behind.

### #38 Game board (/test): approved layout and interaction deviations — 2026-10-20

- Old: react-dnd + dnd-kit mix, board auto-resize / zoom, fixed `Digi1..21` slots incl. a tamer row, `Link1..16` fields, suspended cards with an infinite pulse, two players, sounds on every action, hand cards overlapped beyond 7.
- New: dnd-kit only; fixed card sizes per breakpoint (deck-view table 61…100 px), no zoom; one battle area with auto-arranged stacks in a row that scrolls horizontally (snap); appmon / link cards attached sideways to a stack; suspended = 30° rotation + brightness .75 of the whole stack, no pulse; single player (seat 0, seat 1 empty); hand in one horizontally scrolling row; stack fan by a simple formula (18 % of the card height per card, tighter from 6 / 10 / 16 cards) instead of `getMultiplier`; SICK / TAUNT / IMMUNE and effect / target highlights as static or short CSS effects instead of APNG / Lottie loops; sounds deferred (`TODO(sounds)` at the call sites).
- Kind: intentional redesign (orchestrator brief)
- Approved by human: yes

### #39 Game (/test): solo opponent passes the turn straight back — 2026-10-20

- Old: no single-player board; passing the turn handed it to the other player.
- New: in test mode seat 1 is an empty player. When seat 0 passes, the local relay runs seat 1's phases (UNSUSPEND → DRAW → BREEDING → MAIN, 250 ms apart) and passes back; if seat 1 still had memory ≥ 0 it first sets 3 memory on seat 0's side (rule: a voluntary pass leaves 3). Without this the test game stalls on seat 1's turn.
- Kind: new behaviour, test-mode only (multiplayer has a real seat 1); accepted by the orchestrator 2026-10-20
- Approved by human: yes

### #40 Game log: "Flip" names the face before the flip — 2026-10-20

- Old: `handleFlipCard` logged `➟ Face Up` / `➟ Face Down` from the card captured at render time, i.e. the face before the flip ("➟ Face Up" when the card was turned face down).
- New: reproduced (`describeAction` reads the face in the state before the action).
- Kind: old quirk — reproduced
- Approved by human: yes
- Resolution 2026-10-21: fixed with approval — the line now names the new face.

### #41 Board badges: no auto-detected keywords / security attacks, no tamers with DP — 2026-10-20

- Old: `Card.tsx` added keywords and ＜Security Attack ±n＞ detected in the main effect and in face-up inherited effects (`extractStandaloneEffectKeywords`, `extractStandaloneSecurityAttackModifier`), and showed DP / modifiers for tamers listed in `numbersWithModifiers` (all in `legacy/frontend/src/utils/`).
- New: badges come from the card's modifiers only; DP and modifiers only for Digimon card types. The legacy utils were not part of the provided slice; port them when the human provides `utils/functions.ts` and the keyword extraction file.
- Kind: not yet ported
- Approved by human: yes
- Resolution 2026-10-21: resolved — `legacy/frontend/src/utils/effectKeywords.ts` and the lists of `utils/functions.ts` are ported to `shared/src/effects/fieldKeywords.ts` (`detectEffectKeywords`, `detectSecurityAttacks`, `TAMERS_WITH_DP`, `hasModifierMenu`) and used by the badges.

### #42 Field menu: modifier entries for Digimon card types only — 2026-10-20

- Old: "Set Modifiers" / "Clear Modifiers" for `cardTypesWithModifiers` and `numbersWithModifiers` (lists in legacy utils, not provided).
- New: for every card whose `cardType` contains "Digimon" (tokens included). "Mark as Stun" stays tamer-only as before.
- Kind: approximation pending the legacy lists
- Approved by human: yes
- Resolution 2026-10-21: the menu now uses the legacy lists (`Digimon`, `Digimon/Option`, tamers with DP).

### #43 Hand menu: no stream mode, no effect-targeting cursor — 2026-10-20

- Old: "Activate Stream Mode" hid the own hand; "Activate Effect" on a hand card flipped it face up, selected it and started the effect-targeting cursor (`EffectTargetCursor`, placement into the tamer / option area).
- New: "Activate Effect" on a hand card sets the effect highlight and logs "✨ EFFECT ✨" like on the field; stream mode and the targeting cursor are not ported (multiplayer features; the cursor depends on the tamer row that no longer exists).
- Kind: not yet ported / consequence of #38
- Approved by human: yes

### #44 "Target Card" also draws an effect arrow from the active effect card — 2026-10-20

- Old: "Target Card" only pulsed the target (3.5 s); arrows existed for attacks only.
- New: target highlight as before; if an effect highlight is active on another card (its "Activate Effect" ran in the last 2.6 s), an effect indicator from that card to the target is added and cleared by the relay after 3.5 s.
- Kind: new behaviour (proves the indicator layer in test mode, per brief)
- Approved by human: yes
- Removed 2026-10-27 (human, #71): "Target Card" and this effect arrow are gone; effect arrows come from "Use effect on…" (#70).

### #45 Security pile: no hover preview; opened / closed log lines are local — 2026-10-20

- Old: hovering the own security stack showed every security card in a tooltip; "Opened Security" / "Closed Security" were chat messages both players saw.
- New: the stack opens through its menu ("Open Security Stack", a dialog; closing shuffles as before). The two log lines are written locally only (no action carries them); in multiplayer the opponent sees only the shuffle line.
- Kind: simplification
- Approved by human: yes

### #46 Trash / security / stack dialogs: menus instead of dragging out — 2026-10-20

- Old: cards in the opened trash, security and stack dialogs could be dragged to any zone.
- New: the dialogs are modal; a card's menu moves it (to hand / battle area / deck top / bottom / trash, effect, target, flip). The trash top card on the board stays draggable.
- Kind: simplification
- Approved by human: yes

### #47 Stack card tap: selection waits 250 ms for a double tap — 2026-10-20

- Old: click selected immediately; `onDoubleClick` tilted (desktop only).
- New: on a stack card a single click / tap selects after 250 ms; a second click or tap inside that window toggles the suspension instead (also on touch, where `dblclick` is unreliable). Cards outside stacks select immediately.
- Kind: unification (touch support); timing accepted by the orchestrator 2026-10-20
- Approved by human: yes

### #48 Memory bar digits in AwsumSans — 2026-10-20 (resolved 2026-10-23)

- Old: the memory buttons used the "alarm clock" font.
- New: AwsumSans (the font is not in the repo); colours, borders and glow per legacy.
- Kind: missing asset
- Approved by human: yes
- Resolved 2026-10-23: the human provided `alarm clock.ttf`; the memory bar uses it again (`font-alarm`), no divergence left.

### #49 Security stack: Lottie JSON instead of the legacy APNG, count as a static badge — 2026-10-21

- Old: `PlayerSecurityStack.tsx` showed the looping APNG `assets/lotties/my-security-apng.png` over the stack area and a large clickable number (click = reveal the top security card); no cards were drawn.
- New (human revision 2): the security cards are drawn as a tightly fanned face-down stack; the legacy animation runs from its Lottie source `assets/lotties/mySecurity.json` (copied verbatim, lottie_light, one instance, paused while the tab is hidden or a card is dragged) over the top card; the count is a small static badge; a click on the top card reveals it; the context menu is unchanged. The legacy component itself never rendered the JSON, only the APNG of (apparently) the same animation.
- Revised (revision 4, 2026-10-21): the APNG copied verbatim replaced the Lottie JSON (ADR-039), still over the top face-down security card.
- Revised 2026-10-23 (human): the pile shows no animation any more; the APNG plays around the big card of a security reveal (`securityTopToReveal`), centred behind the flipping card and scaled so its shield frames it, and fades when the card flies off. A security reveal lingers 0.5 s on the front side before the flight (flip 1000 ms + 500 ms + flight 450 ms); deck reveals are 0.3 s quicker than before (flip 700 ms + flight 450 ms). The overlay is centred on the board (both halves), not the viewport.
- Kind: intentional redesign (human) + asset source swap
- Approved by human: yes
- Resolution 2026-10-21: the human chose the legacy APNG — `my-security-apng.png` is copied verbatim to `frontend/public/animations/` and shown as an `<img>` over the top face-down security card; lottie-web and the JSON are removed (ADR-039).

### #50 Reveal: centred flip and flight, carousel — 2026-10-21

- Old: revealed cards appeared in the reveal area with react-awesome-reveal's `Flip`, side by side.
- New (human revision 2): a revealed card first flips (1 s, CSS `rotateY`) big in the screen centre, then flies into the reveal cell (≈ 450 ms, FLIP with WAAPI); the cell is a snap carousel with prev / next once more than one card is revealed. No flight under reduced motion.
- Revised 2026-11-04 (human report): online the flight (and the security APNG) plays for either seat's reveal, so the opponent and spectators see it too — derived from the applied relayed action like the sounds; joins / reloads / resyncs replay nothing.
- Kind: intentional redesign (human)
- Approved by human: yes

### #51 Board: "under the stack" zone and colour badges inside the card — 2026-10-21

- Old: the stack bottom drop zone and the "treated as" colour row sat outside the card (colours 20 px above it).
- New: with fixed-size cells (revision 2) both live inside the stack box: the lowest 22 % of a stack is the "under" zone, the colours sit at the top centre of the top card, keyword chips at its right edge.
- Kind: consequence of the fixed cells
- Approved by human: yes

### #52 Security: container of sideways cards; pile menu Shuffle / Look at stack — 2026-10-21

- Old: security was a number + animation; its menu had Open Security Stack (dialog, closing reshuffled), Trash Top / Bot, Take Top / Bot and Shuffle; a drop showed Face Up / Face Down × Top / Bot buttons.
- New (human revision 3): the security cell is a container like the battle area: its cards lie face down and sideways (90°), loosely one under the next, tightening when the cell is full; the top card is the lowest one and carries the animation (#49). Pile menu: Shuffle and Look at stack (this client shows the cards face up, eye icon; local flag only, `TODO(multiplayer): notify opponent`; no reshuffle when looking stops). Single cards are dragged or use their own menu (reveal, hand, battle area, trash, security top / bottom, deck top / bottom, flip). A drop lands face down on top (lower half) or bottom (upper half); the four drop buttons are gone. Click on the top card still reveals it.
- Kind: intentional redesign (human)
- Approved by human: yes
- Revision 5 (2026-10-21): the security field is no drop zone; like a stack the pile is the top zone and its under zone lies to the right of the pile (bottom). An empty security is one pile zone at the left.
- Revised 2026-10-25 (human): outside compact the security is a column on the right of the own half at the battle area's height (as wide as a card is tall, + padding): the cards turned sideways (90°) at the normal card size, the top card uppermost, the cards under it peeking out below it (loose, tightening when the column is full); the under zone lies below the pile. The opponent's mirrored (left of their battle area, −90°, top card lowest). Same drops, menus, peek and count as before. Approved by human: yes (2026-10-25).

### #53 Revision 4: only the top card tilts; breeding scales a tilted card to fit — 2026-10-21

- Old: only the top card of a slot tilted (30°); the slot had room around it.
- New (human revision 4): the stack flag `suspended` turns only the top card (30°, brightness .7), the cards under it stay upright, linked cards are unaffected. The battle area's padding is the tilt clearance (`--tilt-x` / `--tilt-y`). The breeding column is one card wide (revision 3), so a tilted breeding top card is also scaled to 0.66 to stay inside its cell.
- Kind: consequence of the fixed one-card breeding column (scale only)
- Approved by human: no — rejected 2026-10-21 (revision 5) and removed: the breeding cell is `overflow: visible`, a tilted card keeps its full size and may paint over the neighbouring cells.

### #54 Reveal cards shrink to the reveal cell; height step for short screens — 2026-10-21

- Old: reveal cards were shown at twice the card width; the board zoomed with the window.
- New: from 1000 px width and below 800 px height the board uses the 90×126 size (human revision); the reveal cell may then be shorter than a card, and the revealed card is scaled to the cell height (container query) instead of scrolling the page.
- Kind: consequence of the no-scroll rule
- Approved by human: no (the reveal scaling)

### #55 Board: mirrored opponent half (read-only dummy) and card sizes by viewport height — 2026-10-21

- Old: two players on one board, the opponent's side mirrored; the board zoomed to the window.
- New (human revision 5): the opponent half (seat 1) sits above the control row, mirrored vertically and horizontally, built from the same `PlayerHalf` component; in test mode it shows empty zones with counts, no interactions yet. Card sizes step down by viewport height so both halves fit without page scroll; with the game shell (no app header, 2026-10-21): 100×140 from 952 px height, 90×126 from 885, 80×112 from 818, 70×98 from 751, else 61×85 (1920×1080 → 100×140, 1600×900 → 90×126, 1366×768 → 70×98; 390×844 → 61×85 by width, no page scroll).
- Revised 2026-10-25 (human): the three desktop tiers × 0.9, 7:10 kept — 1920×1080 → 90×126, 1600×900 → 81×113, 1366×768 → 63×88 (rules from 768 px width; the height thresholds unchanged). Phones and compact unchanged (61×85 / 70×98 / 80×112).
- Revised 2026-10-25 (human, bug): opponent stacks (battle area and breeding) start at the middle of the play field — they stand on the centre-facing (bottom) edge of the opponent's areas, like the own stacks on theirs, and tall fans grow away from the centre — and use the own fan (the top card uppermost, the cards under it peeking out below). Before, they hung from the top edge with the fan flipped (top card lowest, sources peeking out above).
- Revised 2026-10-25 (human, 2): the opponent half is mirrored vertically only (flipped top ↔ bottom, not left ↔ right): their bottom row on top (egg deck | hand | trash | deck tools | deck | avatar, left → right), below it breeding | battle | security column, every zone on the same side as the own. Their battle stacks and hand run left → right like the own (before: right → left); stacks still stand on the centre-facing edge with the own fan; their security keeps −90° with the top card at the centre-facing end; their avatar sprite stays mirrored. Approved by human: yes (2026-10-25).
- Revised 2026-10-25 (human, 3): the opponent's avatar sprite is no longer mirrored (it now stands on the own avatar's side). Outside compact both hands (own and opponent) are centred in their field while the cards fit; with many cards the overlap fills the field as before; the whole field stays the hand drop zone (insert position by pointer). Compact unchanged. Approved by human: yes (2026-10-25).
- Kind: intentional redesign (human)
- Approved by human: yes

### #56 Piles one card high: count badges, "under" zone inside the pile — 2026-10-21

- Old: deck and egg deck had a bottom strip below the pile (▽ count ▽) that was also the deck-bottom drop zone; trash showed its count below the card.
- New: with the bottom row exactly one card high (revisions 3 + 5) the counts are small badges on the piles and the deck / egg-deck "bottom" drop zone is the lowest 22 % of the pile, like the under zone of a stack.
- Kind: consequence of the one-card-high bottom row
- Approved by human: no

### #57 Stack drag: hold over the source stack instead of the stack icon / drag toggle — 2026-10-23

- Old: a stack drag icon on every stack card above the bottom one dragged `cards[0..index]`, and the DragToggleButton switched the board into a stack-drag mode in which dragging such a card took the slice below it along.
- New (human): no icon, no toggle. Every drag starts as a single-card drag; while the pointer stays over the source stack's box for 0.8 s the drag picks up the slice `cards[0..index]` (the dragged card and every card under it, the whole stack with its linked cards when the top card is dragged), the overlay and ghosts switch to the slice and it stays a stack drag until drop / cancel. Moving away earlier keeps the card drag. A ring on the source stack fills during the hold. Works the same with mouse, pen and touch. Drop semantics unchanged (`moveCard` / `moveStack`).
- Kind: intentional redesign (human)
- Approved by human: yes

### #58 Compact landscape mode for small phones — 2026-10-24

- Old: the board zoomed with the window; there was no layout for short landscape screens (a phone in landscape scrolled or squeezed everything).
- New (human): below 450 px viewport height a compact arrangement (ADR-041): hidden page bar with a handle, the full opponent half tilted back in 3D perspective like the far side of a table (`rotateX(51deg)`, 167 px projected), a 30 px control row, the flat own half with reveal + trash on the right and the bottom row as a peek sheet that expands on tap / swipe / drag. No page scroll at 667×375; the own cards stay 61×85. Portrait phones and desktop unchanged (flat).
- Revised 2026-10-25 (human): the break is 550 px (`max-height: 549px`). The own field (left column, battle, reveal + trash) is tilted too: both fields tilt back about their bottom edges by one shared angle, one 3D table seen from the own seat; the angle is solved at runtime so both fill the free height (`useTableTilt`; ≈ 47° at 667×375, ≈ 16° at 1024×520, flatter toward 550 px). The own bottom row stays flat and is permanently clipped to a 45 px peek (the top half of the cards); it never expands or moves (no tap / swipe / drag-out expansion).
- Revised 2026-10-25 (human, 2): the control row between the fields is gone in compact mode. Memory bar as a flat vertical hexagon column on the left edge (opponent's values at the top, own at the bottom, still clickable), phase button flat and vertical on the right edge, UNSUSPEND ALL vertical directly above it. The two fields form one continuous tilted plane (one perspective, one pivot at the own field's bottom edge): the opponent half starts at the width where the own field ends and keeps narrowing; the angle is re-solved for the whole plane (≈ 33° at 667×375, ≈ 4° at 1024×520).
- Revised 2026-10-25 (human, 3): the break is 600 px (`max-height: 599px`). No bottom row in compact: the egg deck sits small (half-size pile, count beside it) below the breeding area left of the battle area; right of the battle area a full-height security column (half-size cards, the cards under the top one peek out below it, the under zone below the pile) and a column avatar / trash / deck (half-size). Both fields with these columns are the tilted plane; the angle never drops below 20° — above that the fields grow instead. The hand is flat and rises from the bottom edge over the battle area as a slight arch (centre card highest, its bottom on the edge / above the iOS home indicator; outer cards sink and turn outward); only its cards take pointers, a drop beside them reaches the battle area. The opponent's hand hangs from the top edge as the mirrored arch. Same zones, drops, menus and counts as before; the security under zone is below the pile instead of right of it (compact only).
- Revised 2026-10-25 (human, 4): the hand arches hang further off the edges — the own centre card shows its top 70 % (the rest below the bottom edge, the outer cards sink less steeply than before), the opponent's shows 45 % from the top edge — and the strips below / above the fields shrink (50 → 26 px, 26 → 12 px), so the fields get the height. Right of the own battle area ONE column exactly as wide as the breeding column: the security cards turned sideways (90°, landscape, sized to the column width) stacked downward with the top card at the top, below them trash | deck side by side (small cards). The avatar left the field: flat in the bottom-right corner beside the arch's right end (over the battle area's corner, click-through), not over hand cards; the opponent's mirrored (security −90° with the top card at the bottom, trash | deck above it, avatar top left beside their hand). Same zones, drops, menus and counts. The table now sits at its 20° minimum with grown fields from ≈ 370 px viewport height (740×360: 21.6°).
- Revised 2026-10-25 (human, 5): the avatar is not over the battle area: it sits flat in the right column's lane in the strip below the field — directly below trash | deck, as wide as the column — and the hand zone ends at that column's inner edge, so the arch is centred over the battle area again; the opponent's mirrored (top left, above their trash | deck, as wide as their column at the projected far edge, left of their hand). Both hands about 15 px further off their edges (own: about half the centre card visible; opponent: about 23 px of their face-down cards). Strips 36 px below / 28 px above the fields (they hold the avatars).
- Revised 2026-10-25 (human, 6): the opponent field is mirrored vertically only: their breeding on the left with their small egg deck above it (at the far edge), battle in the middle, their right column (sideways security nearer the centre, trash | deck at the far edge) on the right; their avatar flat in the strip above trash | deck at the top right, as wide as the projected column, right of their hand; their egg count beside the pile on its right. Memory column, phase column and the opponent's tiny straight hand row unchanged. Approved by human: yes (2026-10-25).
- Revised 2026-10-26 (human, hand drop zone): the own hand's drop target is the WHOLE flat strip below the battle area — the battle area's rendered (projected) rect's horizontal span, from its bottom edge down to the screen bottom — no matter how many hand cards there are or where the arch puts them (also the far ends where no card is drawn, and anywhere for an empty hand). It no longer depends on being near a rendered hand card (was: within 8 px of a card or the empty-hand pill). Above that edge the hand is never a target, also over a raised hand card: the battle area / stacks win. The columns beside the battle area (breeding / egg, security, trash | deck, the avatar lane) keep their own zones; the insert index still follows the pointer x against the card centres. Opponent side unchanged (their hand is no drop target).
- Kind: intentional redesign (human)
- Approved by human: yes

### #59 Reveal as a centred overlay, avatar in the old reveal cell, game page locked — 2026-10-25

- Old (this rebuild, #54 and revision 5): the reveal was a board zone per half (right column above the trash: a tile with a drop target, snap carousel with prev / next strips and a count); the avatar sat above the breeding area with the player's name, the own sprite mirrored, the opponent's icon not. The game page could scroll / rubber-band / pull-to-refresh on phones; cards were `touch-action: manipulation`.
- New (human): revealed cards (either seat's; only one can reveal at a time) show as in the old app — centred side by side over the middle of the board (desktop: over the control row), overlapping like the hand when they do not fit. Not a zone: no tile, no drop target (a drag can no longer drop a card INTO reveal; the "Reveal" menu entries remain), no carousel / count; only mounted while cards are revealed; the area lets pointers through, the own cards keep drag + reveal menu, the opponent's are read-only. The reveal flip (deck / security) is about a third smaller in compact mode. The avatar takes the old reveal cell and scales to it, no name; only the opponent's avatar is mirrored. The breeding area spans the battle area's full height. While a board is mounted the document is locked (100dvh, overflow hidden, overscroll none); cards are `touch-action: none`, so a swipe that starts on a card no longer scrolls the battle row (a 150 ms hold drags, as before).
- Revised 2026-10-25 (human): outside compact the own bottom row is egg deck | hand | trash | deck tools (from md) | deck | avatar; the right column (avatar over trash) is gone, the avatar is one card high and as wide as the security column above it, the sprite filling it. The opponent's mirrored (avatar | deck | tools | trash | hand | egg above their security | battle | breeding). Compact unchanged. Approved by human: yes (2026-10-25).
- Kind: intentional redesign (human)
- Approved by human: yes (human 2026-10-25)

### #60 Test mode: the solo opponent plays the player's deck — 2026-10-25

- Old (this rebuild, ADR-037): on `/test` seat 1 was an empty player (no deck, hand, security or cards); it only passed its turns back.
- New (human): at every start (also "New game" and a deck change) seat 1 gets the same deck as the player, set up like a normal start with its own shuffle and uids: 5 hand cards, 5 security cards, the egg deck, no mulligan; plus one blank token (`BLANK_TOKEN_ID`) in its battle area. Its cards stay seat-1 owned and read-only for the player; it still passes its turns straight back. The player's own start (incl. the mulligan dialog) is unchanged. The test opponent's avatar is the "elizamon" sprite (mirrored; real opponents will show their own profile avatar). Compact only: the opponent's hand shows as a tiny straight row of face-down cards in the strip above their field (no arch); desktop / portrait keep the normal-size row.
- Revision (human 2026-11-07): seat 1 is dealt no security cards any more (hand, egg deck, deck and token unchanged), so its empty security makes the "GAME" marker and the finishing blow reachable by hand in `/test` (#100).
- Kind: intentional redesign (human)
- Approved by human: yes (human 2026-10-25; revision 2026-11-07)

### #61 Rotate screen on portrait phones; phase button in the own breeding column — 2026-10-25

- Old (this rebuild): portrait phones (e.g. 390×844) played on a narrow stacked board; the phase button stood first in the control row between the halves (phase, memory, unsuspend-all).
- New (human): below 550 px width at ≥ 600 px height (`PORTRAIT_PHONE_QUERY`, `usePortraitPhone`) the game page shows a centred "Rotate your device" screen (the human's rotate-phone animation as a looping APNG, ADR-043) instead of the board; the page bar (back, deck select, New game) stays usable and the game session keeps running, so rotating to landscape shows the same game. Portrait-phone gameplay is gone; ≥ 550 px wide portrait (tablets) and compact landscape still show the board. Outside compact the phase button sits at the top of the own breeding column, as wide as the column (labels shrink to fit), same behaviour; the control row keeps the memory bar and UNSUSPEND ALL (after the bar). Compact landscape unchanged. Also fixed (bug, human): the opponent's avatar sprite in compact mode overflowed its 26 px strip (an image sized `size-full` inside an auto grid track resolved to its intrinsic size); it is absolutely positioned in its cell like the own avatar.
- Revised 2026-10-25 (human, 2): the phase button shows only the phase name (no "YOUR TURN" / "OPPONENT" line, every layout); whose turn it is shows only by its colour (own: blue border and inner glow, opponent: pink, booting: yellow; the accessible name still says it). Outside compact the name is sized by the longest one (UNSUSPEND) to the breeding column's inside, the same size in every phase, at most 17 px (≈ 10.2 px in the 75 px column at 1366×768, ≈ 14.6 px at 1920×1080). Compact: the phase button (28 px wide, from 26; min. 128 px long, from 96; 14 px label, from 12) and UNSUSPEND ALL above it (28 px, 12 px label) lie in the tilted table plane at its right edge, following the slanted edge; the memory column is unchanged.
- Kind: intentional redesign (human)
- Approved by human: yes (human 2026-10-25)

### #62 Security: no click-to-reveal; reveal only via the context menu — 2026-10-26

- Old: a click / tap on the top security card revealed it (`securityTopToReveal`, with the security reveal flight and APNG).
- New (human): a plain click / tap on a security card does nothing (it only selects the card for the details view when it is visible, like any card); revealing is the security card menu's "Reveal" entry (right-click / long-press). Drag and drop and the pile menu are unchanged. So the security flight and APNG keep playing, a card that enters the own reveal area out of the own security now always gets the security flight (before, the menu's "Reveal" played the deck flight).
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-26)

### #63 Deck tools column: only Reveal and Mill — 2026-10-26

- Old (this rebuild, human 2026-10-24): the deck tools column between trash and deck (outside compact, from md) held three buttons: reveal the top card, top card → trash (mill), top card → security, centred.
- New (human): only "Reveal top card" and "Top card to trash" (mill), spread over the column's height (`justify-content: space-evenly`). "Top card to security" stays reachable through the deck's context menu ("Top Card to Security (face down)"), in every layout.
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-26)
- Revised 2026-10-27 (human): the deck tools column is gone (own and opponent half, from md). Reveal is a small glass icon button (`faBookOpen`, "Reveal top deck card", `data-testid="deck-reveal"`) in the deck pile's bottom-left corner, styled and placed like the security shield button (outside compact, hidden while the deck is empty, disabled while the opponent reveals; not a drop zone, so deck top / bottom drops, the draw click and the deck menu are unchanged). The Mill button is removed; mill stays in the deck's context menu ("Top Card to Trash"). The bottom row is egg | hand | trash | deck | avatar with the normal cell gap, the hand takes the freed width (+34 px from md). Compact unchanged. Kind: intentional change (human). Approved by human: yes (human 2026-10-27).

### #64 Linked cards: smaller peek, zones from the main stack only, travel only with a whole-stack drag — 2026-10-26

- Old (this rebuild, #37 resolution / #57): linked (appmon) cards sat turned −90° about 55–60 % out to the right of the stack (container from 0.45 card widths, stack padded by 0.55 card heights); the stack's onto / under drop zones spanned that padding and the link zone sat on the padded right edge, so a linked card widened them and pushed the link zone outward; the pick-up hold counted the whole padded box; the opponent's read-only stacks did not show linked cards. A lone card with linked cards could not be held into a stack drag (moving it left its linked cards on an empty stack).
- New (human): a quarter of the turned card's width peeks out right of the main stack on tablet / desktop, a third on the compact table (`--link-peek`, `.linked-col` in `game.css`; the sliver a quarter peek would leave on the left is clipped); the opponent's stacks show their linked cards the same way (mirrored vertically only, so also on the right). The drop zones come from the main stack alone (one card wide from its left edge, as tall as the fan): onto = the main stack, under = its lowest 22 %, link = a 0.35-card-width strip centred on the main stack's right edge — identical with or without linked cards; the rest of the peek belongs to no stack zone (a drop there reaches the battle area). The stack still reserves the peek as right padding, so in the centred row the whole stack (zones included) moves with its neighbours, never relative to itself. The pick-up hold counts only the main stack's box. Linked cards travel only with a whole-stack drag from the top card (also a lone card that has linked cards); a slice from a lower card leaves them on the remaining stack (reducer unchanged since #37); a linked card never picks up a stack, its drag moves only itself.
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-26)

### #65 A lone stack card takes its linked cards along — 2026-10-26

- Old (this rebuild, #64): a plain drag of a stack's only card moved just that card; its linked (appmon) cards stayed behind on a card-less stack. Only a hold (stack pick-up, whole stack) took them along, and then into any destination, piles included.
- New (human): a plain drag (`moveCard`) of a stack's only card always takes its linked cards along, no hold needed (all layouts; the drag preview shows the stack with its linked peek). Into the battle area: on empty space the card and its linked cards form the new stack (suspension kept); onto / under another battle stack the card goes on top / under as usual and the linked cards are appended to that stack's `linked` in order. Anywhere outside the battle area (hand, deck top / bottom, egg deck, security, trash, breeding area, reveal) the card goes there as usual and the linked cards go to the owner's trash in order (trash rules: face up, modifiers reset). A pure reducer rule in `shared/` (`moveLoneWithLinked` in `applyAction.ts`), so it holds for the server relay too. The hold no longer picks up a lone card (`pickupSource`: never for the bottom card); stacks of two or more cards unchanged (linked cards only travel with a whole-stack drag from the top card, slices leave them; a dragged linked card moves alone).
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-26)

### #66 Effect highlight: light-blue border beam instead of the glow — 2026-10-26

- Old (legacy: Lottie pulse on the card with `cardIdWithEffect`; this rebuild: an amber `drop-shadow` glow pulsing three times on the whole own battle / breeding stack that contained the card, nowhere else): "Activate Effect" lit the stack.
- New (human): a very fast (0.75 s per lap), strongly glowing light-blue border beam (Lightswind border-beam look, `#38bdf8` → `#7dd3fc` → white head, blurred halo, steady edge glow) runs around the card's border for the highlight's existing 2.6 s, then disappears. It sits on the highlighted card itself in every zone and on both seats (hand, reveal, security, linked cards, opponent cards); a card inside a stack beams on that stack's top card. Follows tapped / suspended, sideways and tilted (compact table) cards. `prefers-reduced-motion`: a static bright border with a static glow. The target highlight (red stack glow, 3.5 s) is unchanged.
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-26)
- 2026-10-27: the target highlight and its stack glow were removed (#71).

### #67 Game log and chat: structured log beside the board, chat, pull tabs, bottom sheets — 2026-10-26

- Old (legacy GameChatLog; this rebuild so far: log lines kept as legacy chat strings `[FIELD_UPDATE]≔【name】﹕From ➟ To` in the store, shown only in a log dialog behind a `LogButton` that was hidden since 2026-10-25; no chat; card details as a left column from 1280 px, a tap dialog below): the log was plain text mixed into the chat; card names were text, face-down cards `【❔】`.
- New (human): the log is structured (`describeAction` in `shared/src/log`: acting seat, verb, card references with uid / card id / name, from / to places, chosen face, memory before / after) and derived on every client from the applied actions, never part of `GameState`. Wording stays close to the legacy lines ("Hand ➟ Battle Area", "SS Bottom(face down)", "Draw Card", "↻ Security Stack", "Memory 0 ➟ -2" mirrored for the opponent, "✨ EFFECT ✨", "Mulligan ✅ / ❌", "Opened / Closed Security"); the 【】 brackets give way to card chips and a You / Opp badge per row (memory bar colours); "Draw N Cards" when an action ever draws more than one. Card chips: hover shows a floating card image beside the pointer and fills the card details, click / tap selects the card. Hidden cards (face down before and after the move, and highlights on face-down cards outside the hand — new: legacy named those) carry no id or name: "❔", no preview, no details. Newest at the bottom, follows new entries unless scrolled up. Chat (new, ADR-045): room message beside the actions, own messages right "You", the opponent's left. Layout: right column log (top) + chat (bottom) in the card details' split window with its own persisted split (`drasil.logChatSplit`); docked from 1700 px wide; below that hidden at the right edge with a pull tab at the memory bar's row that slides the column in as an overlay (tab / outside press / Escape slide it out). Card details: docked from 1280 px as before; from 768 to 1279 px (outside compact) hidden behind a left pull tab, slid in the same way (a card tap then selects into it instead of opening the dialog; with the column slid out the dialog opens as before); below 768 px and in compact below 1280 px the dialog as before. Compact landscape: log and chat buttons in the top-right corner (right of the opponent avatar) open bottom sheets (max 70 % height, above the on-screen keyboard); a card chip in the log sheet opens the details dialog on top of the sheet. The control row reserves 16 px (24 px below 640 px) on both sides for the tabs while the log tab exists. The dead `LogButton` / log dialog are removed.
- Revision (human 2026-10-27): the side columns never overlay the board. Both have a pull tab at every desktop width (attached to the panel's inner edge at the memory bar's row; collapsed, at the screen edge) and push the board narrower when open (width animation). Defaults by width: from 1700 px both open, 1280–1699 px card details open and log / chat closed, below 1280 px both closed; a manual toggle per side is remembered (`localStorage`) and wins over the default. No outside-press or Escape close any more (only meaningful for overlays). While the card details column is closed, a card tap opens the details dialog at any width. The log / chat column is min(14.5rem, 16vw) wide (was min(22rem, 24vw)). The control row keeps 20 px (24 px below 640 px) on both sides for the tabs. Hidden cards are now viewer-aware: their owner sees them (name, preview, details) marked "hidden from your opponent" (eye-slash, dashed outline); the other seat sees "❔" with no preview and no card id in the page. Compact landscape is unchanged (sheets; card details from 1280 px always open there, no tab).
- Revision (human 2026-10-27, 2): the card details column is forcibly hidden below 1180 px viewport width (no docked details, no pull tab; a card tap opens the details dialog), as before the push revision (then 1280 px; lowered by 100 px the same day); while log / chat is open that breakpoint moves up by the log / chat width, min(14.5rem, 16vw): forced below ≈ 1404.8 px (1180 + 16vw, 16vw being below the 232 px cap there). Above it the defaults (details open from 1280 px, so 1180–1279 px closed with its tab) and the remembered manual toggle work as before; a remembered "open" stays stored and applies again when the window grows. Log / chat stays toggleable at every desktop width; no one-panel-at-a-time rule. Approved by human: yes (2026-10-27).
- Revision (human 2026-10-30, ADR-057): compact landscape — the two corner buttons are gone; the log opens from a pull tab at the right edge below the page bar's side tab (still a bottom sheet), the chat is a near-full-screen drawer from the left with its handle in the board's bottom-left corner (below the egg deck, left of the hand); tap / drag / swipe open, backdrop / Escape / close / swipe back close. Approved: yes (human requested).
- Revision (human 2026-10-30, 2, ADR-057 revision): the page bar's side tab has the bar's exact look and height; the chat drawer slides up from the bottom and opens only by dragging its handle up (follows the finger; distance or fling commits, else springs back; Enter / Space as keyboard fallback, no tap opening), closes by dragging the grab bar down, the backdrop, Escape or the close button. Approved: yes (human requested).
- Revision (human 2026-10-30, 3, ADR-057 revision 3): chat handle and drawer flush with the bottom edge (square bottom corners), drawer larger without a minimum size and always above the on-screen keyboard; side tab with chevron icons and a soft left border. Approved: yes (human requested).
- Revision (human 2026-11-03, ADR-057 revision 4): ≥ 16 px form fields on touch screens (no focus zoom), document scroll pinned while a sheet is open, chat drawer layout clean-up. Approved: yes (human requested).
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-26)

### #68 Field cards: short dark shadow and an edge on cards with cards under them — 2026-10-27

- Old (legacy look as rebuilt so far): board cards had a soft 1.5 px dark-blue glow (`drop-shadow` filter; piles a 2 px black glow), no mark for cards lying on other cards.
- New (human): every field card (battle / breeding stacks incl. linked cards, deck, egg deck, trash, security, both seats; not the hand or the reveal overlay) casts a short, tight, darker shadow toward the screen bottom (box-shadow `0 0 1px` .6 + 1 px / 2 px blur .75 + 2 px / 4 px blur .4, offset turned with the card's rotation). A field card with at least one card under it shows a static 1 px black line flush on the image's outermost pixel row of its screen-bottom side, inside the card and on its rounded corners, fading out toward the corners: stack cards above the lowest (both seats), the deck / egg deck / trash top card when the pile holds more than one card, every security card but the lowest. Suspended (30°) top cards: bottom + right, weighted to the bottom-right corner; own security (+90°): the card's right side; opponent security (−90°): the card's right side, the screen top where its under cards peek out (the overlap; human 2026-10-27, first the screen bottom). Compact table: card-local, carried by the 3D tilt.
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-27)

### #69 Highlight re-triggers restart timer and animation; timed clears are per card + kind — 2026-10-27

- Old (legacy: one `cardIdWithEffect` / `cardIdWithTarget` each, reset by a timeout after 2.6 s / 3.5 s; this rebuild so far: the relay's clear timer per kind was replaced on a re-trigger, but its `clearHighlight` removed every highlight of the card, so an effect's 2.6 s clear also removed a target set on the same card afterwards; a re-trigger on a card that was already lit did not restart the beam or the stack glow, and once the glow's three pulses had ended a re-trigger showed nothing new): a second highlight could be cut short by the first one's timer and its animation did not start over.
- New (human): every `addHighlight` cancels the pending clear of that card + kind and starts a fresh full duration (effect 2.6 s, target 3.5 s); the timed clear removes only that card + kind and is skipped when it is no longer there, so a clear scheduled for an earlier highlight never removes a later one; effect and target highlights run concurrently, each on its own timer; a new game cancels every pending clear. The effect beam and the target stack glow restart from their first frame on every re-trigger (also after the glow's pulses ended). A card revealed again while its previous reveal flight is still running starts a fresh flight, and the earlier flight's end no longer ends the later one.
- Kind: bug fix (human)
- Approved by human: yes (human 2026-10-27)

### #70 Attack / effect arrows by targeting from the card's menu — 2026-10-27

- Old (legacy code for attacks / arrows not provided; this rebuild so far: indicators only as the "Target Card" side effect of #44, no way to show an attack or aim an effect at an opponent card or a zone).
- New (human): own battle-area top cards have "Attack…" and "Use effect on…" in their menu. The choice enters a targeting mode: crosshair cursor (red for an attack, blue for an effect, the legacy `.cur` files), valid targets ringed (stronger ring + glow on hover; whole zones a dashed inset ring), a "choose a target ×" pill at the top of the board; drags, menus and card clicks are suspended. Attack targets: an opponent battle-area top card or the opponent's security as a whole; effect targets: any card of either seat on the board (stack cards incl. those under the top, linked, security, hand — the opponent's stay face down —, reveal), either trash or either battle area as a whole; never the deck / egg deck or the source. A click / tap on a target adds the indicator both seats see (curved link, one meteor run ≤ 1.2 s, then static; cleared after 3.5 s); Escape, right-click, a click / tap anywhere else (the source card, the pill's ×, empty space) cancels without side effects. While the indicator lasts the source card shows the border beam (red for an attack, the light-blue effect beam for an effect) and the target a short ring pulse in the same colour, both restarted on a re-trigger. Logged (human 2026-10-27): one line per attack / effect from the acting seat, "⚔️ <source> ➟ <target>" / "✨ <source> ➟ <target>", the target a card reference (hoverable / selectable like every log card; a face-down target is "❔" for the other seat and shown to its owner with the hidden marker) or a zone with its side ("Opp Security", "Your Trash", "Opp Battle Area"); clears are not logged. Invalid areas are not dimmed during targeting (human 2026-10-27). The existing attack-phase state (`attackPhase`, `setAttackPhase`) is not touched or used (human: discarded for now).
- Kind: new behaviour (human)
- Approved by human: yes (human 2026-10-27)

### #71 "Target Card" removed — 2026-10-27

- Old (legacy "Target Card": a 3.5 s red pulse on the targeted card's stack, `cardIdWithTarget`; this rebuild also drew an effect arrow from a card whose effect was active, #44): own battle / breeding stack cards, linked cards and the stack dialog had "Target Card".
- New (human): "Target Card" is gone completely — the menu entries (field, linked, stack dialog), the `target` highlight dispatch, the effect arrow of #44, the red stack glow (`data-highlight`, `board-highlight` in `game.css`), the target clear timer (`TARGET_HIGHLIGHT_CLEAR_MS`) and the "💥 TARGETED 💥" log line. Aiming at a card is now "Use effect on…" / "Attack…" (#70). `addHighlight` only carries `effect`; the approved `Highlight.kind` in `state.ts` keeps its now unused `target` member (a shape cleanup needs its own ADR).
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-27)
- Revised 2026-10-29 (human, #77): "Target Card" is back **in the card-list dialogs only** (trash and stack dialog card menus); the board menus keep it removed. Restored from the rebuild's own history (commit before 52bccb2): `addHighlight` with `kind: 'target'`, the 3.5 s clear (`TARGET_HIGHLIGHT_CLEAR_MS`, keyed per card + kind), the "💥 TARGETED 💥" log line and the red three-pulse glow (`board-highlight`, `data-highlight="target"`) on the card's stack, restarted on re-target. New with it: a targeted trash card glows on its owner's trash pile (it has no board element of its own), and it plays the legacy `effect-target` sound for both seats (the earlier rebuild had no sound for it). Not restored: the #44 effect arrow from an active effect card (arrows come from "Use effect on…", #70). Approved by human: yes (human 2026-10-29).

### #72 Compact hand: taps and focus never scroll the screen — 2026-10-27

- Old (this rebuild): on compact touch screens, closing the card details dialog opened from a hand card (and further taps on hand cards) shifted the whole board up: the dialog returned focus to the hand card with a plain `focus()`, and the browser scrolled the card into view inside the page's `main`, which is `overflow: hidden` in compact and so still programmatically scrollable (measured: `main.scrollTop` 30 px after one open / close at 667×375 and 844×390).
- New (human): the hand stays clipped at the bottom edge and nothing moves, by any route. The compact `main` is `overflow: clip` (no scroll container, so neither focus nor scroll-into-view can scroll it), the locked game page's body is `overflow: clip` as well, and the glass dialogs / bottom sheets move focus with `preventScroll: true` (initial focus, focus return, Tab-trap wrap).
- Kind: bug fix (human)
- Approved by human: yes (human 2026-10-27)

### #73 Radio / music player not ported — 2026-10-28

- Old (legacy `useSound` + `SoundBar`): a lo-fi radio (playlist, play / pause, next / previous, music volume slider, radio menu) beside the SFX switch on the main menu, lobby, game and test pages; while music played, every SFX was 1.2× louder and the "long" sounds (attack, security reveal, shuffle, effect attack, activate effect, effect target) ducked the music to half volume until they ended.
- New (human): no radio, no music files, no music volume, no ducking. Only the SFX switch is ported (#75), with the legacy per-sound volumes.
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-28)

### #74 Game start is silent — 2026-10-28

- Old (legacy): the initial card distribution played `draw-card` once (`distributeCards`), the starting player message played `coin-flip` (or `rematch` on a rematch).
- New: the whole start burst (both setups, deals, the solo opponent's token, starting player, boot stage) runs inside `silenced()`, so "New game" plays nothing. `setStartingPlayer` still maps to `coin-flip` and an own `dealStartingHand` / `mulligan` to `draw-card` for the coming multiplayer room; in test mode only the mulligan "YES" is audible (`draw-card`). The test page shows no coin flip anyway (the local seat always starts).
- Kind: intentional change (per the human's "no burst on New game" rule)
- Approved by human: yes, for now (human 2026-10-29)

### #75 Sounds follow applied actions; mapping choices for rebuild-only actions — 2026-10-28

- Old (legacy): each click / drop / menu handler played its own sound locally and sent a `playXSfx` name to the opponent; the opponent's client played a sound only for the names its receiver had a case for (`[REVEAL_SFX]`, `[SECURITY_REVEAL_SFX]`, `[PLACE_CARD_SFX]` → `opponent-place-card` 100 ms late, `[DRAW_CARD_SFX]`, `[UNSUSPEND_CARD_SFX]`, `[BUTTON_CLICK_SFX]`, `[TRASH_CARD_SFX]`, `[SHUFFLE_DECK_SFX]`, `[NEXT_PHASE_SFX]`, `[PASS_TURN_SFX]`), plus tilts, arrows and the effect-target event. The SFX switch defaulted to off (`localStorage.sfxEnabled`).
- New: one pure mapping `soundForAction(prev, action, next, viewerSeat)` per applied action, own vs. opponent as above (the legacy server's name → tag forwarding was not inspected; it is assumed to be the mechanical `playXSfx` → `[X_SFX]`, so the opponent never heard "unsuspend all", attack-phase steps, effect activation or modifier changes, and did hear deck → security as `unsuspend`). Differences that follow: (a) a rejected or no-op action is silent (legacy played on the click, e.g. a memory click on the current value; the deck editor keeps the legacy "place-card even for a rejected add"); (b) actions the legacy sounds were not found for get the nearest legacy sound: deck / egg deck shuffle → `shuffle-deck` (only the security shuffle had a sound in the provided code), a move to the reveal area or an appmon link → `place-card` (opponent: `opponent-place-card`), training and flip silent, a drop on security silent (legacy opened the send buttons, which played nothing); (c) the solo test opponent is an opponent, so its phase steps, memory and pass are audible (`next-phase` ×3, `button-click`, `pass-turn` within about a second); (d) "Use effect on…" plays `effect-attack` for both seats (legacy drop arrows); the legacy `[EFFECT_TARGET]` event's `activate-effect` + `effect-target` for the receiver has no counterpart, `effect-target` is not wired (Target Card removed, #71); (e) the legacy test page played the security shuffle twice (local + mocked `sendSfx`), now once; (f) the switch also sits in the app header of every non-game page (legacy: main menu, lobby, game, test page) stored as `drasil.sfxEnabled` (default: see #76).
- Revision 2026-10-29 (human, binding for every route — drag, menu, shortcut, dialog — and for own and opponent actions under the opponent rules above): (1) any action that reveals a security card → `security-reveal` (`securityTopToReveal`, a move from security into the reveal area, a flip that turns a security card face up); (2) anything into a trash (cards, stack slices, linked cards, mill) → `trash-card`; (3) suspend → `suspend`, unsuspend incl. "unsuspend all" → `unsuspend`; (4) every modifier set / change / clear → `modify-card`; (5) anything into a hand → `card-to-hand`, only the `draw` action stays `draw-card` (legacy "Security → Hand" / "Deck → Hand" played draw-card; the opponent still hears it for moves from security / deck); (6) every button click outside the board → `button-click`, from one delegated capture-phase `click` listener on `document` (`frontend/src/sound/uiClicks.ts`: buttons, button-like inputs, `[role=button|option|tab|switch|menuitem]`, links; skipped: disabled controls, anything inside `.game-board` incl. its scoped dialogs, board context menus marked `data-scope="board"`, controls marked `data-sfx` that play their own sound — deck open `draw-card`, deck editor ± `place-card` / `trash-card`); it replaces the per-component clicks (back, logout, home tiles, pickers) and now also covers New game, the deck dropdown, turning the SFX switch on, the details / log / chat panel buttons and every non-game page. Board controls keep their action sounds only.
- Revision 2026-10-29, second round (human): (7) UI clicks outside the board play `button-press-new` (a file supplied by the human) instead of `button-click`; `button-click` is no longer wired anywhere (file and table entry kept); (8) a memory change plays `memory-plus` when the viewer's own memory rises and `memory-minus` when it falls, each seat from its own side (the same `setMemory` can be plus for one seat and minus for the other; legacy: `button-click` for both). Only `setMemory` changes memory — `nextPhase` / pass never does — so phase and pass keep their own sounds and nothing doubles. Volumes: `button-press-new` 0.35 (that of the `button-click` it replaces); `memory-plus` 0.175 and `memory-minus` 0.2625 (human: half of / 25 % below that 0.35).
- Revision 2026-11-03 (human): the UI click sound is paused for now. `installUiClickSfx()` is no longer called in `main.tsx` (the module stays for later); the rule-6 click specs in `sound.spec.ts` are skipped. Approved: yes.
- Kind: structural port with mapping choices; revision: intentional change (human)
- Approved by human: no for (a)–(f) except where the 2026-10-29 rules supersede them; the 2026-10-29 rules incl. the second round: yes (human 2026-10-29)

### #76 Sound effects are on by default — 2026-10-29

- Old (legacy `useSound`): `sfxEnabled = localStorage.sfxEnabled === "true"`, so without a stored value SFX were off until the player turned them on.
- New (human): on by default; only an explicitly stored `drasil.sfxEnabled = "false"` (the switch turned off) mutes. A blocked storage counts as on.
- Kind: intentional change (human)
- Approved by human: yes (human 2026-10-29)

### #77 Choose mode in the card-list dialogs (multi-select batch actions) — 2026-10-29

- Old (legacy): the trash and stack dialogs offered only the per-card menu, moves included; several cards had to be moved one at a time.
- New (human feature request and follow-ups 2026-10-29): both dialogs (trash, stack) have a phone-gallery choose mode. "Move cards…" in the header turns taps into selection toggles with numbered badges ("Cancel" leaves, Select All / None beside it); a footer bar shows each target as a short word before its icon (trash: Hand / BA / Deck ↑ / Deck ↓ / SS ↑ / SS ↓; stack: Hand / Deck ↑ / Deck ↓ / SS ↑ / SS ↓ / Trash — the stack bar's batch "Flip" was removed again on 2026-11-03 (human): flipping is a single-card action only, through the dialog's per-card "Flip Card"; full accessible names "To Deck Top", "To Security Bottom", …). One action (`moveCards`; `flipCards` until 2026-11-03) applies to every selected card, logs one grouped line, plays one sound, then the dialog closes. Security targets are face down like every other security move. Selection order decides placement: the first selected card ends highest in the moved block (onto a deck / security / trash top it is placed last); "BA" makes one new stack per card. Escape and "Cancel" leave choose mode before Escape closes the dialog. The per-card menus inside these dialogs are exactly: stack dialog (every card: top, under, linked) Activate Effect, Target Card, Flip Card; trash dialog Activate Effect, Target Card. No moves (choose mode), no Attack… / Use effect on…, no modifiers / suspend / training there. "Target Card" is restored for these dialogs only (#71 revision). Board menus outside the dialogs are unchanged. No long-press gesture for choose mode (a long press keeps its previous meaning), no Ctrl / Shift selection.
- Kind: new feature (human)
- Approved by human: yes (human 2026-10-29)

### #78 Battle-area "Set Modifiers…" for all Digimon at once — 2026-10-30

- Old (legacy): modifiers were set per card only (card menu → "Set Modifiers"); there was no battle-area-wide modifier action.
- New (human feature request 2026-10-30): the own battle-area background menu (right-click / long-press on empty battle space) has "Set Modifiers…" below "Place Token", disabled while no card is eligible. It opens the dialog "Modifiers for all digimon in Battle Area" with only the DP and security-attack steppers (same controls as the single-card dialog) and the three markers (sick / stunned, taunted, immune) as Leave / Mark / Unmark choices (default Leave). Saving sends one `modifyBattleArea` (ADR-058): the DP and security-attack values are **added** to each eligible card's own modifiers (+1000 to all; negative values subtract), markers are set / removed / left; keyword tags and colours stay. Eligible = the face-up top card of every own battle-area stack whose card has the single-card "Set Modifiers…" entry (`hasModifierMenu`: Digimon and Digimon/Option types, plus the tamers with DP of legacy `numbersWithModifiers`). Digivolution sources, linked cards, face-down tops, plain tamers, options and the breeding area are untouched. All or nothing, one grouped log line ("A, B, C at Battle Area ➟ DP +2000, Security Attack +1, Mark Sick 💫, Unmark Taunt 💢"), one modify-card sound. Below it, "Clear Modifiers" (human 2026-10-30, follow-up) applies the single-card "Clear Modifiers" reset (everything back to the defaults: DP 0, security attack 0, no keyword tags or markers, the printed colours) to every eligible card whose modifiers differ from those defaults, in one `clearBattleAreaModifiers` (one log line "A, B at Battle Area ➟ Clear Modifiers", one modify-card sound, no confirmation like the single-card clear); disabled while no eligible card has a modifier.
- Kind: addition (new feature, human)
- Approved by human: yes (human 2026-10-30)

### #79 Modifier dialog hides keyword tags the card already shows by itself — 2026-10-30

- Old (legacy): the "Set Modifiers" keyword list offered every battle keyword not yet stored as a modifier, including keywords the card already displayed automatically from its effect text.
- New (human 2026-10-30): the single-card dialog's "Add Keyword Tag" list leaves out the keywords the board renders by itself on that card — exactly `detectStackKeywords` (the same function the top-card badges use: standalone ＜…＞ keyword lines of the top card's main effect plus the inherited effects of the face-up cards under it; Digimon types only; nothing for a face-down top or a card under the top). Matching is by exact label, so abbreviated legacy list entries ("Arm. Purge", "Mat. Save", "Retal. ×2", "Alliance ×2") are still offered when the card text spells the keyword out. A tag already stored as a manual modifier stays listed under the active keywords and stays removable (it is stored state; hiding it would leave an invisible tag that resurfaces when the automatic source disappears).
- Kind: changed behaviour (human request)
- Approved by human: yes (human 2026-10-30)

### #80 Card menus: move destinations under one "Move to…" submenu — 2026-11-03

- Old (legacy contexify menus): every move destination ("To Hand", "To Battle Area", "To Deck Top / Bottom", "To Trash", "To Security Top / Bottom", "To Security Top (face down)") was its own row on the first menu level of the card menus.
- New (human request 2026-11-03): the board card menus (hand card, field / breeding card, linked card, revealed card, security card) show one "Move to…" row in the place of the first destination; it opens a submenu with exactly the destinations offered before for that card (same eligibility, order, labels, icons, separators, actions). Every other row (Reveal, Activate Effect, Show Card, Attack…, Use effect on…, Stun, modifiers, Training, Flip Card, Show Stack) stays on the first level in its order. Desktop: a side flyout beside the pane (hover with a short intent delay, click, Enter or ArrowRight; ArrowLeft / Escape back to the first level), placed right of the pane or left of it when there is no room, never over the parent pane (one glass layer per pixel), clamped into the viewport. Touch (long press) and compact viewports: the pane drills down into the destinations under a "Back" row; without room for a flyout on either side the desktop menu drills down too. Choosing a destination closes the whole menu. The security card's "Reveal" (moves the card into the reveal zone) stays on the first level as its own action; the deck pile menu's "Top Card to Trash / Security" are pile actions and stay as they are. The card-list dialogs' choose-mode bar is unchanged.
- Revision (human 2026-11-03, follow-up): every "Move to…" submenu offers the full destination list of the choose-mode bar, from one shared definition (`MOVE_DESTINATIONS` in `menus/menuEntries.tsx`, used by both `moveEntries` and `batchMoveEntries`): To Hand, To Battle Area, To Deck Top, To Deck Bottom, To Security Top, To Security Bottom, To Trash (this order, the bar's labels and icons; separators Hand + BA | Deck | Security | Trash). Omitted only where the move would be a no-op on the card's own place: "To Hand" for a hand card; "To Battle Area" for the only card of a battle-area stack (it already is its own stack; a digivolution source, a top card over sources, a breeding card and a linked card keep it). The security card keeps "To Security Top / Bottom" (reorder moves). Per menu: hand = BA, Deck Top, Deck Bottom, SS Top, SS Bottom, Trash (new: BA, SS Bottom); field / breeding = Hand, BA (not for a lone battle-area card), Deck Top, Deck Bottom, SS Top, SS Bottom, Trash (new: BA, SS Top, SS Bottom); linked = all seven (new: BA, SS Top, SS Bottom); revealed = all seven (new: SS Top, SS Bottom); security card = all seven (none new, reordered: Deck moved before Security, Trash last). Each row is still one single-card action (`moveCard`, `detachLinked` for a linked card — same log line and sound as before; a field card moves only itself, a lone card with linked cards follows #65); security destinations are face down (`faceUp: false`, as before for the hand's security move and the security card's reorders, and as in the bar), every other destination leaves the face to the reducer (as before). The hand card's former "To Security Top (face down)" (shield icon) is now "To Security Top" (arrow-up icon), same action. Drag and drop is unchanged.
- Kind: UI change (human request)
- Approved by human: yes (human 2026-11-03)

### #81 Home page: two columns with a clear-glass menu and the Discord server widget — 2026-11-03

- Old (legacy / previous rebuild state): the home page showed the menu entries (Decks, Test, Lobby) as tall glass tiles in a row (three columns from `md`, stacked below), with the Lightswind lift-and-scale hover.
- New (human request 2026-11-03): two columns from `md` up. Left: the same entries, same order and links, as thin clear-glass rows (`GlassRow`: more transparent `--glass-gradient-clear`, stronger blur `--glass-blur-strong`, `rounded-md`), icon + label left-aligned; hover and keyboard focus make the row glow (border to `--glass-border-glow`, inner + outer `--glass-glow` shadow, 200 ms, no transition under `prefers-reduced-motion`), nothing moves or scales. Between the columns a 1 px white vertical divider fading to transparent at top and bottom. Right: the Discord server widget iframe (`discord.com/widget?id=1150647855426568224&theme=dark`, 350 × 500, same sandbox, not glass, on no glass pane). Below `md`: menu, a horizontal divider fading left / right, then the widget capped at the content width.
- Kind: UI change (human request)
- Approved by human: yes (human 2026-11-03)

### #82 Game lobby: `/game` with Play | Watch, presence list removed, Quick Play card — 2026-11-04

- Old (legacy `Lobby.tsx` / previous rebuild state): one lobby page (`/lobby` in the rebuild) with the online user count and the list of online players; the legacy lobby also held the global chat, custom rooms with passwords, invites and a text "Quick Play 👤n" button (orange "Finding Opponent..." while queued) that was blocked only for an incomplete deck (`NOT_FULL`): a deck violating the ban / restriction list could still queue for Quick Play (restrictions applied only to custom rooms with "restrictions applied"). The active deck was a global account setting chosen in a native select.
- New (human 2026-11-04): the page is `/game` (`/lobby` redirects), titled "Game", home entry "Game" (gamepad icon). The page bar has a Play | Watch tab switch (`/game` = Play, `/game?view=watch` = Watch, "Coming soon" for now). The online players list and the online count are gone from the UI (presence connection and store stay); the user's own presence status (dot + Connecting / Online / Reconnecting / Offline, label hidden below `sm`) sits in the app header next to the sound / bell / logout buttons. Play view: deck select (own decks, then starter decks; incomplete decks disabled) with the selected deck's read-only `/decks` panel below it, and a "Quick Play" card with a format choice — **Standard** (only a complete deck that keeps the ban / restriction list, `deckReadiness === 'ready'`; legacy also let restricted decks queue) or **Starter Deck only** (new: only one of the starter decks) — and an icon-only start / stop button (spinner ring and "Searching for players…" while searching; deck and format locked). Last format and deck are remembered per user in `localStorage`. Leaving the page cancels a search. No user count in the queue button, no custom rooms, invites or lobby chat (not part of this step).
- Kind: UI change + changed behaviour (human request)
- Approved by human: yes (human 2026-11-04)

### #83 Quick Play matchmaking and online games — 2026-11-04

- Old (legacy `Lobby.tsx` / `GameWebSocket.java`, from the slice summarised in #82): Quick Play over a raw text socket (`/quickPlay`, `[QUICK_PLAY_QUEUED]`, `[USER_COUNT_QUICK_PLAY]:n` in the button, `[COMPUTE_GAME]:<gameId>` → countdown → game page after 3150 ms); restricted decks could queue; game rooms were joined by the two players.
- New, human-requested (approved: yes, human 2026-11-04): Standard needs a ban-list-legal complete deck, "Starter Deck only" a starter deck — now also enforced by the server on the server-loaded deck; the match shows a blocking full-screen overlay with the countdown Lottie + countdown sound for 3150 ms, then `/game/<id>`; seat vs. watcher decided by the matched players' ids (anyone else watches).
- New, decided in the build — **approved: yes (human 2026-11-04)**, with the changes noted in 6 and 7:
  1. Same user queuing twice (second tab): the newer connection replaces the older one; the old tab returns to idle with "The search continues in another tab."
  2. While the server has not yet acknowledged the join the button is disabled and the status reads "Joining the queue…"; failures show a message (deck not eligible / not found / card data loading / session ended / no connection).
  3. Queue count: shown as a small "👤 n" line under "Searching for players…" (legacy: in the button text).
  4. ~~Mulligan in a two-player game: the dialog closes as soon as the own decision dealt the security, no waiting text.~~ **Resolved per human 2026-11-04 (approved: yes):** after the own Keep / Mulligan the dialog stays open, the buttons replaced by "Waiting for opponent…", until both seats decided; if the opponent decided first, the own decision closes it at once. The "decided" status is the room's per-seat `mulliganDecided` flag in `info` (server-authoritative, restored on reload / reconnect); the game starts (boot stage GAME_IN_PROGRESS) only after both decisions, as before. Spectators: no dialog; `/test` unchanged (closes after the own decision). ~~Still: the opponent's "Keep" is not in the own log (it sends no action; the own "Mulligan ❌" line stays client-side as before).~~ **Changed per human 2026-11-05:** a seat's "Keep" ("Mulligan ❌") line is made by the room and broadcast to everyone (both seats and spectators, live as `GAME_LOG` and in the snapshot history), exactly once; the deciding client no longer adds it locally. `/test` unchanged.
  5. Spectators: read-only (no menus, drags, chat input — "Spectators cannot chat"); they see seat 0 at the bottom with that seat's hand face down (only cards shown to the opponent are visible) and seat 0's avatar in the own badge; no mulligan dialog. The page bar shows "Spectating".
  6. Online page bar: "<bottom> vs <top>", "Reconnecting…" while the socket is re-established, "Opponent disconnected" while the other seat is gone; unknown / ended games and lost connections show a message with "Back to the game lobby". ~~The log starts empty after a reload / reconnect / late join (snapshots carry no history).~~ **Changed per human 2026-11-04:** log and chat are restored on reload / reconnect / late join — the room keeps both for its lifetime (in memory, newest 1000 log lines / 200 chat messages) and sends them with every snapshot; spectators get the same history (they read the chat live as well). The "Mulligan ❌" (Keep) line is part of that shared history for everyone (human 2026-11-05, see 4).
  7. ~~A dropped seat can reconnect for 90 s; a game ends (room closed) once both seats were gone for 90 s.~~ **Changed per human 2026-11-04:** a dropped seat can reconnect for 120 s; a game ends (room closed) once both seats were gone for 120 s.
  8. ~~Opponent cards keep the default sleeves.~~ **Resolved per human 2026-11-04 (approved: yes):** each seat's deck and egg-deck sleeves come from that seat's server-loaded deck (own deck: the `decks` row; starter: `STARTER_DECKS`) and travel in the room's seat info (`mainSleeveId` / `eggSleeveId`, not in `GameState`); every client shows the bottom seat's sleeves on the own side and the top seat's on the opponent side (spectators: seat 0 bottom, seat 1 top). `/test` keeps the default sleeves for the empty solo opponent.
- Kind: new behaviour (human request) + build decisions
- Approved by human: yes (human 2026-11-04; reconnect window 120 s, log / chat restored on reload / late join)

### #84 Rock-paper-scissors decides the starting player (online games) — 2026-11-04

- Old (legacy GameRoom boot / previous rebuild state): the starting player was picked at random when the game started (`setStartingPlayer`, boot stage SHOW_STARTING_PLAYER), right before the starting hands and the mulligan.
- New (human request 2026-11-04): online games open with a rock-paper-scissors stage before the board and the mulligan; each player locks one move (no take-back), the moves stay hidden until both locked in, then the own move slides to the centre and the opponent's dummy turns into its move mirrored vertically; the winner starts, then board + mulligan as before. Spectators watch both dummies and the reveal. `/test` (solo) is unchanged (still a random starting player). Seat order stays random.
- New, decided in the build (orchestrator) — **approved: yes (human 2026-11-04)**: a tie shows the reveal ("Draw — again"), then both players pick again (round counter shown), as often as needed.
- Kind: changed behaviour (human request) + build decision
- Approved by human: yes (rock-paper-scissors; tie handling confirmed 2026-11-04)

### #85 Security stack closes up with a slide — 2026-11-05

- Old (legacy not consulted; rebuild before): when the top security card left (reveal or any move), the remaining cards jumped to their new places.
- New (human request 2026-11-05): the remaining cards slide from their old to their new places (150 ms hold, 500 ms ease-out), own and mirrored opponent side, for every client from the applied action stream; never from a snapshot; none under reduced motion. Applies to every removal of exactly the top security card (reveal, move to hand / trash / elsewhere).
- Kind: new behaviour (visual, human request)
- Approved by human: yes (human request 2026-11-05)

### #86 Deck and trash swapped on the board — 2026-11-05

- Old (rebuild before, after the human's sketch 2026-10-25): bottom row egg | hand | trash | deck | avatar; compact: trash | deck below the security.
- New (human request 2026-11-05): egg | hand | deck | trash | avatar; compact: deck | trash (trash at the outer edge); the opponent half mirrored as before.
- Revision (human 2026-11-05, second request): desktop bottom row egg | deck | hand | trash | avatar (deck left of the hand, symmetrical to the trash). The hand runs right → left on screen (the hand array, its indices, the reducer and the log are unchanged; only `flex-row-reverse` mirrors the row): a drawn card (appended) appears at the left end next to the deck and the draw flight lands there; the newest card lies on top and stays fully visible, every other card slides under its left neighbour, and every card lying over a neighbour shows the 1 px under edge on its right (overlap) side; drag-insert by pointer maps to the same hand-array index (own and opponent hand, also on the compact arch). Compact landscape: right column security over the trash alone, the trash card as wide as the turned security cards (7:10), the trash out of the grid flow and moved down to the board edge (own: bottom, opponent: top) so the security takes the freed height; left column breeding over egg deck | deck side by side, as small as before (both half-width piles), each count a plain centred number above its pile (no badge), with 20 px of free space below them that belongs to that pile's bottom drop zone (drop there = bottom of that deck). The avatars leave the grid: in the table plane just right of the field (the right side column, like the phase button), own top edge on the trash's top edge, the opponent's mirrored through the middle line (bottom edge on their trash's bottom edge). Below 400 px viewport height the cards are one step smaller (57×80 instead of 61×85).
- Revision 3 (human 2026-11-06), desktop only (outside compact): the sides swap — upper row security | battle | breeding (phase button on top of the breeding column, now right), bottom row avatar | trash | hand | deck | egg deck; the opponent half mirrored vertically as before (top row avatar | trash | hand | deck | egg deck). The avatar sprites are flipped horizontally (image only; outside compact). The desktop hand runs left → right again (the original direction: the newest card rightmost next to the deck, on top; every other card under its right neighbour; the under edge on each upper card's left side; drag insert counts the cards left of the pointer). Compact keeps everything from the revision above (hand right → left, newest card next to the deck on the left, edge on the right side). Zone panes get their own tone instead of the blue inset shine — an edge, a stronger inset shine and a soft outer glow (static box-shadows, tokens in `tokens.css`), both seats, every layout: trash neon amethyst, deck + egg deck frozen white with a baby-blue glow, own security cornflowerblue, opponent security soft rose, breeding the same frozen glow as the decks (human 2026-11-06); the battle area and other panes unchanged.
- Kind: layout change (human request)
- Approved by human: yes (human requests 2026-11-05, 2026-11-06)

### #87 Draw and hatch flights — 2026-11-05

- Old (legacy not consulted; rebuild before): a drawn card appeared in the hand, a hatched egg in the breeding area, without motion.
- New (human request 2026-11-05): a drawn card slides from the deck into the hand (batches staggered 90 ms) and flips sleeve → face only where it is face up for the viewer (the drawer; the opponent and spectators see the sleeve slide); a hatched egg slides up from the egg deck into the breeding area and flips face up for everyone. From the applied action stream (actor on the echo), never from a snapshot, none under reduced motion; sounds unchanged.
- Kind: new behaviour (visual, human request)
- Approved by human: yes (human request 2026-11-05)

### #88 Egg-deck click hatches only into an empty breeding area — 2026-11-05

- Old (legacy not consulted; rebuild before): clicking the egg deck always hatched its top card into the breeding area, also onto an occupied one.
- New (human request 2026-11-05): the click works only while the breeding area is empty (otherwise the egg deck is disabled: no action, not-allowed cursor). A UI guard only: dragging cards there and the `hatch` action in the reducer stay unrestricted (manual simulator). There is no "Hatch" menu entry.
- Kind: changed behaviour (human request)
- Approved by human: yes (human request 2026-11-05)

### #89 Opponent placements use the own place-card sound — 2026-11-05

- Old: the opponent's placements (field, breeding, reveal area, tokens, linked cards, hatch) played `opponent-place-card` (quieter, 100 ms delay), as the legacy receiver did.
- New (human request 2026-11-05): they play the same `place-card` sound as own placements. `opponent-place-card` stays in the sound registry but is no longer used.
- Kind: changed behaviour (human request)
- Approved by human: yes (human request 2026-11-05)

### #90 "Show Stack" on hand and security — 2026-11-05

- Old (legacy not consulted; rebuild before): "Show Stack" existed only on field cards (battle / breeding stack); the hand and the security had no list view from their menus (security only "Look at stack", face up in place).
- New (human request 2026-11-05): own hand cards, own security cards and the own security pile offer "Show Stack": the zone in the card-list dialog (hand newest first, security top first) with the stack dialog's card menu and choose mode. Visibility as on the board: hand faces for the owner; security face down unless the card is face up or "Look at stack" is on. Opponent piles and spectators still have no menus.
- Kind: new behaviour (human request)
- Approved by human: yes (human request 2026-11-05)

### #91 Unread chat indicator — 2026-11-05

- Old (legacy not consulted; rebuild before): the chat icon looked the same whether or not new messages had arrived.
- New (human request 2026-11-05): while a chat message from someone else has not been seen, the chat icon (log / chat pull tab; compact: the chat drawer handle) is neon dodgerblue (#1e90ff) with a glow and blinks (opacity) until the chat is visible; reduced motion: steady glow. Visible = the log / chat column open (always above Full HD, so never unread there) or the compact chat drawer open; new messages arriving while visible are read at once. Own messages never count and mark what came before as read; spectators count every message. Client-only read mark (`drasil.chatSeen` in localStorage, newest seen server time per game id, newest 20 games); the room's chat history from the snapshot shows what arrived while away. No backend change.
- Kind: new behaviour (human request)
- Approved by human: yes (human request 2026-11-05)

### #92 Opponent cards inspectable and targetable; Target Card back on own board cards — 2026-11-05

- Old (legacy not consulted; rebuild before): opponent cards had no hover/click inspect, no menu and no click; the opponent trash could not be opened; "Target Card" only in the card-list dialogs (#77), not in the board menus.
- New (human request 2026-11-05): every face-up opponent card (field stacks incl. linked, breeding, reveal, face-up security, trash top and the opened trash) fills the details panel on hover / click like an own card (hoverStore bridge looks up both seats); face-down opponent cards show nothing and carry no card id in the DOM. Every opponent card, face down too (hand, security), has a context menu with "Target Card" only (targeting reveals nothing; the log names it only while face up). A left-click on the opponent trash opens it read-only (inspect, per-card "Target Card", no choose mode); its right-click offers "Open Trash". Own hand / field / breeding / linked / reveal cards and own security cards visible to their owner (face up or "Look at stack") have "Target Card" again (hand: after Activate Effect). The target glow now also shows on opponent stacks and the opponent trash pile, and a targeted hand / security / reveal card (either seat) and a targeted card in an open card-list dialog get a per-card glow on the card image itself (`data-card-target`, set outside React by `effectBeams.ts`): a 3 px red frame inside the image box (never clipped by the zone, painted over sleeve or face alike), the image and its wrapper lifted over overlapping neighbours (also an under security card), plus the pulsing outer glow; a face-down card glows on its sleeve, nothing revealed. Opponent card images take pointers also in the compact click-through hand strip. Opponent deck / egg deck: no menu (human 2026-11-05). Spectators inspect but get no menus. Server: unchanged — `addHighlight` is only checked for `seat` = acting seat; the target card may belong to either seat (backend test added).
- Kind: new behaviour (human request); reverses #77's "board menus keep Target Card removed"
- Approved by human: yes (human request 2026-11-05)

### #93 Mobile glass on landscape phones, side columns sized by the card width — 2026-11-05

- Old (rebuild before; legacy not consulted): blur 0 / translucent glass tints only below 768 px wide (landscape phones such as 844×390 had blur); card details column `min(22rem, 24vw)`, log / chat `min(14.5rem, 16vw)` (above Full HD as wide as the details).
- New (human request 2026-11-05): (1) the economic glass (blur 0, translucent tint) applies only on real mobile devices, at `(pointer: coarse) and (max-width: 767px), (pointer: coarse) and (max-height: 599px)` — every phone view incl. landscape; narrow or short desktop windows with a mouse keep the full glass (previously they lost blur below 768 px wide) (ADR-009 revision). (2) side columns fixed at card details 3.75 × and log / chat 2.5 × the active card width at every column breakpoint, also above Full HD (ADR-046 revision 4).
- Kind: changed behaviour (human request)
- Approved by human: yes (human request 2026-11-05)

### #94 Rotate screen below 600 px width — 2026-11-05

- Old (rebuild before, human 2026-10-25): the rotate screen replaced the board only at `(min-height: 600px) and (max-width: 549px)`; 550–599 px wide windows and low viewports narrower than 600 px showed a board.
- New (human request 2026-11-05): every viewport narrower than 600 px shows the rotate screen instead of the board, regardless of touch or pointer, but only from 600 px height (`(min-height: 600px) and (max-width: 599px)`; below 600 px height the compact board stays, which otherwise breaks — human correction 2026-11-05); 600 px and wider show the board. The RPS stage of online games still comes first (ADR-061), then the rotate screen.
- Kind: changed behaviour (human request)
- Approved by human: yes (human request 2026-11-05)

### #95 Digi-Eggs only into the egg deck, other cards only into the deck — 2026-11-06

- Old (rebuild before; legacy not consulted): any card could be dragged onto the deck or the egg deck (top / bottom / compact bottom space) and any card's "Move to…" and the choose-mode bar offered Deck Top / Bottom; there was no "To Egg Deck" destination at all.
- New (human request 2026-11-06): for the own player's moves (/test and online) a Digi-Egg (`cardType === 'Digi-Egg'`) never goes into the deck and every other card (tokens included) never into the egg deck. Drag & drop: the wrong deck pile's top and bottom zones show no drop hint (not even the red "no" hint) and a drop there does nothing (the card returns); dragged stacks are rejected by both deck piles as before. Card menus ("Move to…" of hand / field / breeding / linked / reveal / security cards): an egg gets "To Egg Deck Top / Bottom" in the place of "To Deck Top / Bottom", every other card only the deck pair (hidden, like the other unavailable destinations). Card-list dialogs' choose mode (trash, stack, hand / security Show Stack): the bar has both pairs (Deck ↑/↓, Egg ↑/↓); a pile move takes only the selected cards that fit and skips the others silently; a pile no selected card fits is disabled, its reason as the tooltip. Unknown card ids never block. UI-only rule (shared pure helper `canPlaceInPile`): the reducer accepts every move and the server does not validate (manual simulator). Shuffle / draw / hatch / mulligan / training / deck-top actions unchanged. The choose-mode bar's buttons are slightly tighter below 640 px so the 8–9 buttons stay one row.
- Kind: new behaviour (human request)
- Approved by human: yes (human request 2026-11-06)

### #96 Phase button below the opponent breeding column, UNSUSPEND ALL in its place — 2026-11-06

- Old (rebuild before; legacy not consulted): outside compact the phase button sat on top of the own breeding column (human 2026-10-25); UNSUSPEND ALL was a blue glass button in the control row after the memory bar, mounted only while shown (the row changed when it appeared).
- New (human request 2026-11-06): outside compact the phase button (same behaviour, test id, states and colours) sits at the bottom of the opponent's breeding column, the side facing the middle line. In its old place on top of the own breeding column sits UNSUSPEND ALL, the phase button's box exactly (height, width, radius, border, font) in a mint tone (`--unsuspend-border` / `--unsuspend-glow` / `--unsuspend-tint`, tokens.css). It is shown on my turn in UNSUSPEND while any own battle / breeding stack is suspended (the legacy gate `anySuspended`, sick stacks included; never for spectators; online from the relayed state, so only on the client of the seat whose phase it is); otherwise an invisible `aria-hidden` placeholder of the same box keeps every zone in place. The click sends the same `unsuspendAll` action (same sound, same automatic next phase). The control row holds only the memory bar. Compact landscape is unchanged (the phase button is already at the middle line in the right side column, the glass UNSUSPEND ALL above it).
- Kind: layout change (human request)
- Approved by human: yes (human request 2026-11-06)

### #97 Linking: every card with a link effect — 2026-11-06

- Old (rebuild before, divergence #-less assumption of the human): only appmon stages (`Stnd./Appmon`, `Sup./Appmon`, `Ult./Appmon`) could be attached sideways to a stack (`attachLinked`, the right-edge link drop zone).
- New (human correction 2026-11-06, the earlier restriction rested on a wrong assumption): every card whose catalog entry has a non-empty `linkEffect` can be linked (`isLinkableCard` in shared, used by the reducer and the drop hint); cards without a link effect are rejected (`not-linkable`).
- Kind: changed behaviour (human request)
- Approved by human: yes (human request 2026-11-06)

### #98 Card details: inherited effects of the digivolution sources and linked cards — 2026-11-06

- Old (`legacy/frontend/src/components/Card.tsx` `topCardInfo` / `topCardInfoLink` / `handleHover` / `handleClick` / `handleStopHover`, `cardDetails/CardDetails.tsx`, `EffectCard.tsx`): the "DIGIVOLUTION CARDS" and "LINKED CARDS" boxes show the hovered / clicked stack top's face-up sources and linked cards; both lists are store values set by those events. Quirks: (a) leaving a hover while the selected card is not a stack top but its location still has face-up cards with an inherited effect (other than its last card) left the lists unchanged, so the last hovered stack's lists showed with the selected card; (b) the lists were taken at the event and not refreshed when the stack changed while shown; (c) tamer slots `Digi17..21` never listed sources; (d) the stop-hover was skipped while dragging; (e) the `DetailsView.INHERIT_OR_LINK` setting could hide everything but the inherited / linked boxes.
- New: (a) fixed: the details derive the lists from the shown card's uid (hovered, else selected), so leaving a hover always shows the selected card's own lists (its stack's when it is a top, otherwise none); (b) fixed: the lists are live, looked up in the per-stack cache by uid in the details panel / dialog (the details re-render when the inspected stack changes, cards never); (c) every battle-area stack lists its sources (no tamer row, #36); (d) leaving a hover also updates while dragging; (e) not ported (no such setting). A click on a non-top card shows none (old: unchanged, but its preceding hover had always set none). Hovering a stack card in the Show Stack dialog behaves like the board card (same uid). The source effects' activation link (`effectSourceCardId`) is not ported. (f) Face-down linked cards are skipped in the LINKED CARDS box (old: every linked card counted), so a face-down text never shows (human 2026-11-06).
- Kind: old bugs (a, b) — fixed with approval; (c) consequence of #36; (d, e) and the rest — deviations
- Approved by human: yes (human 2026-11-06: "fix what was broken before"; a and b fixed, f: face-down texts stay hidden, the rest stands)

### #99 Opponent stacks show the top-card displays — 2026-11-06

- Old (rebuild before; legacy not consulted — the old app very likely showed them): the opponent's battle-area and breeding stacks rendered only the cards (fan, suspension tilt, linked cards); no DP, security-attack modifier, keyword chips, level / ACE, "treated as" colours or SICK / TAUNT / IMMUNE overlays.
- New (human request 2026-11-06, a rebuild fix): the opponent's stacks show exactly the own top-card badges (`TopBadges`), computed from the opponent's PlayerState with the same `topCardInfo` (DP incl. link DP and `plusDp`, detected + modifier keywords, detected + modified security attacks, markers; breeding: level / ACE / detected keywords only, like the own). A face-down top shows nothing. Read-only (only the existing "Target Card" menu); upright on the vertically mirrored half; for seated players and spectators.
- Kind: rebuild fix (human request)
- Approved by human: yes (human request 2026-11-06)

### #100 Game end: finishing blow, surrender, end screen, rematch — 2026-11-07

- Old (rebuild before; legacy not consulted): "Attack…" was offered on any turn; an attack on the empty security only drew the arrow; there was no game result, no surrender, no end screen and no rematch (the `/test` page bar had "New game"; `rematch.mp3` was copied but unused).
- New (human request 2026-11-07, ADR-063): "Attack…" only during the own turn ("Use effect on…" unchanged). In attack targeting mode the opponent's empty security shows "GAME" (Pixel Digivolve, night blue, just the letters — no chip or box — with the attack targets' rose glow pulsing on their outline via text stroke + text shadow; follow-up 2026-11-07); attacking it sends the indicator plus `finishingBlow` ("attempts a finishing blow"); once the game has a result (e.g. the end screen was closed and the board explored further) the marker no longer shows and an attack on the empty security is a plain attack (no `finishingBlow`, no defender dialog, no `/test` auto-admission, the end screen does not reopen; the local relay drops a late `finishingBlow`, the shared reducer stays permissive) until a rematch clears the result (human 2026-11-07); the defender is asked "Your opponent is attempting a finishing blow. Admit defeat?" — No logs "objected finishing blow", Yes sets the result (the attacker wins). Surrender (page bar, confirmation) for seated players while the game runs. End screen over the board (75 % black): 64×64 avatars facing each other 280 px apart, inner edge to inner edge, in a row centred like the headline and buttons (viewer left, mirrored; spectators seat 0 left), a fireball (64 px high) across that 280 px gap from the winner's inner edge to the loser's, pixel explosion, loser darkened 50 % (`brightness(0.5)`), headline "You win!" / "Game Over" / "<name> wins", Leave (red) / Rematch? (x/2, aquamarine) / Close (neutral) 48 px apart, the colour on the button itself with the icons in the text colour (the finishing-blow dialog's No red / Yes green likewise; the page-bar buttons keep the accent on the icon); static from a snapshot, skipped with reduced motion; the board stays playable. Rematch? also in the page bars (in `/test` it replaces "New game"); both votes restart the room (after a result the loser starts without rock-paper-scissors, otherwise rock-paper-scissors again), `rematch.mp3` once per client; disabled while the opponent's seat is disconnected.
- Kind: new feature (human request)
- Approved by human: yes (human request 2026-11-07)

### #101 Game end details decided by the implementer — 2026-11-07

- Old: — (new feature, #100).
- New: (a) `/test` always starts with seat 0 on a rematch: the "loser starts" rule would make the empty solo seat 1 start after a win, and `/test` has no rock-paper-scissors for a running game; (b) `/test` Rematch? has no vote and no counter; a deck pick still restarts at once but silently, only Rematch? plays the sound; (c) the online vote is a toggle (a second click takes it back), only seated players vote, and only once rock-paper-scissors has decided (votes are kept while a seat is disconnected; the button is just disabled); (d) "Rematch" is logged by the relay-only `resetGame` action for the seat whose vote completed it (shown with that seat's You / Opp tag), not as a separate room-made line; (e) withdrawn (human follow-up 2026-11-07): the "GAME" marker no longer sits on a pale chip — it is just the text, its legibility comes from the rose outline glow (#100); (f) Surrender asks "Do you want to give up this game?" (wording by the human 2026-11-07) with Cancel / Surrender; (g) the reducer does not block a second `admitDefeat` / `surrender` (the last one wins; the UI hides both once a result exists); (h) closed (human 2026-11-07): the solo opponent now starts without security (#60 revision), so the finishing blow is reachable by hand in `/test`.
- Kind: implementer decisions (new feature)
- Approved by human: yes (human 2026-11-07; (e) withdrawn, (h) resolved by the #60 revision)

### #102 Board avatars: at most 128 px, centred, with the player's name — 2026-11-07

- Old (rebuild before; legacy not consulted): the board avatars (own: below the security column; opponent: mirrored above; compact: a small cell in the right side column beside the trash) filled their cell edge to edge and showed no name.
- New (human request 2026-11-07): the display name is written in the page bar's matchup font (`PLAYER_NAME_FONT`, shared with "A vs B", 14 px) and truncated with an ellipsis. Outside compact (human revision 2026-11-07) the cell is a flex column with the name in the normal flow at its end — the opponent's first (top), the own last (bottom) — and the avatar area takes the rest; the sprite is a square of at most 128 px centred in that remaining area (between the name and the opposite edge), smaller areas keep it smaller. Online the names come from the room's seat info (spectators see both seats, seat 0 at the bottom); in `/test` the own display name and "Opponent" for the solo opponent. Compact: the sprite keeps its size and the name leaves the flow (it never moves the sprite) and runs sideways (vertical text) in the right side column next to the avatar, along the trash — own downwards from the avatar's bottom edge (the avatar is top-aligned with the trash), opponent mirrored, upwards from the avatar's top edge (rotated 180°, bottom-aligned with their trash) — at most as long as the trash minus the avatar.
- Implementer decisions: (a) withdrawn (human 2026-11-07: the name sits in the flow, no 14 px reserve); (b) compact: the sprite keeps today's size (it fills its small cell, `object-contain`; the cells are about 26–31 px); the name (14 px like the page bar) is centred on the avatar's column, reading top→bottom (own) / bottom→top (opponent), 2 px from the avatar; (c) the opponent's name shows only while a game runs (no placeholder name before); (d) the compact avatar cell no longer clips (`overflow: visible`), so the name can sit outside it.
- Kind: new feature (human request)
- Note: at 14 px the compact opponent's name has only about 38 px of column above its avatar (667×375), so "Opponent" truncates to "Oppon…"; the own side has about 50 px.
- Approved by human: yes for what was specified (human request and revision 2026-11-07); implementer decisions (b)–(d) and the compact name truncation approved too (human 2026-11-07)

### #103 Win counters, Discord avatar option, profile card — 2026-11-07

- Old (rebuild before; legacy not consulted): no win counters shown; the profile card had a visible "Display name" label above the input; only sprite avatars.
- New (human request 2026-11-07, ADR-064 revision, ADR-065): wins per format plus games played on `users`; the profile card drops the "Display name" label (accessible name kept via `aria-label`), the input's top edge meets the avatar's, and the bottom line, aligned with the avatar's bottom edge, reads `Wins: {standard} - Standard` and `{starter} - Starter Deck Pairs` (two spans with a wide gap). A "Use Discord avatar" checkbox above the avatar selection: locked (disabled, "Unlocks at 100 wins") below 100 wins unless an admin (`ADMIN_DISCORD_IDS`); checked, the avatar accordion is disabled and the profile preview shows the Discord avatar; on the game board and the end screen a seat with the option shows its Discord avatar round with a 5 px glass ring, not mirrored, in the sprite's place.
- Implementer decisions: (a) a locked `PATCH useDiscordAvatar: true` answers 400 `discord_avatar_locked` (the route's style), a non-boolean 400 `invalid_discord_avatar`; (b) `useDiscordAvatar` in `MeUser` and the seat URL are the effective value (stored flag AND still unlocked), so an admin removed from `ADMIN_DISCORD_IDS` below 100 wins falls back to the sprite; (c) the disabled accordion collapses (and reopens to its earlier state when re-enabled), header dimmed to 50 %; the checkbox is also disabled while its save is pending; (d) the Discord avatar's `alt` is the player's name, also for the opponent (the opponent sprite keeps `alt=""`); (e) compact board: the round avatar is the largest circle in the cell (`min(100cqw, 100cqh)`), where the sprite fills the cell with `object-contain`; (f) revised (human 2026-11-07): the profile preview is round with the same 5 px glass ring (`GLASS_RING`, now `atoms/avatarRing.ts`) as the board and end screen; revised again (human 2026-11-07): with the option on, the app header's 36 px avatar shows the Discord avatar too, round without the ring (the only other avatar rendering found; presence and the page bars carry no avatars, other users outside the game have no URL); (g) on phones (< 640 px) the profile card stacks as before and the wins line wraps between its two parts; (h) no PWA runtime caching for `cdn.discordapp.com` (the images go to the network; no CSP exists that could block them); (i) `recordResult` counts `gamesPlayed` once per user id, so a game against oneself (not possible through the queue) would count one game.
- Kind: new feature (human request)
- Approved by human: yes (human 2026-11-07), including (a)–(e) and (g)–(i), the 400 block of a direct backend attempt and the 5 px ring in compact; (f) revised to "ring in the profile too"

### #104 Starter Quick Play: deck-pick stage with fixed matchups — 2026-11-07

- Old (rebuild before; legacy not consulted): "Starter Deck only" searched with a starter deck picked in the lobby; the game started with rock-paper-scissors.
- New (human request 2026-11-07, ADR-066): Starter searches carry no deck; in the game room both players pick from a random fixed matchup (eight pairs), see the opponent's current pick live ("OPP"), lock with Ready, may reroll the matchup once per stage (both votes); the same deck → random assignment with the coin-flip sound and a 2.5 s hold; then rock-paper-scissors; a rematch keeps the decks; spectators read-only. Standard unchanged.
- Implementer decisions: (a) a Starter queue join ignores a sent `deckKey` instead of rejecting it, and the card-data 503 check now runs before the deck-key check (a Standard join with a bad key while cards are not loaded answers 503 instead of 400); (b) the lobby keeps the deck block (it serves Standard) and shows "Decks are picked in the game" in the Quick Play status area for Starter; the "Pick a starter deck" hint is gone; (c) no "OPP" tag exists in the chat (it labels the sender "Opponent" in bold upper-case pink, 10 px): the tag reuses that style (bold, upper case, `text-pink-300`, 10 px) on a small dark pill with the text "Opp" (shown "OPP"); a lock icon follows the tag once that seat is ready; (d) before the room confirms, nothing is lit (no prediction); before any choice both cards are dimmed (neither is "chosen by me"); (e) the glow colour is the deck's most frequent card colour (stripe order on ties) as a pastel token (`--deck-glow-<colour>` in tokens.css); unknown colours fall back to `--glass-glow`; (f) the stats come from the client's card index (`deckStatistics`, cached per index) instead of `/api/decks/starters`; (g) dropped (human 2026-11-07): no status line under the headline; the cards, the OPP tag and the buttons carry the state; (h) Ready shows "Locked" once locked; after the one reroll the button reads "Rerolled" and stays disabled; rerolling stays possible while only one seat is ready (it resets that ready flag); (i) spectators: no dimming, the seat names as tags (bottom seat sky, top seat pink); (j) seat info before the resolution: `deckName ''`, sleeves `default`; (k) layout: side by side from 640 px width and in compact landscape (VS between), stacked below 640 px in portrait; (l) the forced hold is a relay timer (not tied to the component), so it survives re-renders; reduced motion keeps the hold (only the CSS transitions are dropped).
- Revision (human 2026-11-07): the deck cards get hover / press / focus styles (pointer devices only: a dimmed card brightens to 0.97, the logged-in one to 1.06, a 3 px lift and, on a card that is not logged in, a faint glow `--deck-hover-glow`; press: scale 0.98; keyboard: the sky focus ring on the card button; disabled / locked / spectator cards react to nothing; reduced motion: colour change only, no lift / press, no transitions); 48 px between the cards and the buttons and 48 px between Ready and Reroll; Ready is filled green and Reroll filled yellow in the end-screen style (`FILLED` in `end/RematchButton.tsx`, new `yellow` variant), disabled they keep the colour at 50 % opacity (the glass button's disabled style). Implementer details: (m) the hover brightness values 0.97 / 1.06 and the 3 px lift; (n) the own reroll vote shows a white inset glow on the yellow button; (o) `FILLED` stays in `RematchButton.tsx` (only one more user), extended there.
- Kind: new feature (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-07, reroll once per stage clarified 2026-11-07, revision 2026-11-07; implementer decisions (a)–(f), (h)–(o) approved 2026-11-08). Later revision 2026-11-08 (#106): the lobby hint of (b) is gone and the deck block hides for Starter; nine matchups.

### #105 Early exits not counted, leaving loses, inactivity timer — 2026-11-07

- Old (rebuild before; legacy not consulted): every result counted (ADR-064); leaving a running online game had no consequence (the seat could reconnect for 120 s, then the room went away without a result); no inactivity handling.
- New (human request 2026-11-07, ADR-063 revision, ADR-064 revision 2, ADR-067): a surrender, leave or timeout within 2 minutes of the real game start (boot stage GAME_IN_PROGRESS) counts no win and no game played; admitted always counts. A seated player who leaves the running game (consented leave / back navigation / Leave, or a drop not reconnected within 120 s) loses (`forfeit`, `left`, logged "left the game"); before boot stage GAME_IN_PROGRESS or after a result leaving changes nothing. The turn seat inactive for 2 minutes → the opponent gets a notice with "Start inactivity timer" → a 60 s countdown (red pulsating stopwatch with m:ss in the page bar for everyone; compact: top left next to the memory column); any game action of the inactive seat cancels it; at zero the inactive seat loses (`timeout`, logged "ran out of time"). The end screen adds a reason line for `left` / `timeout`.
- Implementer decisions: (a) a surrender / leave / timeout before the game really started (no start time, e.g. during the mulligan) is treated as inside the grace window: not counted (before this change a mulligan-stage surrender counted); the window boundary counts (exactly 2:00 → counted); (b) a seat "leaves" only when its last connection is gone — a second tab of the same user keeps the seat, a reload (drop + new join) does not forfeit; (c) `forfeit` while a result exists is a no-op in the reducer (the room never sends it then) and is only logged when it set the result; an unknown reason is rejected; (d) relay automations (phase auto-advance) and rejected actions are not activity; (e) the inactivity status is broadcast identically to everyone; the client shows the notice only to the inactive seat's opponent, the stopwatch to all (title "Inactivity timer: You" for the inactive seat, otherwise the name); (f) the reason lines: "Opponent left", "Opponent timed out", "You timed out", "You left the game", spectators "<name> left" / "<name> timed out"; none for admitted / surrendered; (g) notice text "Your opponent has been inactive for 2 minutes."; the notice sits top centre on the board (dark tinted chip, not glass, so no second glass layer over the zone tiles); (h) the countdown text rounds up (60 000 ms → 1:00) and updates with one 1 s interval (not aligned to second boundaries); (i) no sound (`countdown.mp3` exists and would fit the timer start — not wired, human to decide).
- Kind: new feature (human request) + implementer decisions
- Approved by human: yes (human 2026-11-08): the specified behaviour; navigating away from a running game counts as a loss (an in-app leave confirmation was requested 2026-11-08 and approved by the human 2026-11-08: leaving a running game counts as a loss, with a confirmation dialog — built 2026-11-08, ADR-070: data router + `useBlocker`, `LeaveGameGuard`); a surrender during the mulligan counts neither as win nor loss (verified: `GameRoom.test.ts` "a surrender before the game really started (mulligan) counts nothing"); no sound at the inactivity timer start ((i) stays as is); implementer decisions (a)–(h) approved.

### #106 Profile wins total, two community starter decks, newest-first order, Play view and page bar tweaks — 2026-11-08

- Old (rebuild before; legacy not consulted): the profile showed "Wins: X - Standard Y - Starter Deck Pairs"; 17 starter decks ST-7 → ST-24 (oldest first) and eight matchups; the Play view had the deck block left and the Quick Play card right, the caption "Format", the radio "Starter Deck only" and the hint "Decks are picked in the game"; the floating page bar pill had 12 px side padding.
- New (human request 2026-11-08): the profile shows one line "Wins: {winsTotal}" (`/api/me` adds `winsTotal = winsStandard + winsStarter`, no column; the two counts stay in the API). Two new starter decks "Seven Code" (`starter-seven-code`, sleeve `rainbow`, cover BT26-086, egg BT26-007 ×4) and "Gaiamon" (`starter-gaiamon`, sleeve `recomon`, cover BT21-101, egg BT21-005 ×4), 50 + 4 each, `ready` by the deck rules; a ninth matchup Seven Code vs Gaiamon. Starter decks and matchups are listed newest first (the two new decks first, ST-7 last) everywhere. Play view: Quick Play card first (left / top), caption and radiogroup "Mode", radio "Starter Matchups" with an info button (dialog "Starter Matchups": intro + the matchups by deck name, newest first, Close), no starter hint; with Starter Matchups selected the deck block is hidden and the Quick Play card keeps its column. Page bar: in the floating pill state the back button and the rightmost control sit 3 px inside the pill edge (padding `px-[3px]`, human 2026-11-08) (pinned / scrolled unchanged).
- Implementer decisions: (a) the Digi-Egg ids were checked against the upstream card list (TakaOtaku `PreparedDigimonCardsENG.json`, 2026-11-08): BT26-007 and BT21-005 are `Digi-Egg` (Swipemon), every other id exists; the deck names are exactly "Seven Code" / "Gaiamon" (no set code); egg sleeve `default`; (b) the info button sits beside the radio's label (not inside it), so it never selects the mode and does not join the radio's accessible name; the fieldset is no longer `disabled` while searching (each radio is), so the info button stays usable during a search; (c) the dialog has the standard top-right close button plus the requested "Close" button (faCircleXmark); (d) the hidden deck block uses the `hidden` attribute (no space kept); the Quick Play card then keeps its column width at `md+` but its own height (min 200 px) instead of the deck block's; (e) the remembered deck is kept while Starter Matchups is selected and shows again on Standard; (f) withdrawn: the human set the pill padding to 3 px (2026-11-08); (g) existing restricted starter decks found while checking: ST-8 (ST2-13 ×2) and ST-9 (ST9-09 ×4) break the one-copy list (`deckReadiness` → `restricted`); unchanged, the new test only covers the two new decks.
- Leave confirmation (built 2026-11-08, ADR-070; human approved 2026-11-08: leaving a running game counts as a loss, with a confirmation dialog): `main.tsx` now uses a data router; on `/game/:gameId` a seated player's in-app navigation away (page-bar back, links, browser back) while the game has no result asks "Do you want to leave this game?" — No (red, filled) stays, Yes (green, filled) leaves, 48 px apart, same `GlassDialog` as the in-game confirmations; Escape / close button = No. Free once there is a result (the end screen's Leave included), for spectators, on `/test`, and for reloads (no `beforeunload`). Implementer decisions: (h) spectators are not asked (leaving costs them nothing); (i) the guard covers the whole seated game without a result, also the deck-pick / rock-paper-scissors / mulligan stages (where leaving does not forfeit), as the request says "while the game has no result"; (j) styled like the finishing-blow dialog (filled No / Yes, 48 px) — the surrender dialog itself still has plain Cancel / Surrender buttons; (k) a navigation within the same path (search / hash) is not blocked.
- Kind: new feature / UI change (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-08; implementer decisions (a)–(g) and leave-confirmation decisions (h)–(k) approved 2026-11-08)

### #108 Home page: own Discord bar and global chat window — 2026-11-08

- Old (rebuild before; legacy not consulted): the home page showed the menu left and Discord's widget iframe (350×500, server name, online members list, "Join Discord") right; no chat outside games.
- New (human request 2026-11-08, ADR-071, ADR-072): the iframe is replaced by an own compact glass bar (server name, green dot + "X online", "Join" to the fixed invite, new tab; "Discord" + Join without a count when widget.json fails). Below the menu and the bar a "Global Chat" `GlassWindow` (deck-window frame): messages with avatar (Discord picture round when the author's option is on and unlocked, else the sprite), name, small time, plain text (line breaks kept, long words wrap), "N replies" under the text (hidden at 0, "1 reply"), an ellipsis button with our `GlassMenu` "Report" / "Add friend" — both inert by design for now (choosing one only closes the menu). Clicking a message (not the ellipsis) expands its replies (oldest → newest, smaller, indented) and a reply input; again collapses; replies are one level. Composer bar: textarea + "Send" (faPaperPlane), Enter sends, Shift+Enter newline. Newest at the bottom; follows new messages while near the bottom; scrolling to the top loads older pages. Server: 1–500 characters after trimming, 1 post per 2 s per user, reply-to-reply rejected, at most 10 000 rows and 7 days kept.
- Implementer decisions: (a) layout: desktop keeps menu | vertical divider | Discord bar in the top row (the bar sits at the top of the right column, the space below it stays empty), the chat window spans the full content width below (`h-[32rem]`; below `md` `70dvh`, everything stacked); (b) the bar is a flat `GlassPanel` (no glare), the Join link a flat Discord-blurple pill (`#5865F2`, not glass: one glass layer); (c) title bar: faComments + "Global Chat", right a connection label "Live" (green) / "Connecting…" (amber) / "Offline" (grey); empty list "No messages yet. Say hi!"; (d) times "14:05" for today, else "8 Nov, 14:05" (browser locale); (e) avatars 32 px (replies 24 px); the reply count in sky blue; a hovered / expanded message gets a faint white background; (f) the rate limit is also checked in the client: a too-quick post keeps its text and shows the notice; server rejections show their text above the composer for 3 s (rose); (g) the reply input has an icon-only send button ("Send reply"), the main composer "Send" with icon; (h) the reply thread loads on the first expand ("Loading replies…", on failure "Replies could not be loaded." and the next expand retries); (i) own messages are not specially aligned or coloured (every row left, like a forum), and sending does not force-scroll when the reader had scrolled up; (j) keyboard: the message row is a focusable `role="button"` with `aria-expanded` (Enter / Space toggle), the ellipsis button sits beside it, not inside; (k) a selected-text drag inside a message does not toggle it; (l) the room joins only while the home page is mounted; a lost connection re-joins up to 5 times (3 s apart) with a fresh history, expanded threads collapse then; (m) the author info of a stored message is the user's current name / avatar (joined at read time), a live broadcast carries the values from the author's room join.
- Kind: new feature / UI change (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-08; implementer decisions (a)–(m) approved 2026-11-08)

### #109 Global chat: authors delete their own messages — 2026-11-08

- Old (rebuild before; legacy not consulted): chat messages (#108) could not be deleted except by the retention prune.
- New (human request 2026-11-08): the ellipsis menu of an own message or reply gets "Delete" (faTrash, red text); choosing it asks "Delete this message?" in a `GlassDialog` (a top-level message with replies adds "Its replies are deleted too.") with filled No (red, faCircleXmark) / Yes (green, faCircleCheck), 48 px apart, like the leave-game / finishing-blow dialogs. Yes hard-deletes through the chat room (`delete { id }`): the room checks that the message exists and belongs to the sender (else an error to the sender only), deletes it (a top-level message takes its replies, also other users', by the `parent_id` cascade) and broadcasts `deleted { id, parentId }`; every client removes it live (top-level: the row and its thread; reply: the reply, and the parent's "N replies" drops by one, hidden at 0). A DB failure is an error to the sender, the room keeps running.
- Implementer decisions: (a) "Delete" is the last menu item, below a separator, label and icon red (`text-red-300`); (b) dialog title "Delete message"; Escape / the close button = No; (c) no optimistic removal: the row goes when the room's `deleted` broadcast arrives (also for the author); (d) rate limit: one accepted delete per second per user (own window, separate from the 2 s post limit; claimed before the lookup, so unknown ids count too), server only, text "Slow down: one delete per second."; (e) rejections use the existing 3 s notice above the composer: "That message no longer exists." (unknown / malformed id, or gone between check and delete), "You can only delete your own messages.", "Message could not be deleted." (DB failure; also when Yes is pressed while the chat is offline); (f) an open confirmation closes by itself when its message disappears meanwhile; a deleted reply of a collapsed (not loaded) thread only lowers the count; a REST thread or older page already on its way never brings a deleted message back; (g) the delete statement repeats the author check (`id` and `user_id`).
- Kind: new feature (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-08; implementer decisions (a)–(g) approved 2026-11-08)

### #110 Quick Play card restyle, Starter Matchups card, glass buttons in the page-bar toggle look — 2026-11-08

- Old (rebuild before; legacy not consulted): the Quick Play card was a `GlassPanel` with a white "Quick Play" headline, a visible "Mode" caption, small round `GlassRadio`s (radios left, "Starter Matchups" with an info icon) and a big icon-only play / stop circle with a spinner ring on the right; Starter Matchups hid the deck block; the matchups dialog intro read "Both players get a random pair of starter decks. In the game each player picks one deck; one reroll per game is possible."; `GlassButton` was Lightswind's glossy liquid-glass bubble (white glare layers, heavy drop shadow).
- New (human request 2026-11-08): the Quick Play card sits on the board fields' underlay (`GlassTile tone="neutral"`, the battle-area / pile panes' surface; no backdrop blur) with one centred column: headline in pastel dodger blue `#8ecbff` with a soft dodger-blue glow (`--headline-dodger*` tokens), no visible "Mode" caption (sr-only legend + `aria-label` stay), the modes as pill radios "Standard" / "Starter Matchups" in the home menu rows' clear-glass look (`GLASS_ROW_SURFACE`, `PillRadio`; selected = the row's glow + `--glass-gradient-hover` + ghost-white text), no info icon; the play button a 44 px pill right below them, the spinner (36 px) in its right round end while searching; status / queue count / error / blocker below as before. With "Starter Matchups" selected a card of exactly the deck block's size and frame (`LobbyFrame`, the deck select's bar place with a static title bar) replaces the deck block: "Beginner friendly, randomly selected pair of balanced starter decks from the same era." and "Possible Games" (faCircleInfo) opening the dialog. Dialog intro: "Both players get the same random matchup and each picks one of its two decks (one reroll per game), then rock-paper-scissors decides who goes first; for now, the decks are the full official starter decks with a few extras." Regular glass buttons take the page-bar toggle look (ADR-073): no glare layers, `--glass-button-shadow` / `-hover` / `-active` tokens; colours, icons, sizes, behaviour and `FILLED` fills unchanged.
- Implementer decisions: (a) underlay: the board fields' `GlassTile` neutral rather than the deck stacks' blue tile (the blue headline and pills read as the accents, and the blue deck frame beside it stays distinct); (b) the mode pills sit side by side (wrapping if ever too narrow), the play pill is a fixed 200 px wide, so it never changes size; (c) the pill shows icon + "Play" / "Cancel" (accessible names stay "Start search" / "Cancel search"); (d) the status area is in the flow with its reserved 39 px, the whole column (headline, pills, play pill, status) is vertically centred in the card; (e) the pills have no backdrop blur (they sit on the tile: one glass layer); disabled pills while searching at 60 % opacity, the selected one keeps its highlight; (f) the Starter Matchups card has a static title bar "Starter Matchups" in the deck select's place (same surface, corner shine and divider, no hover) and its text is `text-balance`d; "Possible Games" stays usable during a search; (g) button token values: rest = faint top highlight + inner `rgba(148,224,255,.22)` 6 px light + small drop shadow, hover = the switch pill's inner `--glass-glow` 10 px, pressed = the switch track's recessed shadow; the framer-motion lift / press stays; FILLED buttons get the same shadows (blue inner glow on hover over their fills); (h) `GlassRadio` is now unused (kept).
- Kind: UI change (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-08; implementer decisions (a)–(h) approved 2026-11-08)

### #111 Own decks reorderable by a drag handle, order stored server-side — 2026-11-08

- Old (legacy `deckPanel/SortableDeckPanel.tsx`, the only legacy file read): each own deck panel was wrapped in a dnd-kit `useSortable` container that moved by its `transform` / `transition` (no DragOverlay); a ":::" handle (34×20, 8 px corners, top 2 px / right 5 px, dark 60° gradient, League Spartan, lightgray, 2 px letter spacing, hover: `grab` cursor, 80 % opacity, darker gradient; scale 0.7 while dragging, 0.3 s transitions) carried the drag listeners; the dragged container rose to z-index 1000 with a `0 0 8px rgba(160,160,160,.3)` glow, 12 px radius and a `grabbing` cursor. The sortable `attributes` (role=button, tabindex, aria-describedby) were spread on the whole container, the listeners on the handle. The surrounding list (sensors, collision, strategy, persistence, where new decks appear) is in files not provided.
- New (human request 2026-11-08): the same handle, placement, sizes, colours, scale and dragged-panel look (`DragHandle` atom, `SortableDeckPanel`), transform approach as before, only on "My decks" (starter decks and the game lobby have none); the panel's open button is unchanged. The order is persisted (ADR-074).
- Implementer decisions: (a) the sortable `attributes` and an activator ref sit on the handle (a `<button>`, label "Reorder <name>") instead of the whole panel, so the keyboard sensor works (Space / Enter picks up, arrows move, Space drops, Escape cancels) and the panel itself is no extra tab stop; (b) the handle is silent (no UI click sound), like the old `div`; (c) pointer sensor with a 5 px distance constraint; touch works through it because the handle is `touch-none` (a touch on the handle never scrolls); (d) `closestCenter` + `rectSortingStrategy` for the wrapping grid; (e) screen-reader announcements name the deck and its position; (f) a new deck is appended last (the rebuild's previous oldest-first order; the legacy placement is not in the provided file); deletes leave the others' order unchanged; (g) a drop on the same place sends nothing; a failed save rolls the order back silently (no message); (h) the game lobby's deck select follows the same order since it reads the same list.
- Kind: restored behaviour (legacy) + implementer decisions
- Approved by human: yes (human request 2026-11-08; implementer decisions (a)–(h) approved 2026-11-08; (f) new decks last confirmed by the human)

### #112 Unique display names; friends and blocks (header panel, chat menu, opponent avatar) — 2026-11-08

- Old (rebuild before; legacy not consulted): display names were not unique; the header had an inert notifications bell; the chat menu's "Add friend" was inert; no friends, no blocks; Quick Play paired anyone.
- New (human request 2026-11-08, ADR-075 / ADR-076): unique names (case-insensitive; a taken Discord name on the first login gets the lowest free number; renaming to a taken name shows "This name is already taken." with a red input); a friends button (faUserGroup, red counter of incoming requests) replaces the bell in the app header and sits at the right end of the pinned page bar in the game shell; its glass popover holds add / block by name, requests, the friends list and a "Blocked" accordion; chat menu "Add friend" works and "Block" is new; the opponent's avatar opens "Add friend" / "Block" in online games; blocked users' chat messages are hidden; Quick Play never pairs blocked users. Private chat, invites, custom lobbies and watching are part C (later).
- Implementer decisions: (a) the panel is 320 px wide (max viewport − 16 px), opens below-right of the button, max 560 px high and scrolls; (b) the name field is a plain bordered field on the panel's glass (no second glass layer); success / error text below it (green / red), the field turns red on an error; (c) blocking by name from the panel blocks at once without a confirmation (unblock is one click away); blocking from the chat menu / opponent avatar and unfriending ask first ("Block player" / "Remove friend", filled No / Yes like the delete-message dialog; the block text explains its effects); (d) friends sorted online first, then by name; offline friends' avatar grey (grayscale, 50 %) and name `white/45`; (e) action buttons are small borderless icon buttons (new `IconButton` atom); placeholders stay focusable with `aria-disabled` and a native tooltip: "Coming soon", "Offline" (offline friend's Chat / Invite) or "Not available during a game" (I am seated in a game: Invite / Watch); Watch (faEye) replaces Invite while the friend is in a game; (f) outgoing requests show "Sent" and a cancel (faXmark); (g) the chat / opponent menus show the state instead of "Add friend": "Friends" (faUserCheck) / "Request sent" (faUserClock) disabled, "Accept friend request" when they asked me; own messages have neither "Add friend" nor "Block"; a failed request shows in the chat's notice line; (h) "Blocked (n)" accordion only when someone is blocked, collapsed by default; (i) the opponent menu also exists for spectators on the top seat's avatar; never on /test; (j) "in game" = seated in a game room from the first join until the seat's last tab left (also after a result, while still in the room); (k) one error code `blocked` for both directions (the blocked side can tell it is blocked from a failing request), and request errors on banned users read "not found"; (l) the hourly limit counts successful sends (also later cancelled ones; an auto-accept does not count); (m) a first-login name with the number appended may exceed the 24-character edit limit (Discord names are not normalised on the first login, as before).
- Kind: new feature (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-08; implementer decisions (a)–(m) approved 2026-11-08)

### #113 SFX volume slider and the radio (legacy SoundBar music player) — 2026-11-08

- Old: rebuild — a "Mute / Unmute SFX" toggle (`SfxToggle`, on / off) in the app header and the game page bars; the radio was not ported (human 2026-10-28). Legacy `SoundBar.tsx` + `useSound.ts` (music part): SFX on / off button with an "SFX" caption; a radio icon that expanded playlist / previous / play-stop / next buttons and a volume slider (MUI, default 50 %, element volume = slider × 0.75); a Lottie animation around the radio icon while playing; the title only as the radio icon's tooltip; two playlists ("Project Drasil BGM", "@SadGatomon Lo-Fi Covers") in a menu, each shuffled when set and the shuffled list persisted (`playlist`), choosing one started the music; next / previous did nothing while paused; previous more than 7 s into a track restarted it; a finished track played the next, wrapping; while music played every SFX was 1.2× louder and "long" SFX ducked the music to 50 %.
- New (human request 2026-11-08, ADR-077): the SFX button opens a popover with a 0–100 % slider (Lightswind range-slider), default 80 % = exactly the previous levels, 0 % = muted; icon off (legacy red) / low / high; stored as `drasil.sfxVolume` (old flag migrated: off → 0, on → 80). Beside it a `faRadio` button opens a glass popover: shuffle, previous, play / pause, next; the current title; a playlist select with only "SadGatomon · Lo-Fi Covers"; volume slider (default 50 %, × 0.75 like legacy) with a mute button. Volume, mute, playlist and shuffle persist, the playing state never (no autoplay). One audio element outside React keeps playing across pages and the board; the playlist loops. While playing, a small neon turquoise `faMusic` note glows in the radio button's top-right corner. Both buttons sit where the SFX toggle was (header, `/test` and online game page bars). The 12 Sadgatomon tracks are copied verbatim (renamed to URL-safe slugs).
- Not reproduced (legacy behaviour, needs a decision): (1) the "Project Drasil BGM" playlist (human: only Sadgatomon for now); (2) SFX 1.2× louder while music plays and the music ducking to 50 % under long SFX; (3) next / previous while paused now change the track (shown, not started) instead of doing nothing; (4) shuffle is a toggle (on by default) and the order is reshuffled per page load instead of a persisted shuffled list; (5) choosing a playlist no longer starts the music (it only continues if already playing); (6) no "SFX" caption, no Lottie radio animation (the note badge replaces it), no expanding button row.
- Implementer decisions: (a) above 80 % the SFX gain rises linearly to × 1.25 at 100 % (a GainNode may exceed 1); (b) icon: 0 = off, 1–49 = low, 50–100 = high; the popover shows "Muted" at 0; (c) popovers 240 px (SFX) / 288 px (radio), below-right of the button, shifted into the viewport, Escape / outside click closes, only one open at a time; (d) the slider has no ticks / tooltip, the value shows as text; a click on the track jumps there; keyboard arrows / Home / End; (e) "n / 12" position hint in the radio header; (f) moving the radio slider unmutes; the mute icon is a crossed speaker in the legacy red while muted; (g) a track that fails to load is skipped (stops after a full round of failures); an outside pause (media keys) shows as paused; (h) Logout pauses the radio (the login page has no controls); (i) track titles hand-written from the file names (e.g. "Digimon Survive – Main Theme"), files renamed to slugs under `public/music/sadgatomon/`; (j) the music is not cached by the service worker (35 MB).
- Kind: new feature (human request) + legacy behaviour not reproduced (1)–(6) + implementer decisions
- Approved by human: yes (human request 2026-11-08; (1)–(6) and implementer decisions (a)–(j) approved 2026-11-08; title moved into the top row and header menus anchored to an untransformed wrapper, human 2026-11-08; music mp3s committed directly to the repo, human 2026-11-08)
- Note 2026-11-09 (human request: seamless resume after a reload): the radio now stores a resume entry (`drasil.radioResume`: playing flag, playlist, the play order itself, position, playback second, savedAt) on play / pause / track change, from `timeupdate` at most every 5 s while playing and on pagehide / beforeunload / visibilitychange→hidden; after a reload the radio resumes the same track at the saved second and keeps playing; "never autoplays on a fresh visit" stays (no entry / paused / stale entry → nothing plays). Implementer decisions: (k) resume exactly at the saved second (no wall-clock catch-up); (l) the entry expires 30 minutes after its last save (a `savedAt` up to 60 s in the future is tolerated); (m) the shuffled order is stored as the permutation, not a seed; (n) if `play()` is rejected with NotAllowedError, one-shot capture listeners for pointerdown / pointerup / keydown / touchend / click on the document retry it (touchstart does not grant activation, so it is not used; a retry that is still blocked re-arms them); the badge shows only once the resumed `play()` resolved; (o) the resume runs once per page load from the mounted radio button, so never on the login page; logout's pause writes `playing: false`; any manual play / pause / next / previous / playlist / shuffle while a resume waits cancels it; (p) a separate storage key, so a broken entry never resets volume / mute / shuffle. Approved by human: request yes (2026-11-09); decisions (k)–(p) approved 2026-11-09

### #115 Private chat between friends (friends panel Chat button) — 2026-11-08

- Old (rebuild before; legacy not consulted): the friends panel's Chat button (faComment) was an inert placeholder ("Coming soon" online, "Offline" otherwise); no private messages.
- New (human request 2026-11-08, ADR-079): Chat opens a private chat window with that friend, also for offline friends and also in a game (page-bar friends button). Messages relay live over the presence room to the friend's and my other tabs; for an offline friend the server queues the message until their next presence join, delivers it, deletes it and tells me; under a still-queued message of mine a small grey italic hint "Delivered when <name> comes online" shows until then. Queued messages older than 3 days are dropped. History only in this browser (localStorage per user, 3 days, 200 per friend). Unread messages from friends add to the friends button's red badge ("Friends, N unread messages") and put a red dot on that friend's Chat button ("Chat with <name>, N unread"); opening the chat marks them read. Only accepted friends, blocks reject (server), 1–500 characters, 1 message / s, 50 queued per pair; rejections show in the window for 3 s ("You can only message your friends.", "Slow down: one message per second.", "50 messages are already waiting for this friend.", …).
- Implementer decisions: (a) one window at a time (opening another friend's chat replaces it); desktop (≥ 768 px): docked bottom-right, 320 × 416 px (max viewport − 80 px), 16 px from the edges; below 768 px: a full-width bottom sheet, up to 70 dvh / 512 px, square bottom corners, safe-area padding; opening a chat closes the friends panel; Escape (focus inside) or the × closes; (b) a `GlassWindow` (title bar: the friend's avatar, name and "Online" / "In a game" / "Offline" with a green / amber / grey dot) — the frame is the only glass layer; in a game it covers the right part of the board (hand end, trash / egg column) while open; card flights of the board may pass over it; (c) bubbles: mine right (sky tint), theirs left (white tint), time below each ("14:05" today, else "8 Nov, 14:05"), no per-message avatar or name; empty state "No messages yet. Chats are kept on this device for 3 days."; (d) composer like the global chat (Enter sends, Shift+Enter new line, paper-plane button without text); disabled with "Connecting…" while presence is not connected and "You are no longer friends." after an unfriend / block (the window stays open and readable); focused on open on desktop only (no keyboard pop-up on phones); text is cleared when the send went out (no optimistic message: it appears with the server echo; a rejected send's text is lost); (e) unread = messages from the friend newer than both the read mark and my own last message; only current friends count toward the badge; read while the window is open and the page visible; read marks persist (also across reloads and tabs); no sound, toast or desktop notification for a new message; (f) every presence join tells the client which of its messages are still queued, so hints of messages delivered while I was offline clear on my next visit; a message that expires undelivered after 3 days is not reported as failed — its hint ages out with the 3-day client history; (g) any rejected send (also rate-limited / queue-full / not-friends) uses up the 1 s window; a blocked sender gets the same "not friends" answer as a stranger (the block is not revealed); (h) history of former friends stays in storage until it ages out (not shown anywhere); (i) the private chat is reachable only from the friends panel (not from the global chat menu or the opponent avatar menu).
- Kind: new feature (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-08); implementer decisions (a)–(i) approved 2026-11-09

### #114 Custom rooms: create section, lobby stage, room list, invites — 2026-11-08

- Old (rebuild before; legacy not consulted): `/game` had only Quick Play; the friends panel's Invite was a "Coming soon" placeholder; every game room came from the Quick Play queue.
- New (human request 2026-11-08, ADR-078): below Quick Play a "Custom Room" card (format pills Standard / Starter Matchups, a Private / Public toggle in the card-details toggle look — red crossed eye "Private", green eye "Public" — and "Create room") opens `/game/:id` in its lobby stage: pinned page bar with back and the room title (editable by the leader like the deck name input, read-only for others; default "<Leader>'s room"); a "Lobby" card with the participants (avatar, name, crown for the leader, Player / Spectator, the Standard deck state of players, the leader's kick), players / spectators count, format pills (leader only), Play / Spectate, the leader's Start (green when allowed, with the reason below when not); beside it the own deck block (Quick Play deck select + tile, or the Starter card; a hint for spectators). Start → the normal game flow (Starter deck pick, rock-paper-scissors, mulligan; counting and early-exit rules as in Quick Play). Kicked → `/game` with "You were removed from the lobby."; the leader leaving → everyone to `/game` with "The lobby was closed."; no leave confirmation in the lobby stage. Below the create card the live "Open rooms" list (title, leader · format, players x/2, spectators, Join). The friends panel's Invite is active for online friends not in a game (while I am not seated in a running game); pending invites show in an "Invites" section (Accept / Decline) and count on the friends badge.
- Implementer decisions: (a) the create toggle defaults to Public and the create format to the last Quick Play format; (b) any lobby member may invite (not only the leader); invites need an accepted friendship server-side; (c) a newcomer is a player while one of the two seats is free, else a spectator (also for invite accepts and room-list joins); anyone may switch to spectator, and back while a seat is free; the leader may play or spectate; (d) players' decks are visible to everyone by name and legality ("No deck yet", "(not legal)"), the deck list itself stays private; the lobby preselects the remembered Quick Play deck (or the Quick Play default) and sends it by itself; deck changes in the lobby are not written back to the Quick Play memory; (e) kick has no confirmation and is permanent for that room; (f) visibility cannot change after creation; (g) a private room after its start admits only its earlier members (seats and lobby spectators); a public one admits anyone as spectator, as Quick Play rooms do; block checks apply to lobby joins only; (h) at most 3 unstarted rooms per leader; a room whose leader never arrives is unlisted and closes after 120 s; (i) lobby connections may reconnect for 30 s (a reload keeps the lobby); (j) the room list is ordered newest first, refreshes coalesced every 250 ms, and blocks are loaded when the list opens (a block made while it is open hides the room on the next visit; the join is refused right away); (k) invite answers show under the friends list ("Invite sent to Amy." / the reason); the invites section shows "<title> · <format>" under the inviter's name; Accept closes the panel; (l) the new "Join" / "Create room" / "Start" / "Play" / "Spectate" buttons are small glass buttons, Start filled green when allowed; (m) "Open rooms" and "Custom Room" cards use the Quick Play card's neutral tile and headline.
- Kind: new feature (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-08); implementer decisions (a)–(m) approved 2026-11-09

- Note 2026-11-09 (human revision, see #116 (o)–(t)): the create card now also sets the room name, an optional password and whether spectators are allowed; "Public / Private" became the "Private room" toggle; room formats grew to Standard / Unlimited / Highlander / Pauper / Starter Matchups (ADR-080).

### #116 Rarity filter, deck formats with format icons, deck tile redesign, custom room settings — 2026-11-09

- Old (rebuild before; legacy not consulted): no rarity in the card data or the card search; deck tiles showed the old ready chip (green check / yellow "!" / red x) and a corner button (pen / scroll) inside the grid, own decks were reordered by a ":::" handle, covers and sleeves glowed on hover; custom rooms knew Standard and Starter Matchups, a Public / Private toggle, the default title only.
- New (human request 2026-11-09, ADR-080): `Card.rarity` + a "Rarity" select (any, C, U, R, SR, SEC, P) in front of the effect text search; decks carry server-computed `allowedFormats` (Standard / Unlimited / Highlander / Pauper, migration 0012); **the ready chip is replaced** by four format icons in one column (aquamarine allowed, coral not, tooltip / label "Pauper: not allowed (rare cards)"); on `/decks` a glossy rectangular liquid-glass EDIT button overlaps the tile's top edge (starter decks: USE); the lobby / Quick Play tile has a small SHOW button above the icons (opens the deck dialog); no drag handle, the whole own tile drags (board grab / grabbing cursors, mouse 5 px, touch 250 ms press, keyboard on the focused tile); no hover effects on cover / sleeves. Create room card in three columns (stacked on mobile): format select with the rule under each option + spectators toggle | room name + optional password | "Private room" toggle + Create; the lobby deck select disables decks not allowed in the room format, Start needs both decks allowed (also checked by the server); password rooms show a lock in the list and ask for the password; rooms without spectators refuse a third user.
- Implementer decisions (approved: no): (a) "deck rules" = exactly the old ready rule (main deck 50); no copy-limit or egg-size check was added to the formats (would change Standard); (b) Highlander: base number = part before `_` over main + egg, the ban / restriction list applies, no exemption for "any number of copies" cards; (c) Pauper: the ban list applies; each entry's own printing must be C or U (the base art for an unknown alt art); an unknown card or one without rarity fails; (d) rarity: unknown values (upstream "UR", 43 cards) and "-" → null, matching no rarity filter option; (e) the rarity select is 46 px like a colour select, its "any" option reads "Rar."; (f) tile reasons: "main deck not 50 cards", "banned / restricted cards", "duplicate cards", "rare cards" (first failing check); native `title` tooltips; (g) the edge button sits top right (the deck name truncates before it), label EDIT / USE; the SHOW button is 13 px high; (h) a click on the tile body does nothing (as before); (i) Starter Matchups stays the last room format (a mode); custom games in Unlimited / Highlander / Pauper count wins as Standard (`wins_standard`) and show "Standard" in the game info; (j) Quick Play unchanged (Standard + Starter Matchups); (k) the lobby deck select labels disallowed decks "(not <Format>)", the participant line "(not <Format>)" instead of "(not legal)"; (l) the card search "card browser" is the deck editor's search form (no other card browser exists); (m) `DeckFormat` was the name of the import/export file format type: renamed to `DeckFileFormat` / `DECK_FILE_FORMATS`; (n) the dropdown option list gained an optional description line; (o) spectators setting and password are fixed after creation (the leader may still rename the room); (p) the password is case-sensitive, kept as typed (no trim), max 64, not hashed (in-memory room only); (q) invited friends and earlier members skip the password; a wrong password ends on the game page ("Wrong room password.") — no pre-check before navigating; (r) "Private room" off = listed ("Listed" label), private rooms stay invite only; (s) without spectators: a newcomer is refused once both seats are taken (409 `full`, page text "This room is full and allows no spectators."), players cannot switch to spectator (the Spectate button is hidden), nobody watches after the start; (t) the lobby card shows "Password", "No spectators" / "Spectators allowed" next to Public / Private.
- Kind: new feature (human request) + implementer decisions
- Approved by human: yes (human request 2026-11-09); implementer decisions (a)–(t): no
