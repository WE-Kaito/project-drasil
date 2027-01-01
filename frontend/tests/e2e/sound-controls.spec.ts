import { expect, test, type Page } from '@playwright/test';
import { SHOTS, loggedIn, startGame } from './gameFixtures';

/**
 * The sound button's popover: SFX volume and, below it, the radio (ADR-077; one button since
 * human 2027-01-01). Playwright never plays audio: `play()` is stubbed
 * (resolves, records the source) so the radio's state can be driven without sound.
 */
const stubPlay = (page: Page, { blockAutoplay = false } = {}) =>
  page.addInitScript((block) => {
    type Media = { getAttribute(name: string): string | null; currentTime: number };
    const g = globalThis as unknown as {
      __plays: string[];
      __playTimes: number[];
      __audio: Media | null;
      HTMLMediaElement: { prototype: { play: (this: Media) => Promise<void> } };
    };
    g.__plays = [];
    g.__playTimes = [];
    g.__audio = null;
    g.HTMLMediaElement.prototype.play = function play(this: Media) {
      g.__audio = this;
      // The autoplay policy: without a user activation `play()` rejects.
      const nav = navigator as unknown as { userActivation: { isActive: boolean } };
      if (block && !nav.userActivation.isActive) {
        return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      }
      g.__plays.push(this.getAttribute('src') ?? '');
      g.__playTimes.push(this.currentTime);
      return Promise.resolve();
    };
  }, blockAutoplay);
const plays = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __plays: string[] }).__plays);
const playTimes = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __playTimes: number[] }).__playTimes);
const audioTime = (page: Page) =>
  page.evaluate(
    () =>
      (globalThis as unknown as { __audio: { currentTime: number } | null }).__audio?.currentTime,
  );
/** "Advances" the stubbed playback: a seek on the radio's element once its metadata loaded. */
const seekTo = async (page: Page, seconds: number) => {
  await expect
    .poll(() =>
      page.evaluate((s) => {
        const a = (
          globalThis as unknown as { __audio: { currentTime: number; readyState: number } }
        ).__audio;
        if (a.readyState < 1) return false;
        a.currentTime = s;
        return true;
      }, seconds),
    )
    .toBe(true);
};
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
    const button = page.getByRole('banner').getByTestId('sound-button');
    await expect(button).toHaveAttribute('data-level', 'high');
    await button.click();
    const popover = page.getByTestId('sound-popover');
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
    await expect(page.getByTestId('sound-button')).toHaveAttribute('data-level', 'high');
    await page.getByTestId('sound-button').click();
    await expect(page.getByRole('slider', { name: 'Sound effects volume' })).toHaveAttribute(
      'aria-valuenow',
      '99',
    );
    await page.getByRole('slider', { name: 'Sound effects volume' }).press('Home');
    await expect(page.getByTestId('sound-button')).toHaveAttribute('data-level', 'off');
    await expect(page.getByTestId('sfx-volume-value')).toHaveText('Muted');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sound-popover')).toHaveCount(0);
  });

  test('the popover clears the header glass and a slider drag leaves the header untouched', async ({
    page,
  }) => {
    await page.goto('/decks');
    await page.getByTestId('sound-button').click();
    const header = (await page.getByRole('banner').boundingBox())!;
    // no glass-on-glass row: the popover starts below the header's bottom edge
    expect((await page.getByTestId('sound-popover').boundingBox())!.y).toBeGreaterThanOrEqual(
      header.y + header.height,
    );
    // let the button's hover / press animation settle first
    await page.mouse.move(0, 600);
    await page.waitForTimeout(500);
    // a string script: the e2e tsconfig has no DOM lib
    await page.evaluate(`(() => {
      window.__headerMutations = 0;
      new MutationObserver((records) => {
        // framer-motion's buttons rewrite their inline transform once on the global pointerup
        window.__headerMutations += records.filter((r) => r.attributeName !== 'style').length;
      }).observe(document.querySelector('header'), {
        subtree: true,
        attributes: true,
        childList: true,
        characterData: true,
      });
    })()`);
    const track = page.getByTestId('sfx-volume').locator('.touch-none');
    const box = (await track.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.9, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(box.x + box.width * (0.9 - i * 0.025), y);
    await page.mouse.up();
    await expect(page.getByTestId('sfx-volume-value')).not.toHaveText('80 %');
    // 80 % → ~65 % stays "high": not one DOM change in the header
    expect(await page.evaluate('window.__headerMutations')).toBe(0);
  });

  test('the old "on" flag migrates to 80 %', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('drasil.sfxEnabled', 'true'));
    await page.goto('/decks');
    await page.getByTestId('sound-button').click();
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

  test('no radio button; the section stands below the sound effects; the badge also when muted', async ({
    page,
  }) => {
    await page.goto('/decks');
    const button = page.getByTestId('sound-button');
    await expect(page.getByRole('banner').getByRole('button', { name: /radio/i })).toHaveCount(0);
    await expect(button).toHaveAccessibleName('Sound');
    await button.click();
    const popover = page.getByTestId('sound-popover');
    const section = popover.getByRole('region', { name: 'Radio' });
    await expect(section.getByRole('heading', { name: 'Radio' }).locator('svg')).toHaveAttribute(
      'data-icon',
      'radio',
    );
    const sfx = (await popover.getByTestId('sfx-volume').boundingBox())!;
    const line = (await popover.getByRole('separator').boundingBox())!;
    expect(line.y).toBeGreaterThanOrEqual(sfx.y + sfx.height);
    expect((await section.boundingBox())!.y).toBeGreaterThan(line.y);

    await section.getByRole('button', { name: 'Play' }).click();
    const badge = button.getByTestId('radio-badge');
    await expect(badge).toHaveAttribute('data-icon', 'radio');
    await expect(badge).toHaveCSS('color', 'rgb(95, 246, 255)');
    await expect(button).toHaveAccessibleName(/^Sound, radio playing ./);

    // sound effects muted: the button is red, the badge keeps its own colour
    await popover.getByRole('slider', { name: 'Sound effects volume' }).press('Home');
    await expect(button).toHaveAttribute('data-level', 'off');
    await expect(button).toHaveCSS('color', 'rgb(190, 39, 85)');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveCSS('color', 'rgb(95, 246, 255)');
    await expect(button).toHaveAccessibleName(/^Sound, effects muted, radio playing ./);

    // closing the popover does not stop it; pausing removes the badge
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await expect(button).toHaveAttribute('data-playing', 'true');
    await expect(badge).toBeVisible();
    expect(await plays(page)).toHaveLength(1);
    await button.click();
    await section.getByRole('button', { name: 'Pause' }).click();
    await expect(badge).toHaveCount(0);
    await expect(button).toHaveAccessibleName('Sound, effects muted');
  });

  test('controls: play / pause, next, playlist select, volume + mute, the music badge', async ({
    page,
  }) => {
    await page.goto('/decks');
    const button = page.getByRole('banner').getByTestId('sound-button');
    await expect(button).toHaveAttribute('data-playing', 'false');
    await expect(page.getByTestId('radio-badge')).toHaveCount(0);
    // never autoplays
    expect(await plays(page)).toEqual([]);

    await button.click();
    const menu = page.getByTestId('sound-popover');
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

    // volume / mute / playlist persist; paused before the reload → no resume
    await page.reload();
    await expect(page.getByTestId('sound-button')).toHaveAttribute('data-playing', 'false');
    await page.waitForTimeout(300);
    expect(await plays(page)).toEqual([]);
    await page.getByTestId('sound-button').click();
    await expect(page.getByRole('slider', { name: 'Radio volume' })).toHaveAttribute(
      'aria-valuenow',
      '51',
    );
  });

  test('a reload resumes the same track at the saved second and keeps playing', async ({
    page,
  }) => {
    await page.goto('/decks');
    await page.getByTestId('sound-button').click();
    await page.getByTestId('sound-popover').getByRole('button', { name: 'Next track' }).click();
    await page.getByTestId('sound-popover').getByRole('button', { name: 'Play' }).click();
    const title = await page.getByTestId('radio-title').textContent();
    const [src] = await plays(page);
    await seekTo(page, 42);
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    await expect(page.getByTestId('sound-button')).toHaveAttribute('data-playing', 'true');
    expect(await plays(page)).toEqual([src]);
    await expect.poll(() => audioTime(page)).toBeCloseTo(42, 0);
    await page.getByTestId('sound-button').click();
    await expect(page.getByTestId('radio-title')).toHaveText(title!);
    await expect(page.getByTestId('sound-popover').getByText('2 / 12')).toBeVisible();
    const saved = JSON.parse((await stored(page, 'drasil.radioResume'))!);
    expect(saved).toMatchObject({ playing: true, pos: 1 });
  });

  test('after a reload play() starts at the saved second', async ({ page }) => {
    await page.goto('/decks');
    await page.getByTestId('sound-button').click();
    await page.getByTestId('sound-popover').getByRole('button', { name: 'Play' }).click();
    await seekTo(page, 17);
    await page.reload();
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    expect((await playTimes(page))[0]).toBeCloseTo(17, 0);
  });

  test('a stale resume entry (> 30 min) does not autoplay', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'drasil.radioResume',
        JSON.stringify({
          playing: true,
          playlist: 'sadgatomon',
          order: Array.from({ length: 12 }, (_, i) => i),
          pos: 4,
          time: 30,
          savedAt: Date.now() - 31 * 60 * 1000,
        }),
      );
    });
    await page.goto('/decks');
    await expect(page.getByTestId('sound-button')).toBeVisible();
    await page.waitForTimeout(500);
    await page.mouse.click(5, 600);
    await page.waitForTimeout(300);
    expect(await plays(page)).toEqual([]);
    await expect(page.getByTestId('sound-button')).toHaveAttribute('data-playing', 'false');
  });

  test('open header menus stay put while the opening button lifts on hover / press', async ({
    page,
  }) => {
    await page.goto('/decks');
    const banner = page.getByRole('banner');
    for (const [buttonId, menuId] of [
      ['sound-button', 'sound-popover'],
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
    await page.getByTestId('sound-button').click();
    await page.getByTestId('sound-popover').getByRole('button', { name: 'Play' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('sound-button')).toHaveAttribute('data-playing', 'true');
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    expect(await plays(page)).toHaveLength(1);
  });

  test('game shell: the sound button sits in the /playground page bar and works there', async ({
    page,
  }) => {
    await startGame(page, 'own');
    const button = page.getByRole('navigation', { name: 'Page' }).getByTestId('sound-button');
    await expect(button).toBeVisible();
    await expect(page.getByRole('button', { name: /radio/i })).toHaveCount(0);
    await expect(page.getByRole('banner')).toHaveCount(0);
    await button.click();
    await expect(page.getByRole('slider', { name: 'Sound effects volume' })).toBeVisible();
    await page.getByTestId('radio-section').getByRole('button', { name: 'Play' }).click();
    await expect(button.getByTestId('radio-badge')).toBeVisible();
  });
});

test.describe('radio, autoplay blocked', () => {
  test('the resume waits for the first click anywhere, then plays from the saved second', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loggedIn(page);
    await stubPlay(page, { blockAutoplay: true });
    await page.goto('/decks');
    await page.getByTestId('sound-button').click();
    await page.getByTestId('sound-popover').getByRole('button', { name: 'Play' }).click();
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    await seekTo(page, 25);

    await page.reload();
    await expect(page.getByTestId('sound-button')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('radio-badge')).toHaveCount(0);
    expect(await plays(page)).toEqual([]);

    await page.mouse.click(5, 600);
    await expect(page.getByTestId('radio-badge')).toBeVisible();
    expect(await plays(page)).toHaveLength(1);
    await expect.poll(() => audioTime(page)).toBeCloseTo(25, 0);
  });
});

test.describe('screenshots', () => {
  for (const theme of ['digital', 'nature'])
    for (const width of [1440, 390])
      test(`sound popover, ${theme}, ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: width > 500 ? 900 : 844 });
        await page.addInitScript((t) => localStorage.setItem('drasil.theme', t), theme);
        await loggedIn(page);
        await stubPlay(page);
        await page.goto('/decks');
        const button = page.getByTestId('sound-button');
        const b = (await button.boundingBox())!;
        const badgeShot = async (state: string) => {
          await page.mouse.move(0, 600);
          await page.waitForTimeout(300);
          await page.screenshot({
            path: `${SHOTS}/sound-badge-${state}-${theme}-${width}.png`,
            clip: { x: b.x - 24, y: b.y - 8, width: b.width + 48, height: b.height + 16 },
          });
        };

        await button.click();
        const menu = page.getByTestId('sound-popover');
        await menu.getByRole('button', { name: 'Play' }).click();
        const box = (await menu.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        await page.screenshot({ path: `${SHOTS}/sound-popover-${theme}-${width}.png` });
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('radio-badge')).toBeVisible();
        await badgeShot('normal');
        await button.click();
        await page.getByRole('slider', { name: 'Sound effects volume' }).press('Home');
        await page.keyboard.press('Escape');
        await badgeShot('muted');
      });
});
