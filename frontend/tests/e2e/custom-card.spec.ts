import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.E2E_SHOTS;
const ART = '/backgrounds/digital-bg.jpg';
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

async function open(page: Page) {
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tamer) }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  await page.goto('/custom-card');
  await expect(page.getByRole('heading', { level: 1, name: 'Custom Card' })).toBeVisible();
}

const preview = (page: Page) => page.getByTestId('custom-card');
const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'Card type' }).getByRole('tab', { name });

/** The details pane under the preview (the app's `CardDetails` for the draft). */
const details = (page: Page) => page.getByTestId('custom-card-details');

/** Restarts with the sample card of `type` (tab + the Card panel's "New …" button). */
async function sample(page: Page, type: string) {
  await tab(page, type).click();
  await page.getByRole('button', { name: /^New / }).click();
}

test.describe('custom card creator', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('loads with a sample Digimon in card proportions', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('custom-card-name')).toHaveText('Greymon');
    await expect(page.getByTestId('custom-card-dp')).toContainText('4000');
    await expect(page.getByTestId('custom-card-cost')).toHaveText('5');
    await expect(page.getByTestId('custom-card-inherited')).toBeVisible();
    await expect(page.getByTestId('custom-card-art-placeholder')).toBeVisible();
    const box = (await page.getByTestId('custom-card-preview').boundingBox())!;
    expect(box.height / box.width).toBeCloseTo(88 / 63, 2);
    // the scaled card fills its frame and fits the upper pane in both directions
    const cardBox = (await preview(page).boundingBox())!;
    expect(Math.abs(cardBox.width - box.width)).toBeLessThan(1);
    const pane = (await page.getByTestId('custom-card-preview-pane').boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(pane.height + 1);
    expect(box.width).toBeLessThanOrEqual(pane.width + 1);
    // the details below show the draft; no JSON, no card search
    await expect(details(page)).toContainText('Greymon');
    await expect(details(page)).toContainText('Delete 1 of your opponent');
    await expect(page.getByRole('button', { name: 'Card JSON' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Import existing card' })).toHaveCount(0);
  });

  test('card type switches the inputs and the preview sections', async ({ page }) => {
    await open(page);
    await expect(page.getByLabel('DP', { exact: true })).toBeVisible();
    await expect(page.getByTestId('digivolve-rows')).toBeVisible();

    await tab(page, 'Tamer').click();
    await expect(preview(page)).toHaveAttribute('data-card-type', 'Tamer');
    await expect(page.getByLabel('DP', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Level', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('digivolve-rows')).toHaveCount(0);
    await expect(page.getByTestId('section-ace')).toHaveCount(0);
    await expect(page.getByTestId('custom-card-dp')).toHaveCount(0);
    await expect(page.getByTestId('custom-card-level')).toHaveCount(0);
    await expect(page.getByTestId('custom-card-type-label')).toHaveText('TAMER');
    // the Digimon's inherited effect does not carry over: plain Tamer frame (human 2026-11-16)
    await expect(preview(page)).toHaveAttribute('data-frame', 'tamer');
    await expect(details(page)).not.toContainText('DP:');
    await expect(details(page)).not.toContainText('This Digimon gets +1000 DP');

    await tab(page, 'Digi-Egg').click();
    await expect(page.getByTestId('custom-card-cost')).toHaveCount(0);
    await expect(page.getByTestId('custom-card-cost-egg')).toHaveCount(1);
    await expect(preview(page)).toHaveAttribute('data-frame', 'egg');
    await expect(page.getByLabel('Play cost', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Level', { exact: true })).toBeVisible();
    await expect(page.getByTestId('custom-card-level')).toHaveText('Lv.2');
    await expect(page.getByTestId('section-security')).toHaveCount(0);

    await tab(page, 'Option').click();
    await expect(page.getByTestId('custom-card-type-label')).toHaveText('OPTION');
    await expect(preview(page)).toHaveAttribute('data-frame', 'option');
    await expect(page.getByLabel('Use cost', { exact: true })).toBeVisible();
    await expect(page.getByTestId('section-optionColor')).toBeVisible();

    await tab(page, 'Digimon').click();
    await expect(page.getByTestId('custom-card-dp')).toBeVisible();
    await expect(page.getByTestId('section-ace')).toBeVisible();
    await expect(page.getByTestId('section-link')).toBeVisible();
  });

  test('edits reach the preview and the details live', async ({ page }) => {
    await open(page);
    await page.getByLabel('Name', { exact: true }).fill('MetalGreymon');
    await page.getByLabel('DP', { exact: true }).fill('7000');
    await page.getByLabel('Play cost', { exact: true }).fill('9');
    await page.getByLabel('Colour 1').selectOption('Blue');
    await expect(page.getByTestId('custom-card-name')).toHaveText('MetalGreymon');
    await expect(page.getByTestId('custom-card-dp')).toContainText('7000');
    await expect(page.getByTestId('custom-card-cost')).toHaveText('9');
    await expect(details(page).getByRole('heading', { name: 'MetalGreymon' })).toBeVisible();
    await expect(details(page)).toContainText('DP: 7000');
    await expect(details(page)).toContainText('Play: 9');
    await expect(details(page)).toContainText('Blue');

    // ASCII <Keyword> becomes the data's full-width form and renders as a keyword pill
    await page.getByLabel('Main effect', { exact: true }).fill('<Blocker> [On Play] Draw 1.');
    await expect(page.getByTestId('custom-card-main').locator('[data-keyword]')).toHaveText(
      'Blocker',
    );
    await expect(page.getByTestId('custom-card-main').locator('[data-chip="timing"]')).toHaveText(
      'On Play',
    );
    // the details follow every edit (no stale effect tokens) with the same markup
    await expect(details(page).locator('[data-keyword]')).toHaveText('Blocker');
    await expect(details(page)).toContainText('Draw 1.');
    await page.getByLabel('Main effect', { exact: true }).fill('<Blocker> [On Play] Draw 2.');
    await expect(details(page)).toContainText('Draw 2.');
    await expect(details(page)).not.toContainText('Draw 1.');

    // traits as tags
    await page.getByLabel('Traits', { exact: true }).fill('Cyborg');
    await page.getByLabel('Traits', { exact: true }).press('Enter');
    await expect(page.getByTestId('trait-tag')).toHaveCount(2);
    // card-creator's spelling: traits joined by "/" without spaces, parts by "|"
    await expect(page.getByTestId('custom-card-info')).toContainText('Dinosaur/Cyborg');
    await expect(details(page)).toContainText('Dinosaur | Cyborg');
  });

  test('multi-colour cards split band and cost circle', async ({ page }) => {
    await open(page);
    await expect(page.getByLabel('Colour 3')).toBeDisabled();
    await page.getByLabel('Colour 2').selectOption('Blue');
    await page.getByLabel('Colour 3').selectOption('Yellow');
    await expect(page.getByTestId('custom-card-band')).toHaveAttribute('data-colors', '3');
    await expect(page.getByTestId('custom-card-cost')).toHaveAttribute('data-colors', '3');
    await expect(details(page)).toContainText('RedBlueYellow');
    await page.getByLabel('Colour 2').selectOption('');
    await expect(page.getByTestId('custom-card-band')).toHaveAttribute('data-colors', '2');
    await expect(details(page)).toContainText('RedYellow');
  });

  test('digivolve conditions: add, share a circle, split by cost', async ({ page }) => {
    await open(page);
    await expect(page.getByTestId('custom-card-digivolve')).toHaveCount(1);
    await page.getByRole('button', { name: 'Add digivolve condition' }).click();
    await expect(page.getByTestId('digivolve-row')).toHaveCount(2);
    await page.getByLabel('Condition 2 colour').selectOption('Black');
    // same cost and level → one circle, two colours
    await expect(page.getByTestId('custom-card-digivolve')).toHaveCount(1);
    await expect(
      page.getByTestId('custom-card-digivolve').locator('[data-colors]'),
    ).toHaveAttribute('data-colors', '2');
    await page.getByLabel('Condition 2 cost').fill('4');
    await expect(page.getByTestId('custom-card-digivolve')).toHaveCount(2);
    await page.getByRole('button', { name: 'Remove condition 1' }).click();
    await expect(page.getByTestId('digivolve-row')).toHaveCount(1);
  });

  test('special sections: ACE and Link', async ({ page }) => {
    await open(page);
    await page.getByRole('switch', { name: 'ACE (Overflow)' }).click();
    await expect(page.getByTestId('custom-card-ace-emblem')).toBeVisible();
    await page.getByLabel('Overflow', { exact: true }).selectOption('3');
    await expect(page.getByTestId('custom-card-ace')).toContainText('-3');
    await expect(details(page)).toContainText('ACE-3');

    await page.getByRole('switch', { name: 'Link' }).click();
    await expect(page.getByTestId('custom-card-link-dp')).toContainText('+1000');
    await page.getByLabel('Link DP', { exact: true }).fill('2000');
    await expect(page.getByTestId('custom-card-link-dp')).toContainText('+2000');

    await page.getByRole('switch', { name: 'ACE (Overflow)' }).click();
    await expect(page.getByTestId('custom-card-ace-emblem')).toHaveCount(0);
    await expect(details(page)).not.toContainText('ACE-');
  });

  test('"New" restarts with the sample of the current type', async ({ page }) => {
    await open(page);
    await page.getByLabel('Name', { exact: true }).fill('Changed');
    await page.getByRole('button', { name: 'New Digimon' }).click();
    await expect(page.getByTestId('custom-card-name')).toHaveText('Greymon');
    await tab(page, 'Tamer').click();
    await page.getByRole('button', { name: 'New Tamer' }).click();
    await expect(page.getByTestId('custom-card-name')).toHaveText('Tai Kamiya');
    await expect(details(page)).toContainText('Tai Kamiya');
  });

  test('the special digivolve bubble is painted above the art', async ({ page }) => {
    await open(page);
    await page.getByLabel('Art image URL').fill(ART);
    await expect(page.getByTestId('custom-card-art').locator('img')).toHaveAttribute('src', ART);
    await page.getByRole('switch', { name: 'Special digivolve' }).click();
    const bubble = page.getByTestId('custom-card-special-digivolve');
    await expect(bubble).toBeVisible();
    // At a point in the bubble's padding (no text there), the bubble image must come before (=
    // above) the art in paint order; with the image behind the art it would come after it.
    const order = await bubble.evaluate((el) => {
      const img = el.querySelector('img')!;
      const doc = el.ownerDocument;
      const art = doc.querySelector('[data-testid="custom-card-art"] img')!;
      const r = el.getBoundingClientRect();
      const stack = doc.elementsFromPoint(r.left + 3, r.top + r.height / 2);
      return { img: stack.indexOf(img), art: stack.indexOf(art) };
    });
    expect(order.img).toBeGreaterThanOrEqual(0);
    expect(order.art).toBeGreaterThan(order.img);
  });

  test('art from a URL with position and zoom', async ({ page }) => {
    await open(page);
    await page.getByLabel('Art image URL').fill(ART);
    const img = page.getByTestId('custom-card-art').locator('img');
    await expect(img).toHaveAttribute('src', ART);
    await page.getByRole('slider', { name: 'Art zoom' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('custom-card-art')).toHaveCSS('--art-scale', '1.05');
  });
});

/** Computed font family of an element (runs in the page; the specs have no DOM types). */
const fontFamilyOf = (el: unknown) =>
  (
    globalThis as unknown as { getComputedStyle: (e: unknown) => { fontFamily: string } }
  ).getComputedStyle(el).fontFamily;

test.describe('effect texts: trimming, Cousine, fit (ADR-092)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const mainField = (page: Page) => page.getByLabel('Main effect', { exact: true });
  const shortLines = (n: number) =>
    Array.from({ length: n }, (_, i) => `[On Play] Draw ${i + 1}.`).join('\n');
  /** Client y of a canvas y (card-creator's 4141 units) on the preview card. */
  const canvasY = async (page: Page, y: number) => {
    const card = (await preview(page).boundingBox())!;
    return card.y + (y / 4141) * card.height;
  };

  test('blanks and empty lines are trimmed on blur', async ({ page }) => {
    await open(page);
    await mainField(page).fill('   [On Play] Draw 1.   \n\n  \t \n  Trash 1.  \n\n');
    // while typing the field keeps what was typed; the card already shows it tidy
    await expect(mainField(page)).toHaveValue('   [On Play] Draw 1.   \n\n  \t \n  Trash 1.  \n\n');
    await expect(page.getByTestId('custom-card-main').locator('br')).toHaveCount(1);
    await mainField(page).blur();
    await expect(mainField(page)).toHaveValue('[On Play] Draw 1.\nTrash 1.');
    // a typed space between words survives
    await mainField(page).fill('Draw  1. ');
    await mainField(page).blur();
    await expect(mainField(page)).toHaveValue('Draw  1.');
  });

  test('effect texts render in Cousine, name and numbers do not', async ({ page }) => {
    await open(page);
    await page.getByRole('switch', { name: 'Rule text' }).click();
    const family = (id: string) => page.getByTestId(id).evaluate(fontFamilyOf);
    for (const id of ['custom-card-main', 'custom-card-inherited', 'custom-card-rule'])
      expect(await family(id), id).toMatch(/^"?Cousine/);
    for (const id of ['custom-card-name', 'custom-card-number', 'custom-card-info'])
      expect(await family(id), id).not.toMatch(/Cousine/);
    // the faces really load (no fallback)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const { fonts } = (
            globalThis as unknown as { document: { fonts: { check: (f: string) => boolean } } }
          ).document;
          return ['700 17px Cousine', 'italic 400 13px Cousine'].every((f) => fonts.check(f));
        }),
      )
      .toBe(true);
  });

  test('the rule line of an ACE below Lv.6 stays above the name bar', async ({ page }) => {
    await open(page);
    await page.getByRole('switch', { name: 'ACE (Overflow)' }).click();
    await page.getByRole('switch', { name: 'Rule text' }).click();
    const rule = await page.getByTestId('custom-card-rule').boundingBox();
    const name = await page.getByTestId('custom-card-name').boundingBox();
    expect(rule!.y + rule!.height).toBeLessThanOrEqual(name!.y);
    if (SHOTS) await preview(page).screenshot({ path: `${SHOTS}/ace-rule.png` });
  });

  test('a 10-line main effect shifts up and stays inside the window', async ({ page }) => {
    await open(page);
    const before = (await page.getByTestId('custom-card-main').boundingBox())!;
    await mainField(page).fill(shortLines(10));
    const main = page.getByTestId('custom-card-main');
    // the bottom edge of the art window (Digimon: the border's top edge, canvas y 3152)
    const limit = await canvasY(page, 3152);
    await expect
      .poll(async () => (await main.boundingBox())!.y + (await main.boundingBox())!.height)
      .toBeLessThanOrEqual(limit);
    const box = (await main.boundingBox())!;
    expect(box.y).toBeLessThan(before.y);
    const card = (await preview(page).boundingBox())!;
    expect(box.y).toBeGreaterThan(card.y);
    expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
  });

  test('a main effect over 7 lines shows the hint and blocks Save', async ({ page }) => {
    await open(page);
    const save = page.getByTestId('custom-card-save');
    await expect(save).toBeEnabled();
    // 7 rendered lines fit
    await mainField(page).fill(shortLines(7));
    await expect(page.getByTestId('custom-card-overflow-mainEffect')).toHaveCount(0);
    await expect(save).toBeEnabled();
    await mainField(page).fill(shortLines(8));
    const hint = page.getByTestId('custom-card-overflow-mainEffect');
    await expect(hint).toHaveText('Main effect is too long: at most 7 lines on the card.');
    await expect(mainField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(save).toBeDisabled();
    await expect(page.getByTestId('custom-card-main').locator('..')).toHaveAttribute(
      'data-density',
      'tight',
    );
    // back under the limit: hint gone, Save usable again
    await mainField(page).fill(shortLines(3));
    await expect(hint).toHaveCount(0);
    await expect(save).toBeEnabled();
  });

  test('a long main effect steps down in size before it is too long', async ({ page }) => {
    await open(page);
    const box = page.getByTestId('custom-card-main').locator('..');
    await expect(box).toHaveAttribute('data-density', 'normal');
    // ~8 lines at the normal size, fewer at a smaller one
    await mainField(page).fill(
      Array.from(
        { length: 4 },
        () => '[On Play] Delete 1 of your opponent’s Digimon with 4000 DP or less.',
      ).join('\n'),
    );
    await expect(box).not.toHaveAttribute('data-density', 'normal');
    await expect(page.getByTestId('custom-card-overflow-mainEffect')).toHaveCount(0);
  });

  test('a too long inherited effect shows its hint', async ({ page }) => {
    await open(page);
    const field = page.getByRole('textbox', { name: 'Inherited effect' });
    await field.fill(shortLines(8));
    await expect(page.getByTestId('custom-card-overflow-inheritedEffect')).toHaveText(
      'Inherited effect is too long: it does not fit its box on the card.',
    );
    await expect(page.getByTestId('custom-card-inherited')).toHaveAttribute(
      'data-density',
      'tight',
    );
    await expect(page.getByTestId('custom-card-save')).toBeDisabled();
    await field.fill('[Your Turn] This Digimon gets +1000 DP.');
    await expect(page.getByTestId('custom-card-overflow-inheritedEffect')).toHaveCount(0);
  });
});

test.describe('number, credit and Save (ADR-090)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const ART_URL = 'https://images.example.com/art.png';
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

  /** Mocks the art check; returns the request bodies it saw. */
  async function mockVerify(page: Page, answer: { status?: number; body: unknown }) {
    const seen: unknown[] = [];
    await page.route('**/api/custom-cards/verify-image', async (route) => {
      seen.push(route.request().postDataJSON());
      // a short delay: the pending state is observable
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.fulfill(json(answer.body, answer.status));
    });
    return seen;
  }

  /** The save routes (ADR-091): create → CUSTOM-001, then the numbered replace. */
  async function mockSave(page: Page) {
    const writes: string[] = [];
    await page.route(/\/api\/custom-cards(\/(CUSTOM-\d+|mine))?$/, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path.endsWith('/mine'))
        return route.fulfill(json({ cards: [], count: writes.length > 0 ? 1 : 0, max: 10 }));
      writes.push(`${request.method()} ${path}`);
      const body = request.postDataJSON() as { card: Record<string, unknown> };
      return route.fulfill(
        json(
          {
            number: 'CUSTOM-001',
            card: { ...body.card, uniqueCardNumber: 'CUSTOM-001', cardNumber: 'CUSTOM-001' },
            art: { x: 0, y: 0, scale: 100 },
            artUrl: null,
            approved: false,
            createdAt: '2026-11-16T10:00:00.000Z',
            updatedAt: '2026-11-16T10:00:00.000Z',
          },
          request.method() === 'POST' ? 201 : 200,
        ),
      );
    });
    return writes;
  }

  test('no card-number input; preview and details show CUSTOM-XXX', async ({ page }) => {
    await open(page);
    await expect(page.getByLabel('Card number')).toHaveCount(0);
    await expect(page.getByTestId('custom-card-number')).toHaveText('CUSTOM-XXX');
    await expect(details(page)).toContainText('CUSTOM-XXX');
    // the number survives a type switch and "New"
    await sample(page, 'Tamer');
    await expect(page.getByTestId('custom-card-number')).toHaveText('CUSTOM-XXX');
  });

  test('art: URL only, no file picker', async ({ page }) => {
    await open(page);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByText('Local file')).toHaveCount(0);
    await expect(page.getByLabel('Art image URL')).toBeVisible();
  });

  test('illustrator credit: entered artist + (user icon + logged-in name)', async ({ page }) => {
    await open(page);
    await page.getByLabel('Illustrator', { exact: true }).fill('Kenji');
    const credit = page.getByTestId('custom-card-illustrator');
    await expect(credit).toHaveText('Kenji (Tamer)');
    await expect(credit.getByTestId('custom-card-user-credit').locator('svg')).toHaveCount(1);
    await expect(details(page)).toContainText('Kenji (Tamer)');
    await expect(details(page).getByTestId('custom-card-user-credit')).toBeVisible();
    // the model keeps only the entered artist
    await expect(page.getByLabel('Illustrator', { exact: true })).toHaveValue('Kenji');
  });

  test('Save sits on the right inside the page bar', async ({ page }) => {
    await open(page);
    const bar = page.getByRole('navigation', { name: 'Page' });
    const save = bar.getByRole('button', { name: 'Save' });
    await expect(save).toBeVisible();
    const barBox = (await bar.locator('> div').last().boundingBox())!;
    const saveBox = (await save.boundingBox())!;
    const title = (await bar.getByRole('heading', { level: 1 }).boundingBox())!;
    expect(saveBox.x).toBeGreaterThan(title.x + title.width);
    expect(barBox.x + barBox.width - (saveBox.x + saveBox.width)).toBeLessThan(24);
    if (SHOTS) await bar.screenshot({ path: `${SHOTS}/save-page-bar.png` });
  });

  test('Save without an image URL: no check, saved as CUSTOM-001 (ADR-091)', async ({ page }) => {
    const seen = await mockVerify(page, { body: { accepted: true, predictions: [] } });
    const writes = await mockSave(page);
    await open(page);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('custom-card-save-notice')).toContainText('Saved as CUSTOM-001');
    expect(seen).toEqual([]);
    expect(writes).toEqual(['POST /api/custom-cards', 'PUT /api/custom-cards/CUSTOM-001']);
  });

  test('Save sends tidy effect texts even while a field still has focus', async ({ page }) => {
    await mockVerify(page, { body: { accepted: true, predictions: [] } });
    const sent: string[] = [];
    page.on('request', (request) => {
      if (/\/api\/custom-cards$/.test(request.url()) && request.method() === 'POST')
        sent.push((request.postDataJSON() as { card: { mainEffect: string } }).card.mainEffect);
    });
    await mockSave(page);
    await open(page);
    const field = page.getByLabel('Main effect', { exact: true });
    await field.fill('  [On Play] Draw 1. \n\n Trash 1.  ');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('custom-card-save-notice')).toContainText('Saved as CUSTOM-001');
    expect(sent).toEqual(['[On Play] Draw 1.\nTrash 1.']);
    await expect(field).toHaveValue('[On Play] Draw 1.\nTrash 1.');
  });

  test('Save with an accepted image: pending state, then the saved notice', async ({ page }) => {
    const seen = await mockVerify(page, {
      body: {
        accepted: true,
        predictions: [{ className: 'Drawing', probability: 0.9 }],
        artDataUrl: null,
      },
    });
    await mockSave(page);
    await open(page);
    await page.getByLabel('Art image URL').fill(ART_URL);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('custom-card-save')).toHaveText('Checking…');
    const notice = page.getByTestId('custom-card-save-notice');
    await expect(notice).toHaveAttribute('data-tone', 'ok');
    await expect(notice).toContainText('Saved as CUSTOM-001.');
    // tuning readout (human 2026-11-16): every class, then Porn + Hentai against the limit
    await expect(notice.getByTestId('custom-card-nsfw-scores')).toContainText('Drawing 90%');
    await expect(notice.getByTestId('custom-card-nsfw-scores')).toContainText(
      'Porn + Hentai 0% (limit 75%)',
    );
    await expect(notice.getByTestId('custom-card-nsfw-scores')).toContainText(
      'Sexy / ecchi 0% (allowed)',
    );
    await expect(page.getByTestId('custom-card-nsfw-warning')).toHaveCount(0);
    expect(seen).toEqual([{ url: ART_URL }]);
  });

  test('Save with a rejected image: the warning dialog', async ({ page }) => {
    await mockVerify(page, {
      body: { accepted: false, predictions: [{ className: 'Porn', probability: 0.93 }] },
    });
    await open(page);
    await page.getByLabel('Art image URL').fill(ART_URL);
    await page.getByRole('button', { name: 'Save' }).click();
    const dialog = page.getByRole('dialog', { name: 'Image not allowed' });
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('custom-card-nsfw-warning')).toContainText(
      'reported to the moderators',
    );
    await expect(page.getByTestId('custom-card-nsfw-scores')).toContainText(
      'Porn + Hentai 93% (limit 75%)',
    );
    await expect(page.getByTestId('custom-card-save-notice')).toHaveCount(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/save-nsfw-warning.png` });
    await dialog.getByRole('button', { name: 'Understood' }).click();
    await expect(dialog).toBeHidden();
  });

  test('Save when the check fails: the error text', async ({ page }) => {
    await mockVerify(page, { status: 422, body: { error: 'not_image' } });
    await open(page);
    await page.getByLabel('Art image URL').fill(ART_URL);
    await page.getByRole('button', { name: 'Save' }).click();
    const notice = page.getByTestId('custom-card-save-notice');
    await expect(notice).toHaveAttribute('data-tone', 'error');
    await expect(notice).toContainText('does not point to a supported image');
  });
});

test.describe('layouts', () => {
  test('phone 390: card + details above the editor, no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    const column = (await page.getByTestId('custom-card-window').boundingBox())!;
    const editor = (await page.getByRole('heading', { name: 'Card', exact: true }).boundingBox())!;
    expect(editor.y).toBeGreaterThan(column.y + column.height);
    await expect(details(page)).toContainText('Greymon');
    const scrollWidth = await page.evaluate(
      () =>
        (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
          .document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(390);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/page-390.png`, fullPage: true });
  });

  test('compact landscape 844×390: card + details beside the editor', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await open(page);
    const column = (await page.getByTestId('custom-card-window').boundingBox())!;
    const editor = (await page.getByRole('heading', { name: 'Card', exact: true }).boundingBox())!;
    expect(editor.x).toBeGreaterThan(column.x + column.width);
    expect(column.y + column.height).toBeLessThanOrEqual(390);
    const scrollWidth = await page.evaluate(
      () =>
        (globalThis as unknown as { document: { documentElement: { scrollWidth: number } } })
          .document.documentElement.scrollWidth,
    );
    expect(scrollWidth).toBeLessThanOrEqual(844);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/page-844x390.png` });
  });
});

test.describe('screenshots', () => {
  test.skip(!SHOTS, 'E2E_SHOTS not set');
  test.use({ viewport: { width: 1440, height: 1000 } });

  test('card types', async ({ page }) => {
    await open(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: `${SHOTS}/page-1440x900.png` });
    await page.setViewportSize({ width: 1440, height: 1000 });
    // ACE, Link and Mega variants of the Digimon sample, then the other types
    await page.getByRole('switch', { name: 'ACE (Overflow)' }).click();
    await page.getByLabel('Art image URL').fill(ART);
    await preview(page).screenshot({ path: `${SHOTS}/card-ace.png` });
    await page.getByLabel('Level', { exact: true }).selectOption('6');
    await preview(page).screenshot({ path: `${SHOTS}/card-ace-mega.png` });
    await page.getByRole('switch', { name: 'ACE (Overflow)' }).click();
    await page.getByRole('switch', { name: 'Inherited effect' }).click();
    await preview(page).screenshot({ path: `${SHOTS}/card-mega.png` });
    await sample(page, 'Digimon');
    await page.getByRole('switch', { name: 'Link' }).click();
    await page.getByLabel('Art image URL').fill(ART);
    await preview(page).screenshot({ path: `${SHOTS}/card-link.png` });
    for (const [type, file] of [
      ['Tamer', 'tamer'],
      ['Option', 'option'],
      ['Digi-Egg', 'egg'],
    ] as const) {
      await sample(page, type);
      await page.getByLabel('Art image URL').fill(ART);
      await preview(page).screenshot({ path: `${SHOTS}/card-${file}.png` });
    }
    await sample(page, 'Digimon');
    // three colours, two digivolve circles, placeholder art
    await page.getByLabel('Colour 2').selectOption('Blue');
    await page.getByLabel('Colour 3').selectOption('Yellow');
    await page.getByRole('button', { name: 'Add digivolve condition' }).click();
    await page.getByLabel('Condition 2 colour').selectOption('Blue');
    await page.getByRole('button', { name: 'Add digivolve condition' }).click();
    await page.getByLabel('Condition 3 colour').selectOption('Yellow');
    await page.getByLabel('Condition 3 cost').fill('3');
    await preview(page).screenshot({ path: `${SHOTS}/card-three-colours.png` });
    // dual card (Digimon/Option) with its Option side and a rule text
    await tab(page, 'Dual').click();
    await page.getByRole('switch', { name: 'Rule text' }).click();
    await page.getByRole('switch', { name: 'Dual (Option side)' }).click();
    await expect(page.getByTestId('custom-card-dual')).toBeVisible();
    await expect(page.getByTestId('custom-card-arts')).toContainText('Arts Digivolve');
    await preview(page).screenshot({ path: `${SHOTS}/card-dual.png` });
    // single colour, option side in another colour
    await page.getByLabel('Colour 2').selectOption('');
    await page.getByLabel('Colour 2').selectOption('');
    await page.getByRole('switch', { name: 'Option colour requirement' }).click();
    await page.getByRole('textbox', { name: 'Option colour requirement' }).fill('Purple');
    await preview(page).screenshot({ path: `${SHOTS}/card-dual-single.png` });
    // every layout from a fresh sample
    for (const [type, file] of [
      ['Digimon', 'sample-digimon'],
      ['Digi-Egg', 'sample-egg'],
      ['Tamer', 'sample-tamer'],
      ['Option', 'sample-option'],
      ['Dual', 'sample-dual'],
    ] as const) {
      await tab(page, type).click();
      await page.getByRole('button', { name: /^New / }).click();
      await page.waitForTimeout(100);
      await preview(page).screenshot({ path: `${SHOTS}/card-${file}.png` });
    }
  });
});

/** Zoomed crops of the top corners (cost / digivolve / DP) for alignment checks (manual). */
test.describe('corner crops', () => {
  test.skip(!SHOTS, 'E2E_SHOTS not set');
  test.use({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 3 });

  test('cost, digivolve and DP areas', async ({ page }) => {
    await open(page);
    for (const type of ['Digimon', 'Option', 'Tamer', 'Digi-Egg', 'Dual'] as const) {
      await tab(page, type).click();
      await page.getByRole('button', { name: /^New / }).click();
      await page.waitForTimeout(150);
      const box = (await preview(page).boundingBox())!;
      const name = type.toLowerCase().replace(/[^a-z]/g, '');
      await page.screenshot({
        path: `${SHOTS}/crop-${name}-left.png`,
        clip: { x: box.x, y: box.y, width: box.width * 0.3, height: box.height * 0.32 },
      });
      await page.screenshot({
        path: `${SHOTS}/crop-${name}-right.png`,
        clip: {
          x: box.x + box.width * 0.55,
          y: box.y,
          width: box.width * 0.45,
          height: box.height * 0.14,
        },
      });
    }
  });
});
