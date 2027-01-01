import {
  FALLBACK_CARD,
  type Card,
  type CardInstance,
  type GameState,
  type BoardStack as Stack,
} from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import { RPS_DECIDED, installColyseusMock, seatInfo, startedGame } from './colyseusMock';
import { CARDS, FIXTURE_DECK, SHOTS, loggedIn } from './gameFixtures';

/*
 * Stack details of a top card (legacy CardDetails "DIGIVOLUTION CARDS" / "LINKED CARDS" boxes fed
 * by Card.tsx `topCardInfo` / `topCardInfoLink`): hovering / selecting the top card of a
 * battle-area or breeding stack (either seat) lists the face-up under cards' inherited effects,
 * nearest the top first, before the card's own inherited effect, and a battle-area top shows its
 * linked cards (summed link DP, link effects last attached first); a single card, an under card
 * or a non-stack card shows neither. Divergence #98: the lists are live and never stale.
 */

const src = (id: string, name: string, level: number | null, inheritedEffect: string | null) => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  cardType: level === 2 ? 'Digi-Egg' : 'Digimon',
  color: ['Red'],
  level,
  dp: null,
  digivolveConditions: [],
  inheritedEffect,
});

const EXTRA: Card[] = [
  src('IE-EGG', 'Egg Source', 2, '[Your Turn] Egg source inherited text.'),
  src('IE-ROOK', 'Rookie Source', 3, '[When Attacking] Rookie source inherited text.'),
  src('IE-PLAIN', 'Plain Source', 4, null),
  {
    ...src('IE-LINK1', 'Link One', 3, null),
    linkDP: 2000,
    linkEffect: '[Your Turn] Link one text.',
  },
  { ...src('IE-LINK2', 'Link Two', 3, null), linkDP: 1000, linkEffect: 'Link two text.' },
];
const ALL = [...CARDS, ...EXTRA];
const TOP = 'ST7-09'; // Gallantmon: has its own inherited effect
const SINGLE = 'BT1-009';

let n = 0;
const inst = (cardId: string, owner: 0 | 1, faceUp = true): CardInstance => ({
  uid: `ie-${++n}`,
  cardId,
  faceUp,
  modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: [] },
  owner,
});
const stack = (id: string, cards: CardInstance[], linked: CardInstance[] = []): Stack => ({
  id,
  cards,
  linked,
  suspended: false,
});

/** Viewer = seat 1 ("Tamer"), Amy = seat 0. */
function board(): GameState {
  const main = [...FIXTURE_DECK.main];
  const egg = [...FIXTURE_DECK.egg];
  const s = startedGame(main, egg, main, egg);
  const own = s.players[1];
  const opp = s.players[0];
  const players: GameState['players'] = [
    {
      ...opp,
      battleArea: [stack('o-1', [inst('IE-ROOK', 0), inst(SINGLE, 0)], [inst('IE-LINK1', 0)])],
      trash: [inst('IE-ROOK', 0), inst('IE-EGG', 0)],
    },
    {
      ...own,
      battleArea: [
        stack(
          'm-1',
          [
            inst('IE-ROOK', 1, false), // face down: never listed
            inst('IE-EGG', 1),
            inst('IE-ROOK', 1),
            inst('IE-PLAIN', 1), // no inherited effect
            inst(TOP, 1),
          ],
          [inst('IE-LINK1', 1), inst('IE-LINK2', 1)],
        ),
        stack('m-2', [inst(SINGLE, 1)]),
      ],
      breedingArea: stack('m-b', [inst('IE-EGG', 1), inst('IE-ROOK', 1)]),
    },
  ];
  return { ...s, players, bootStage: 3 } as GameState;
}
const STATE = board();
const GAME_ID = 'g-inherited';

async function open(page: Page) {
  await loggedIn(page);
  // the extra source cards (registered later → answered first)
  await page.route('**/api/cards', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ALL) }),
  );
  const seat = (id: string, name: string) => ({
    ...seatInfo(id, name, 'pteromon', 'Fixture Deck'),
    mulliganDecided: true,
  });
  await installColyseusMock(page, {
    gameId: GAME_ID,
    rps: RPS_DECIDED,
    snapshot: { seq: 9, state: STATE },
    info: {
      gameId: GAME_ID,
      format: 'standard',
      spectators: 0,
      seats: [seat('u-amy', 'Amy'), seat('u1', 'Tamer')],
    },
  });
  await page.goto(`/game/${GAME_ID}`);
}

const cardImg = (page: Page, uid: string) => page.locator(`img[data-card-uid="${uid}"]`);
/** Hovers the visible strip of a partly covered card (an under card of a fanned stack). */
async function hoverVisible(page: Page, uid: string) {
  const point = await cardImg(page, uid).evaluate((el) => {
    const doc = (
      globalThis as unknown as { document: { elementFromPoint(x: number, y: number): unknown } }
    ).document;
    const r = el.getBoundingClientRect();
    for (let y = r.top + 2; y < r.bottom; y += 2)
      for (let x = r.left + 2; x < r.right; x += 4)
        if (doc.elementFromPoint(x, y) === el) return { x, y };
    return null;
  });
  expect(point).not.toBeNull();
  await page.mouse.move(point!.x, point!.y);
}
const panel = (page: Page) => page.getByRole('complementary', { name: 'Card details' });
const box = (scope: ReturnType<Page['locator']>) =>
  scope.locator('[data-effect-box="digivolution"]');
const sources = (scope: ReturnType<Page['locator']>) =>
  box(scope).locator('[data-inherited-source]');
const linkedBox = (scope: ReturnType<Page['locator']>) =>
  scope.locator('[data-effect-box="linked"]');
const own = STATE.players[1];
const opp = STATE.players[0];
const mine = own.battleArea[0]!.cards;

test.describe('desktop details column', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('top card lists the face-up sources as effect blocks, nearest the top first', async ({
    page,
  }) => {
    await open(page);
    const details = panel(page);
    await expect(cardImg(page, mine.at(-1)!.uid)).toBeVisible();

    await cardImg(page, mine.at(-1)!.uid).hover();
    await expect(details.getByRole('heading', { name: 'Gallantmon' })).toBeVisible();
    await expect(box(details)).toHaveCount(1);
    await expect(box(details)).toContainText('DIGIVOLUTION CARDS');
    await expect(sources(details)).toHaveCount(2);
    await expect(sources(details).nth(0)).toContainText('Rookie Source • Lv.3');
    await expect(sources(details).nth(0)).toContainText('Rookie source inherited text.');
    await expect(sources(details).nth(1)).toContainText('Egg Source • Lv.2');
    await expect(sources(details).nth(1)).toContainText('Egg source inherited text.');
    // before the card's own inherited effect (legacy order)
    const kinds = await details
      .locator('[data-effect-box]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-effect-box')));
    expect(kinds.indexOf('digivolution')).toBeLessThan(kinds.indexOf('inherited'));
    await box(details).scrollIntoViewIfNeeded();
    await details.screenshot({ path: `${SHOTS}/inherited-effects.png` });

    // an under card, a single card, a breeding top and the opponent's top
    await page.mouse.move(5, 5);
    await hoverVisible(page, mine[2]!.uid);
    await expect(details.getByRole('heading', { name: 'Rookie Source' })).toBeVisible();
    await expect(box(details)).toHaveCount(0);

    await page.mouse.move(5, 5);
    await cardImg(page, own.battleArea[1]!.cards[0]!.uid).hover();
    await expect(details.getByRole('heading', { name: 'Guilmon' })).toBeVisible();
    await expect(box(details)).toHaveCount(0);

    await page.mouse.move(5, 5);
    await cardImg(page, own.breedingArea!.cards[1]!.uid).hover();
    await expect(sources(details)).toHaveCount(1);
    await expect(sources(details)).toContainText('Egg Source • Lv.2');

    await page.mouse.move(5, 5);
    await cardImg(page, opp.battleArea[0]!.cards[1]!.uid).hover();
    await expect(details.getByRole('heading', { name: 'Guilmon' })).toBeVisible();
    await expect(sources(details)).toHaveCount(1);
    await expect(sources(details)).toContainText('Rookie Source • Lv.3');
  });

  test('a selected top keeps its list after the pointer leaves; a trash card lists none', async ({
    page,
  }) => {
    await open(page);
    const details = panel(page);
    const top = cardImg(page, opp.battleArea[0]!.cards[1]!.uid);
    await top.click();
    await page.mouse.move(5, 5);
    await expect(details.getByRole('heading', { name: 'Guilmon' })).toBeVisible();
    await expect(sources(details)).toHaveCount(1);

    // the opponent trash (read-only list): hover shows the card without sources
    await page.getByTestId('opp-trash').click();
    const list = page.getByTestId('opp-trash-list').locator('li button');
    await list.first().hover();
    await expect(details.getByRole('heading', { name: /Source/ })).toBeVisible();
    await expect(box(details)).toHaveCount(0);
  });
});

test.describe('details dialog (column closed)', () => {
  test.use({ viewport: { width: 1100, height: 800 } });

  test('a click on the top card opens the dialog: image left, details with the sources right, no toggle', async ({
    page,
  }) => {
    await open(page);
    await cardImg(page, mine.at(-1)!.uid).click();
    const dialog = page.getByTestId('dialog-details-box');
    await expect(dialog).toBeVisible();
    // wide enough: side by side like on a phone held sideways (human 2026-12-31, #151 revision)
    await expect(dialog).toHaveAttribute('data-layout', 'side');
    await expect(page.getByRole('switch', { name: 'Details' })).toHaveCount(0);
    const [i, t, b] = [
      (await dialog.locator('> img').boundingBox())!,
      (await dialog.locator('> div').boundingBox())!,
      (await dialog.boundingBox())!,
    ];
    expect(i.width / i.height).toBeCloseTo(0.7, 2);
    expect(Math.abs(i.height - b.height)).toBeLessThanOrEqual(1);
    expect(t.x).toBeGreaterThanOrEqual(i.x + i.width + 8);
    expect(t.width).toBeGreaterThan(i.width);
    // no higher than 34rem, inside the window
    expect(b.height).toBeLessThanOrEqual(544 + 1);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(1100);
    await page.screenshot({ path: `${SHOTS}/dialog-side-desktop-1100.png` });
    await expect(sources(dialog)).toHaveCount(2);
    await expect(sources(dialog).nth(0)).toContainText('Rookie Source • Lv.3');
  });
});

test.describe('linked cards and live lists', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('LINKED CARDS: summed link DP and effects (last attached first), own and opponent', async ({
    page,
  }) => {
    await open(page);
    const details = panel(page);
    await cardImg(page, mine.at(-1)!.uid).hover();
    await expect(linkedBox(details)).toHaveCount(1);
    await expect(linkedBox(details)).toContainText('LINKED CARDS');
    await expect(linkedBox(details).getByTestId('linked-dp')).toHaveText('+ 3000 DP');
    const text = (await linkedBox(details).innerText()).replace(/\s+/g, ' ');
    expect(text.indexOf('Link two text.')).toBeLessThan(text.indexOf('Link one text.'));
    // placed after the rule box and before DIGIVOLUTION CARDS
    const kinds = await details
      .locator('[data-effect-box]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-effect-box')));
    expect(kinds.indexOf('linked')).toBe(kinds.indexOf('digivolution') - 1);

    await page.mouse.move(5, 5);
    await cardImg(page, opp.battleArea[0]!.cards[1]!.uid).hover();
    await expect(linkedBox(details).getByTestId('linked-dp')).toHaveText('+ 2000 DP');
    await expect(linkedBox(details)).toContainText('Link one text.');

    // no linked cards / under card / breeding top: no box
    for (const uid of [own.battleArea[1]!.cards[0]!.uid, own.breedingArea!.cards[1]!.uid]) {
      await page.mouse.move(5, 5);
      await cardImg(page, uid).hover();
      await expect(details.getByRole('heading')).toBeVisible();
      await expect(linkedBox(details)).toHaveCount(0);
    }
    await page.mouse.move(5, 5);
    await hoverVisible(page, mine[2]!.uid);
    await expect(details.getByRole('heading', { name: 'Rookie Source' })).toBeVisible();
    await expect(linkedBox(details)).toHaveCount(0);
  });

  test('leaving a hover falls back to the selected card, never a stale list (#98 a)', async ({
    page,
  }) => {
    await open(page);
    const details = panel(page);
    // select an under card of the own stack (sources and links exist there)
    await hoverVisible(page, mine[2]!.uid);
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(5, 5);
    await expect(details.getByRole('heading', { name: 'Rookie Source' })).toBeVisible();
    await expect(box(details)).toHaveCount(0);
    // hover the opponent top, leave again: back to the selected card without lists
    await cardImg(page, opp.battleArea[0]!.cards[1]!.uid).hover();
    await expect(sources(details)).toHaveCount(1);
    await page.mouse.move(5, 5);
    await expect(details.getByRole('heading', { name: 'Rookie Source' })).toBeVisible();
    await expect(box(details)).toHaveCount(0);
    await expect(linkedBox(details)).toHaveCount(0);
  });

  test('the shown lists follow stack changes (#98 b)', async ({ page }) => {
    await open(page);
    const details = panel(page);
    const top = opp.battleArea[0]!.cards[1]!;
    await cardImg(page, top.uid).click();
    await page.mouse.move(5, 5);
    await expect(sources(details)).toHaveCount(1);
    await expect(linkedBox(details)).toHaveCount(1);
    // the room resyncs: one more source under the top, the linked card gone
    const o1 = opp.battleArea[0]!;
    const changed: GameState = {
      ...STATE,
      players: [
        {
          ...opp,
          battleArea: [{ ...o1, cards: [o1.cards[0]!, inst('IE-EGG', 0), top], linked: [] }],
        },
        own,
      ],
    };
    await page.evaluate(
      (snap) =>
        (
          globalThis as unknown as {
            __drasilGameRoom: { handlers: { onSnapshot(s: unknown): void } };
          }
        ).__drasilGameRoom.handlers.onSnapshot(snap),
      { seq: 10, state: changed },
    );
    await expect(sources(details)).toHaveCount(2);
    await expect(sources(details).nth(0)).toContainText('Egg Source • Lv.2');
    await expect(linkedBox(details)).toHaveCount(0);
  });
});
