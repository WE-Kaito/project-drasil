import { deckStatistics, indexCards, type Modifiers, allowedFormats } from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';
import { APPMON, CARDS, FIXTURE_DECK, SHOTS, loggedIn, startGame } from './gameFixtures';

/*
 * Modifier dialogs (human 2026-10-30):
 * 1. The single-card dialog does not offer keyword tags the board already shows by itself
 *    (`detectStackKeywords`); a stored tag stays removable.
 * 2. Battle-area "Set Modifiers…" (divergence #78): DP / security attack added and markers set on
 *    every eligible top card (Digimon, tamers with DP; face up), one `modifyBattleArea`, one log line.
 */

const TAMER_DP = 'BT12-092';
const TAMER = 'ST7-12';
const GUILMON = 'BT1-009';

type Inst = { uid: string; cardId: string; faceUp: boolean; modifiers: Modifiers };
type Stack = { id: string; cards: Inst[]; linked: Inst[] };
type Game = {
  game: { players: [{ battleArea: Stack[]; deck: Inst[] }] };
  log: { entry: { kind: string } }[];
};

const send = (page: Page, action: Record<string, unknown>) =>
  page.evaluate((a) => {
    (
      globalThis as unknown as { __drasilGame: { sendAction: (x: unknown) => void } }
    ).__drasilGame.sendAction(a);
  }, action);
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        globalThis as unknown as { __drasilGame: { getState: () => unknown } }
      ).__drasilGame.getState() as Game,
  );
const me = async (page: Page) => (await state(page)).game.players[0];

/** Guilmon shows ＜Blocker＞ by itself; the deck also holds a plain tamer and a tamer with DP. */
async function routes(page: Page) {
  const cards = CARDS.map((c) =>
    c.uniqueCardNumber === GUILMON ? { ...c, mainEffect: '＜Blocker＞' } : c,
  );
  cards.push({
    ...cards.find((c) => c.uniqueCardNumber === TAMER)!,
    uniqueCardNumber: TAMER_DP,
    cardNumber: TAMER_DP,
    name: 'Tamer with DP',
  });
  const main = [
    ...Array<string>(30).fill(GUILMON),
    ...Array<string>(10).fill(APPMON),
    ...Array<string>(5).fill(TAMER),
    ...Array<string>(5).fill(TAMER_DP),
  ];
  const deck = {
    ...FIXTURE_DECK,
    main,
    statistics: deckStatistics(main, FIXTURE_DECK.egg, indexCards(cards)),
    allowedFormats: allowedFormats({ main, egg: FIXTURE_DECK.egg }, indexCards(cards)),
  };
  await page.route('**/api/cards', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cards) }),
  );
  await page.route('**/api/decks', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([deck]) }),
  );
}

/** A deck card (not yet used) of `cardId` onto a new stack or onto `stackId`. */
async function place(
  page: Page,
  cardId: string,
  used: Set<string>,
  opts: { stackId?: string; faceUp?: boolean } = {},
) {
  const c = (await me(page)).deck.find((x) => x.cardId === cardId && !used.has(x.uid))!;
  used.add(c.uid);
  await send(page, {
    type: 'moveCard',
    seat: 0,
    uid: c.uid,
    to: opts.stackId
      ? { kind: 'stack', stackId: opts.stackId, position: 'top' }
      : { kind: 'newStack' },
    faceUp: opts.faceUp ?? true,
  });
  return c.uid;
}

async function battleMenu(page: Page) {
  const area = (await page.getByTestId('battle-area').boundingBox())!;
  await page.mouse.click(area.x + area.width - 12, area.y + area.height - 12, { button: 'right' });
  return page.getByRole('menu', { name: 'Battle area' });
}

test.describe('modifier dialogs', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test.beforeEach(async ({ page }) => {
    await loggedIn(page);
    await routes(page);
    await startGame(page, 'own');
  });

  test('single card: keywords the card shows by itself are not offered; a stored one stays removable', async ({
    page,
  }) => {
    const used = new Set<string>();
    const g = await place(page, GUILMON, used);
    const t = await place(page, TAMER_DP, used);
    const open = async (uid: string) => {
      await page
        .locator(`[data-testid="battle-area"] [data-uid="${uid}"]`)
        .click({ button: 'right' });
      await page.getByRole('menu', { name: 'Field card' }).getByText('Set Modifiers…').click();
      return page.getByRole('dialog', { name: 'Modifiers', exact: true });
    };
    const tags = (dialog: ReturnType<Page['getByRole']>) =>
      dialog.getByRole('group', { name: 'Add Keyword Tag' });

    let dialog = await open(g);
    await expect(tags(dialog).getByRole('button', { name: 'Evade', exact: true })).toBeVisible();
    await expect(tags(dialog).getByRole('button', { name: 'Blocker', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    // A tamer shows no detected keywords: Blocker is offered there.
    dialog = await open(t);
    await expect(tags(dialog).getByRole('button', { name: 'Blocker', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    // An older stored Blocker tag: listed under the active keywords and removable, not addable.
    const top = (await me(page)).battleArea[0]!.cards[0]!;
    await send(page, {
      type: 'setModifiers',
      seat: 0,
      uid: g,
      modifiers: { ...top.modifiers, keywords: ['Blocker'] },
    });
    dialog = await open(g);
    const active = dialog.getByLabel('Active keywords');
    await expect(active.getByRole('button', { name: 'Blocker ✕' })).toBeVisible();
    await expect(tags(dialog).getByRole('button', { name: 'Blocker', exact: true })).toHaveCount(0);
    await active.getByRole('button', { name: 'Blocker ✕' }).click();
    await dialog.getByRole('button', { name: 'SAVE VALUES' }).click();
    await expect
      .poll(async () => (await me(page)).battleArea[0]!.cards[0]!.modifiers.keywords)
      .toEqual([]);

    // Steps never submit the form (the glass button defaults to type=submit): two steps, then save.
    dialog = await open(g);
    await dialog.getByRole('button', { name: 'DP plus' }).click();
    await dialog.getByRole('button', { name: 'DP plus' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('output').first()).toHaveText('+2000');
    await dialog.getByRole('button', { name: 'SAVE VALUES' }).click();
    await expect
      .poll(async () => (await me(page)).battleArea[0]!.cards[0]!.modifiers.plusDp)
      .toBe(2000);
  });

  test('battle area: Set Modifiers adds to every eligible top card, nothing else', async ({
    page,
  }) => {
    // Empty battle area: the entry is disabled.
    await expect(
      (await battleMenu(page)).getByRole('menuitem', { name: 'Set Modifiers…' }),
    ).toBeDisabled();
    await expect(
      page
        .getByRole('menu', { name: 'Battle area' })
        .getByRole('menuitem', { name: 'Clear Modifiers' }),
    ).toBeDisabled();
    await page.keyboard.press('Escape');

    const used = new Set<string>();
    const source = await place(page, GUILMON, used);
    const stackA = (await me(page)).battleArea[0]!.id;
    const topA = await place(page, GUILMON, used, { stackId: stackA });
    const tamer = await place(page, TAMER, used);
    // Only a plain tamer would not be enough, but stack A is there.
    const tamerDp = await place(page, TAMER_DP, used);
    const down = await place(page, GUILMON, used, { faceUp: false });
    const withLink = await place(page, GUILMON, used);
    const linkStack = (await me(page)).battleArea.at(-1)!.id;
    const app = (await me(page)).deck.find((x) => x.cardId === APPMON)!.uid;
    await send(page, { type: 'attachLinked', seat: 0, uid: app, stackId: linkStack });
    await send(page, {
      type: 'setModifiers',
      seat: 0,
      uid: topA,
      modifiers: { plusDp: 1000, plusSecurityAttacks: 0, keywords: ['TAUNT'], colors: ['Red'] },
    });
    await expect.poll(async () => (await me(page)).battleArea.length).toBe(5);

    await (await battleMenu(page)).getByRole('menuitem', { name: 'Set Modifiers…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifiers for all digimon in Battle Area' });
    await expect(dialog).toBeVisible();
    // Only DP, security attack and the three markers: no colours, no keyword tags.
    await expect(dialog.getByRole('button', { name: 'Red' })).toHaveCount(0);
    await expect(dialog.getByText('Add Keyword Tag')).toHaveCount(0);
    await expect(dialog.getByTestId('battle-mods-count')).toContainText('3 cards');
    const save = dialog.getByRole('button', { name: 'SAVE VALUES' });
    await expect(save).toBeDisabled();
    await dialog.getByRole('button', { name: 'DP plus' }).click();
    await dialog.getByRole('button', { name: 'DP plus' }).click();
    await dialog.getByRole('button', { name: 'Security Attack plus' }).click();
    const marker = (name: string) => dialog.getByRole('group', { name });
    await expect(marker('Taunted').getByRole('button', { name: 'Leave' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await marker('Sick').getByRole('button', { name: 'Mark', exact: true }).click();
    await marker('Taunted').getByRole('button', { name: 'Unmark' }).click();
    await page.screenshot({ path: `${SHOTS}/battle-modifiers.png` });
    const logBefore = (await state(page)).log.length;
    await save.click();
    await expect(dialog).toHaveCount(0);

    await expect.poll(async () => (await state(page)).log.length).toBe(logBefore + 1);
    const s = await state(page);
    expect(s.log.at(-1)!.entry.kind).toBe('modifyMany');
    const all = new Map(
      s.game.players[0].battleArea
        .flatMap((x) => [...x.cards, ...x.linked])
        .map((c) => [c.uid, c.modifiers]),
    );
    expect(all.get(topA)).toMatchObject({
      plusDp: 3000,
      plusSecurityAttacks: 1,
      keywords: ['SICK'],
    });
    expect(all.get(tamerDp)).toMatchObject({
      plusDp: 2000,
      plusSecurityAttacks: 1,
      keywords: ['SICK'],
    });
    expect(all.get(withLink)).toMatchObject({
      plusDp: 2000,
      plusSecurityAttacks: 1,
      keywords: ['SICK'],
    });
    for (const uid of [source, tamer, down, app])
      expect(all.get(uid)).toMatchObject({ plusDp: 0, plusSecurityAttacks: 0, keywords: [] });
    await expect(page.getByTestId('log-entry').last()).toContainText(
      'DP +2000, Security Attack +1, Mark Sick 💫, Unmark Taunt 💢',
    );

    // Clear Modifiers (human 2026-10-30): the single-card reset on every eligible top, one line.
    const sourceBefore = all.get(source);
    await (await battleMenu(page)).getByRole('menuitem', { name: 'Clear Modifiers' }).click();
    await expect.poll(async () => (await state(page)).log.length).toBe(logBefore + 2);
    const c = await state(page);
    expect(c.log.at(-1)!.entry.kind).toBe('clearMany');
    const cleared = new Map(
      c.game.players[0].battleArea
        .flatMap((x) => [...x.cards, ...x.linked])
        .map((x) => [x.uid, x.modifiers]),
    );
    for (const uid of [topA, tamerDp, withLink])
      expect(cleared.get(uid)).toMatchObject({ plusDp: 0, plusSecurityAttacks: 0, keywords: [] });
    expect(cleared.get(source)).toEqual(sourceBefore);
    await expect(page.getByTestId('log-entry').last()).toContainText(
      'at Battle Area ➟ Clear Modifiers',
    );
    // Nothing left to clear: disabled.
    await expect(
      (await battleMenu(page)).getByRole('menuitem', { name: 'Clear Modifiers' }),
    ).toBeDisabled();
  });

  test('"treated as" colours: a column centred on the left edge of the top card at half height (human 2026-12-25)', async ({
    page,
  }) => {
    const used = new Set<string>();
    const uid = await place(page, GUILMON, used);
    await send(page, {
      type: 'setModifiers',
      seat: 0,
      uid,
      modifiers: { plusDp: 0, plusSecurityAttacks: 0, keywords: [], colors: ['Blue', 'Green'] },
    });
    const badge = page.getByTestId('battle-area').getByTestId('badge-colors');
    await expect(badge).toHaveText('🔵🟢');
    const img = (await page.locator(`img[data-card-uid="${uid}"]`).boundingBox())!;
    const box = (await badge.boundingBox())!;
    // the badge's centre lies on the card's left edge, at half the card's height
    expect(Math.abs(box.x + box.width / 2 - img.x)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(box.y + box.height / 2 - (img.y + img.height / 2))).toBeLessThanOrEqual(0.5);
    // every dot is centred on the edge, one under the other
    const dots = await badge.locator('> span').evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { cx: r.x + r.width / 2, top: r.top, bottom: r.bottom };
      }),
    );
    expect(dots).toHaveLength(2);
    for (const d of dots) expect(Math.abs(d.cx - img.x)).toBeLessThanOrEqual(0.5);
    expect(dots[1]!.top).toBeGreaterThanOrEqual(dots[0]!.bottom);
    await page
      .getByTestId('battle-area')
      .screenshot({ path: `${SHOTS}/badge-colors-left-edge.png` });
  });
});
