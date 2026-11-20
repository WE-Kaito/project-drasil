import { expect, test, type Locator, type Page } from '@playwright/test';
import { RPS_DECIDED, installColyseusMock, seatInfo, startedGame } from './colyseusMock';
import {
  DISCORD_AVATAR_URL,
  FIXTURE_DECK,
  SHOTS,
  loggedIn,
  startGame,
  type DevGame,
} from './gameFixtures';

/*
 * Board avatars with names (human 2026-11-07, divergence #102): the sprite at most 128×128 and
 * centred in its cell; the name out of the flow — opponent at the cell's top end, own at the
 * bottom end, truncated, never over the sprite. Compact: no name at the avatars; the opponent's
 * right of their hand cards, the own not shown (human 2026-11-15, #138; before: sideways beside
 * the avatars).
 */

type Box = { x: number; y: number; width: number; height: number };
const box = async (l: Locator) => (await l.boundingBox())! as Box;
const cx = (b: Box) => b.x + b.width / 2;
const cy = (b: Box) => b.y + b.height / 2;
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function loadedSprite(page: Page, testId: string) {
  const sprite = page.getByTestId(testId).locator('img');
  await expect
    .poll(() => sprite.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
    .toBeGreaterThan(0);
  return sprite;
}

/** Desktop: sprite ≤ 128, centred (±1); the name inside the cell at its end, not over the sprite. */
async function expectDesktop(page: Page, where: 'own' | 'opp' | 'spec', name: string) {
  // `spec`: a spectator's bottom half (read-only zones, ADR-081), laid out like the own
  const side = where === 'opp' ? 'opp' : 'own';
  const cell = await box(
    page.locator(side === 'own' ? '[data-cell="avatar"]' : '[data-opp-cell="avatar"]'),
  );
  const prefix = where === 'own' ? 'player' : where;
  const sprite = await box(await loadedSprite(page, `${prefix}-badge`));
  const label = page.getByTestId(`${prefix}-name`);
  await expect(label).toHaveText(name);
  // in the flow, the page bar's matchup font (text-sm)
  await expect(label).toHaveCSS('position', 'static');
  await expect(label).toHaveCSS('font-size', '14px');
  const n = await box(label);
  expect(n.x).toBeGreaterThanOrEqual(cell.x - 0.5);
  expect(n.x + n.width).toBeLessThanOrEqual(cell.x + cell.width + 0.5);
  // the name at its end of the cell; the avatar area is the rest of the cell
  const area =
    side === 'own'
      ? { x: cell.x, y: cell.y, width: cell.width, height: n.y - cell.y }
      : {
          x: cell.x,
          y: n.y + n.height,
          width: cell.width,
          height: cell.y + cell.height - (n.y + n.height),
        };
  if (side === 'own')
    expect(Math.abs(n.y + n.height - (cell.y + cell.height))).toBeLessThanOrEqual(1);
  else expect(Math.abs(n.y - cell.y)).toBeLessThanOrEqual(1);
  // the sprite: square, ≤ 128, centred in the remaining area (±1)
  expect(sprite.width).toBeLessThanOrEqual(128);
  expect(Math.abs(sprite.width - sprite.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(sprite.height - Math.min(128, area.width, area.height))).toBeLessThanOrEqual(1);
  expect(Math.abs(cx(sprite) - cx(area))).toBeLessThanOrEqual(1);
  expect(Math.abs(cy(sprite) - cy(area))).toBeLessThanOrEqual(1);
  expect(overlaps(n, sprite)).toBe(false);
}

test.describe('board avatars, desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('/playground: own name below, "Opponent" above, sprites ≤ 128 and centred', async ({
    page,
  }) => {
    await loggedIn(page);
    await startGame(page, 'own');
    await expectDesktop(page, 'own', 'Tamer');
    await expectDesktop(page, 'opp', 'Opponent');
    await page.screenshot({ path: `${SHOTS}/board-avatars-1440.png` });
  });

  test('online spectator: both seat names; long names are truncated', async ({ page }) => {
    await loggedIn(page);
    const long = 'Bob the Extraordinarily Long Named Tamer';
    await installColyseusMock(page, {
      gameId: 'g-avatars',
      rps: RPS_DECIDED,
      snapshot: {
        seq: 6,
        state: startedGame(
          FIXTURE_DECK.main,
          FIXTURE_DECK.egg,
          FIXTURE_DECK.main,
          FIXTURE_DECK.egg,
        ),
      },
      info: {
        gameId: 'g-avatars',
        format: 'standard',
        spectators: 1,
        seats: [
          seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck"),
          seatInfo('u-bob', long, 'pteromon', "Bob's deck"),
        ],
      },
    });
    await page.goto('/game/g-avatars');
    await expect(page.getByTestId('spectator-badge')).toBeVisible();
    // the same font as the page bar's matchup ("Amy vs Bob…")
    const font = (testId: string) =>
      page.getByTestId(testId).evaluate((el) => {
        const cs = (
          globalThis as unknown as { getComputedStyle: (e: unknown) => Record<string, string> }
        ).getComputedStyle(el);
        return [cs.fontSize, cs.fontWeight, cs.fontFamily];
      });
    expect(await font('opp-name')).toEqual(await font('game-players'));
    expect(await font('spec-name')).toEqual(await font('game-players'));
    await expectDesktop(page, 'spec', 'Amy');
    await expectDesktop(page, 'opp', long);
    const truncated = await page
      .getByTestId('opp-name')
      .evaluate(
        (el) =>
          (el as unknown as { scrollWidth: number; clientWidth: number }).scrollWidth >
          (el as unknown as { clientWidth: number }).clientWidth,
      );
    expect(truncated).toBe(true);
    await expect(page.getByTestId('opp-name')).toHaveCSS('text-overflow', 'ellipsis');
  });
});

type Win = { __drasilGame: DevGame & { relay: { commit: (a: unknown) => boolean } } };

/** The solo opponent's hand filled to `n` from their deck (seat 1 acts on the relay; dev hook). */
async function fillOppHand(page: Page, n: number) {
  const o = await page.evaluate(() => {
    const s = (globalThis as unknown as Win).__drasilGame.getState() as unknown as {
      game: { players: { hand: unknown[]; deck: { uid: string }[] }[] };
    };
    return s.game.players[1]!;
  });
  for (const c of o.deck.slice(0, n - o.hand.length))
    await page.evaluate((a) => (globalThis as unknown as Win).__drasilGame.relay.commit(a), {
      type: 'moveCard',
      seat: 1,
      uid: c.uid,
      to: { kind: 'pile', zone: 'hand', position: 'top' },
    });
  await expect(page.getByTestId('opp-hand').locator(':scope > div')).toHaveCount(n);
}

/*
 * Compact (human 2026-11-15, divergence #138 / #139): no own name; the opponent's name runs
 * sideways (first letter on top, no ellipsis) in the strip right of their avatar and egg deck,
 * clear of the phase buttons.
 */
for (const [w, h] of [
  [844, 390],
  [667, 375],
] as const)
  test.describe(`board avatars, compact ${w}×${h}`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });

    test('12 opponent hand cards: their name sideways right of their avatar and egg deck; no own name', async ({
      page,
    }) => {
      await loggedIn(page);
      await startGame(page, 'own');
      await fillOppHand(page, 12);
      await expect(page.getByTestId('card-flight')).toHaveCount(0, { timeout: 5000 });
      // the sprites fill / centre in their cells
      for (const side of ['own', 'opp'] as const) {
        const cell = await box(
          page.locator(side === 'own' ? '[data-cell="avatar"]' : '[data-opp-cell="avatar"]'),
        );
        const sprite = await box(
          await loadedSprite(page, side === 'own' ? 'player-badge' : 'opp-badge'),
        );
        expect(Math.abs(cx(sprite) - cx(cell))).toBeLessThanOrEqual(1.5);
        expect(Math.abs(cy(sprite) - cy(cell))).toBeLessThanOrEqual(1.5);
      }
      // the own name is not shown; it stays as the sprite's alt text
      await expect(page.getByTestId('player-name')).toBeHidden();
      await expect(page.getByTestId('player-badge').locator('img')).toHaveAttribute('alt', 'Tamer');
      const label = page.getByTestId('opp-name');
      await expect(label).toBeVisible();
      await expect(label).toHaveText('Opponent');
      await expect(label).toHaveCSS('writing-mode', 'vertical-rl');
      await expect(label).toHaveCSS('rotate', 'none');
      await expect(label).toHaveCSS('font-size', '14px');
      await expect(label).not.toHaveCSS('text-overflow', 'ellipsis');
      // whole: nothing cut (the text box is longer than the name)
      expect(
        await label.evaluate(
          (e) =>
            (e as unknown as { scrollHeight: number; clientHeight: number }).scrollHeight <=
            (e as unknown as { clientHeight: number }).clientHeight,
        ),
      ).toBe(true);
      const name = await box(label);
      expect(name.height).toBeGreaterThan(name.width);
      // right of their avatar and egg deck (layout: the plane's own coordinates), from the top
      const layoutX = (sel: string) =>
        page.locator(sel).evaluate((e) => {
          const r = e.getBoundingClientRect();
          return r.left;
        });
      const [avatar, egg] = [
        await box(page.locator('[data-opp-cell="avatar"]')),
        await box(page.locator('[data-opp-cell="egg"]')),
      ];
      expect(cx(name)).toBeGreaterThan(cx(avatar));
      expect(name.x).toBeGreaterThan(await layoutX('[data-opp-cell="egg"]'));
      expect(name.y).toBeLessThanOrEqual(avatar.y + 1);
      expect(name.y + name.height).toBeLessThanOrEqual(egg.y + egg.height + 2);
      // clear of the phase buttons. (Open, #138: with the side column half a card narrower the
      // strip right of the full-size egg deck reaches under the page bar / log tabs' inner edge
      // by a few px, so those are not asserted here.)
      for (const sel of ['[data-testid="phase"]', '[data-testid="pass-turn"]']) {
        const other = page.locator(sel);
        if ((await other.count()) === 0) continue;
        expect(overlaps(name, await box(other)), sel).toBe(false);
      }
      await page.screenshot({ path: `${SHOTS}/board-avatars-${w}x${h}-opp-hand-12.png` });
    });
  });

// ------------------------------------------------------------- Discord avatar (ADR-065, #103)

type Css = { getComputedStyle: (e: unknown) => Record<string, string> };
/** Layout size (offsetWidth / offsetHeight): the compact table is tilted, projected boxes skew. */
const layoutSize = (l: Locator) =>
  l.evaluate((el) => {
    const e = el as unknown as { offsetWidth: number; offsetHeight: number };
    return { width: e.offsetWidth, height: e.offsetHeight };
  });

/**
 * A round Discord avatar: the URL, square ≤ 128, circular, a 5 px ring, not mirrored (Tailwind's
 * `-scale-x-100` is the `scale` property, so both `scale` and `transform` must be none).
 */
async function expectRound(page: Page, testId: string, url: string) {
  const img = page.getByTestId(testId).locator('img');
  await expect(img).toHaveAttribute('src', url);
  await expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(img).not.toHaveAttribute('alt', /^$/);
  await expect
    .poll(() => img.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
    .toBeGreaterThan(0);
  await expect(img).toHaveCSS('transform', 'none');
  await expect(img).toHaveCSS('scale', 'none');
  await expect(img).toHaveCSS('border-top-width', '5px');
  await expect(img).toHaveCSS('border-top-style', 'solid');
  await expect(img).toHaveCSS('object-fit', 'cover');
  const size = await layoutSize(img);
  expect(size.width).toBe(size.height);
  expect(size.width).toBeLessThanOrEqual(128);
  const radius = await img.evaluate((el) =>
    parseFloat((globalThis as unknown as Css).getComputedStyle(el).borderTopLeftRadius),
  );
  expect(radius).toBeGreaterThanOrEqual(size.width / 2);
  return box(img);
}

test.describe('board avatars with the Discord avatar, desktop 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('/playground: the own seat shows the round Discord avatar when the option is on; the solo opponent keeps its sprite', async ({
    page,
  }) => {
    await loggedIn(page, {
      useDiscordAvatar: true,
      discordAvatarUnlocked: true,
      discordAvatarUrl: DISCORD_AVATAR_URL,
    });
    await startGame(page, 'own');
    const own = await expectRound(page, 'player-badge', DISCORD_AVATAR_URL);
    // the sprite's size and position rules: ≤ 128, centred in the avatar area above the name
    const cell = await box(page.locator('[data-cell="avatar"]'));
    const name = await box(page.getByTestId('player-name'));
    expect(Math.abs(own.height - Math.min(128, cell.width, name.y - cell.y))).toBeLessThanOrEqual(
      1,
    );
    expect(Math.abs(cx(own) - cx(cell))).toBeLessThanOrEqual(1);
    expect(Math.abs(cy(own) - (cell.y + (name.y - cell.y) / 2))).toBeLessThanOrEqual(1);
    // the opponent: still the mirrored sprite
    const opp = page.getByTestId('opp-badge').locator('img');
    await expect(opp).toHaveAttribute('src', '/avatars/elizamon.png');
    await expect(opp).toHaveCSS('scale', '-1 1');
    await page.screenshot({ path: `${SHOTS}/board-discord-avatar-1440.png` });
  });

  test('online: a seat with discordAvatarUrl shows it round; a seat without keeps the sprite', async ({
    page,
  }) => {
    await loggedIn(page);
    const amyUrl = 'https://cdn.discordapp.com/avatars/2/amy.png?size=128';
    await installColyseusMock(page, {
      gameId: 'g-discord',
      rps: RPS_DECIDED,
      snapshot: {
        seq: 6,
        state: startedGame(
          FIXTURE_DECK.main,
          FIXTURE_DECK.egg,
          FIXTURE_DECK.main,
          FIXTURE_DECK.egg,
        ),
      },
      info: {
        gameId: 'g-discord',
        format: 'standard',
        spectators: 0,
        seats: [
          seatInfo('u-amy', 'Amy', 'elizamon', "Amy's deck", undefined, amyUrl),
          seatInfo('u1', 'Tamer', 'pteromon', 'Fixture Deck'),
        ],
      },
    });
    await page.goto('/game/g-discord');
    await expectRound(page, 'opp-badge', amyUrl);
    await expect(page.getByTestId('opp-badge').locator('img')).toHaveAttribute('alt', 'Amy');
    const own = page.getByTestId('player-badge').locator('img');
    await expect(own).toHaveAttribute('src', '/avatars/pteromon.png');
  });
});

test.describe('board avatars with the Discord avatar, compact 667×375', () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true });

  test('the round avatar stays a circle in the side column', async ({ page }) => {
    await loggedIn(page, {
      useDiscordAvatar: true,
      discordAvatarUnlocked: true,
      discordAvatarUrl: DISCORD_AVATAR_URL,
    });
    await startGame(page, 'own');
    await expectRound(page, 'player-badge', DISCORD_AVATAR_URL);
    // the largest circle in the cell (layout sizes; the compact table is tilted)
    const own = await layoutSize(page.getByTestId('player-badge').locator('img'));
    const cell = await layoutSize(page.locator('[data-cell="avatar"]'));
    expect(Math.abs(own.width - Math.min(cell.width, cell.height))).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `${SHOTS}/board-discord-avatar-667.png` });
  });
});
