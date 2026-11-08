import { expect, test, type Page } from '@playwright/test';
import { SHOTS, loggedIn, startGame } from './gameFixtures';

/**
 * SFX volume popover and the radio (ADR-077). Playwright never plays audio: `play()` is stubbed
 * (resolves, records the source) so the radio's state can be driven without sound.
 */
const stubPlay = (page: Page) =>
  page.addInitScript(() => {
    type Media = { getAttribute(name: string): string | null };
    const g = globalThis as unknown as {
      __plays: string[];
      HTMLMediaElement: { prototype: { play: (this: Media) => Promise<void> } };
    };
    g.__plays = [];
    g.HTMLMediaElement.prototype.play = function play(this: Media) {
      g.__plays.push(this.getAttribute('src') ?? '');
      return Promise.resolve();
    };
  });
const plays = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __plays: string[] }).__plays);
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key);

test.describe('SFX volume', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
  });

  test('the button opens a slider: default 80 %, changes persist across reloads, 0 % = off', async ({
    page,
  }) => {
    await page.goto('/decks');
    const button = page.getByRole('banner').getByTestId('sfx-button');
    await expect(button).toHaveAttribute('data-level', 'high');
    await button.click();
    const popover = page.getByTestId('sfx-popover');
    const slider = popover.getByRole('slider', { name: 'Sound effects volume' });
    await expect(slider).toHaveAttribute('aria-valuenow', '80');
    await expect(popover.getByTestId('sfx-volume-value')).toHaveText('80 %');

    // a click on the track jumps there
    const track = popover.getByTestId('sfx-volume').locator('.touch-none');
    const box = (await track.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.25, box.y + box.height / 2);
    const clicked = Number(await slider.getAttribute('aria-valuenow'));
    expect(clicked).toBeGreaterThan(15);
    expect(clicked).toBeLessThan(35);
    await expect(button).toHaveAttribute('data-level', 'low');

    await slider.focus();
    await slider.press('End');
    await slider.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuenow', '99');
    expect(await stored(page, 'drasil.sfxVolume')).toBe('99');

    await page.reload();
    await expect(page.getByTestId('sfx-button')).toHaveAttribute('data-level', 'high');
    await page.getByTestId('sfx-button').click();
    await expect(page.getByRole('slider', { name: 'Sound effects volume' })).toHaveAttribute(
      'aria-valuenow',
      '99',
    );
    await page.getByRole('slider', { name: 'Sound effects volume' }).press('Home');
    await expect(page.getByTestId('sfx-button')).toHaveAttribute('data-level', 'off');
    await expect(page.getByTestId('sfx-volume-value')).toHaveText('Muted');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sfx-popover')).toHaveCount(0);
  });

  test('the old "on" flag migrates to 80 %', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('drasil.sfxEnabled', 'true'));
    await page.goto('/decks');
    await page.getByTestId('sfx-button').click();
    await expect(page.getByRole('slider', { name: 'Sound effects volume' })).toHaveAttribute(
      'aria-valuenow',
      '80',
    );
  });
});

test.describe('radio', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await stubPlay(page);
  });

  test('controls: play / pause, next, playlist select, volume + mute, the music badge', async ({
    page,
  }) => {
    await page.goto('/decks');
    const button = page.getByRole('banner').getByTestId('radio-button');
    await expect(button).toHaveAttribute('data-playing', 'false');
    await expect(page.getByTestId('radio-badge')).toHaveCount(0);
    // never autoplays
    expect(await plays(page)).toEqual([]);

    await button.click();
    const menu = page.getByTestId('radio-popover');
    await expect(menu.getByTestId('radio-title')).not.toBeEmpty();
    await expect(menu.getByText('1 / 12')).toBeVisible();

    await menu.getByRole('button', { name: 'Play' }).click();
    await expect(menu.getByTestId('radio-play')).toHaveAttribute('data-playing', 'true');
    await expect(button).toHaveAttribute('data-playing', 'true');
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    const first = await menu.getByTestId('radio-title').textContent();
    expect((await plays(page))[0]).toMatch(/^\/music\/sadgatomon\/.+\.mp3$/);

    await menu.getByRole('button', { name: 'Next track' }).click();
    await expect(menu.getByText('2 / 12')).toBeVisible();
    await expect(menu.getByTestId('radio-title')).not.toHaveText(first!);
    await menu.getByRole('button', { name: 'Previous track' }).click();
    await expect(menu.getByTestId('radio-title')).toHaveText(first!);

    // playlist select: only Sadgatomon; choosing in its list keeps the radio menu open
    await menu.getByRole('combobox', { name: 'Playlist' }).click();
    const options = page.getByRole('listbox').getByRole('option');
    await expect(options).toHaveCount(1);
    await expect(options).toHaveText('SadGatomon · Lo-Fi Covers');
    await options.click();
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(menu).toBeVisible();

    // volume default 50 %, mute button beside it
    const volume = menu.getByRole('slider', { name: 'Radio volume' });
    await expect(volume).toHaveAttribute('aria-valuenow', '50');
    const mute = menu.getByTestId('radio-mute');
    await mute.click();
    await expect(mute).toHaveAttribute('aria-pressed', 'true');
    await volume.press('ArrowRight');
    await expect(volume).toHaveAttribute('aria-valuenow', '51');
    // moving the slider unmutes
    await expect(mute).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => stored(page, 'drasil.radio')).toContain('"volume":51');

    await menu.getByRole('button', { name: 'Pause' }).click();
    await expect(button).toHaveAttribute('data-playing', 'false');
    await expect(page.getByTestId('radio-badge')).toHaveCount(0);

    // volume / mute / playlist persist, the playing state does not
    await menu.getByRole('button', { name: 'Play' }).click();
    await page.reload();
    await expect(page.getByTestId('radio-button')).toHaveAttribute('data-playing', 'false');
    await page.getByTestId('radio-button').click();
    await expect(page.getByRole('slider', { name: 'Radio volume' })).toHaveAttribute(
      'aria-valuenow',
      '51',
    );
  });

  test('open header menus stay put while the opening button lifts on hover / press', async ({
    page,
  }) => {
    await page.goto('/decks');
    const banner = page.getByRole('banner');
    for (const [buttonId, menuId] of [
      ['radio-button', 'radio-popover'],
      ['sfx-button', 'sfx-popover'],
      ['friends-button', 'friends-panel'],
    ] as const) {
      const button = banner.getByTestId(buttonId);
      await button.click();
      const menu = page.getByTestId(menuId);
      await expect(menu).toBeVisible();
      await page.mouse.move(0, 400);
      await page.waitForTimeout(300);
      const rest = (await menu.boundingBox())!;
      await button.hover();
      await page.waitForTimeout(300);
      const hovered = (await menu.boundingBox())!;
      expect(Math.abs(hovered.y - rest.y)).toBeLessThan(0.5);
      expect(Math.abs(hovered.x - rest.x)).toBeLessThan(0.5);
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
    }
  });

  test('keeps playing across route changes', async ({ page }) => {
    await page.goto('/decks');
    await page.getByTestId('radio-button').click();
    await page.getByTestId('radio-popover').getByRole('button', { name: 'Play' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('radio-button')).toHaveAttribute('data-playing', 'true');
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    expect(await plays(page)).toHaveLength(1);
  });

  test('game shell: both buttons sit in the /test page bar and work there', async ({ page }) => {
    await startGame(page, 'own');
    const sfx = page.getByTestId('sfx-button');
    const radioButton = page.getByTestId('radio-button');
    await expect(sfx).toBeVisible();
    await expect(radioButton).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCount(0);
    await radioButton.click();
    await page.getByTestId('radio-popover').getByRole('button', { name: 'Play' }).click();
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    await page.keyboard.press('Escape');
    await sfx.click();
    await expect(page.getByRole('slider', { name: 'Sound effects volume' })).toBeVisible();
  });
});

test.describe('screenshots', () => {
  for (const width of [1440, 390]) {
    test(`header popovers at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
      await loggedIn(page);
      await stubPlay(page);
      await page.goto('/decks');

      await page.getByTestId('sfx-button').click();
      const sfx = page.getByTestId('sfx-popover');
      await expect(sfx).toBeVisible();
      const sfxBox = (await sfx.boundingBox())!;
      expect(sfxBox.x).toBeGreaterThanOrEqual(0);
      expect(sfxBox.x + sfxBox.width).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `${SHOTS}/sound-sfx-popover-${width}.png` });
      await page.keyboard.press('Escape');

      await page.getByTestId('radio-button').click();
      const menu = page.getByTestId('radio-popover');
      await menu.getByRole('button', { name: 'Play' }).click();
      const box = (await menu.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `${SHOTS}/sound-radio-popover-${width}.png` });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('radio-badge')).toBeVisible();
      const b = (await page.getByTestId('radio-button').boundingBox())!;
      await page.screenshot({
        path: `${SHOTS}/sound-radio-badge-${width}.png`,
        clip: { x: b.x - 24, y: b.y - 12, width: b.width + 48, height: b.height + 24 },
      });
    });
  }
});
