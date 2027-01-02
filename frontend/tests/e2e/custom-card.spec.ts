import { FALLBACK_CARD } from '@drasil/shared';
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.E2E_SHOTS;
const ART = '/backgrounds/digital-bg.jpg';
const tamer = { id: 'u1', discordId: '1', displayName: 'Tamer', avatarId: 'pteromon' };

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/** A saved Tamer card as `GET /mine` lists it. */
const savedCard = (number: string, over: Record<string, unknown> = {}, approved = false) => ({
  number,
  card: {
    ...FALLBACK_CARD,
    uniqueCardNumber: number,
    cardNumber: number,
    name: `Saved ${number}`,
    cardType: 'Tamer',
    color: ['Blue'],
    playCost: 3,
    imgUrl: `/api/custom-cards/image/${number}?v=1`,
    ...over,
  },
  art: { x: 0, y: 0, scale: 100 },
  artUrl: ART,
  approved,
  createdAt: '2026-12-31T10:00:00.000Z',
  updatedAt: '2026-12-31T10:00:00.000Z',
});

/** The page's list view with the own cards `cards`. */
async function openList(page: Page, cards: ReturnType<typeof savedCard>[] = [], max = 10) {
  await page.route('**/api/custom-cards/image/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/custom-cards/mine', (route) =>
    route.fulfill(json({ cards, count: cards.length, max })),
  );
  await page.route('**/api/me', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tamer) }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
  await page.goto('/custom-card');
  await expect(page.getByRole('heading', { level: 1, name: 'Custom Card' })).toBeVisible();
}

const newCard = (page: Page) => page.getByRole('button', { name: 'New custom card' });
const pageBar = (page: Page) => page.getByRole('navigation', { name: 'Page' });
const editorForm = (page: Page) => page.getByRole('form', { name: 'Card editor' });

/** The editor with a new card (list view, then the plus tile). */
async function open(page: Page) {
  await openList(page);
  await newCard(page).click();
  await expect(editorForm(page)).toBeVisible();
}

const preview = (page: Page) => page.getByTestId('custom-card');
const tab = (page: Page, name: string) =>
  page.getByRole('tablist', { name: 'Card type' }).getByRole('tab', { name });

/** The details pane under the preview (the app's `CardDetails` for the draft). */
const details = (page: Page) => page.getByTestId('custom-card-details');

/** Restarts with the sample card of `type` (tab + Reset). */
async function sample(page: Page, type: string) {
  await tab(page, type).click();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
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
    // the Tamer sample has no inherited effect: plain Tamer frame
    await expect(preview(page)).toHaveAttribute('data-frame', 'tamer');
    await expect(details(page)).not.toContainText('DP:');
    await expect(details(page)).not.toContainText('This Digimon gets +1000 DP');

    await tab(page, 'Digi-Egg').click();
    await expect(page.getByTestId('custom-card-type-label')).toHaveText('DIGI-EGG');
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

  test('the Dual type shows half a dragon and half the Option symbol, cut by a diagonal', async ({
    page,
  }) => {
    await open(page);
    const tabs = page.getByRole('tablist', { name: 'Card type' });
    const dual = tabs.getByRole('tab', { name: 'Dual' });
    const icon = dual.getByTestId('custom-card-type-dual-icon');
    await expect(icon).toBeVisible();
    // two clipped halves and the line between them; no stack icon
    await expect(icon.locator('g[clip-path] > path')).toHaveCount(2);
    await expect(icon.locator('line')).toHaveCount(1);
    await expect(dual.locator('[data-icon="layer-group"]')).toHaveCount(0);
    // as large as the other types' icons are high
    const box = (await icon.boundingBox())!;
    const other = (await tabs.getByRole('tab', { name: 'Option' }).locator('svg').boundingBox())!;
    expect(Math.abs(box.height - other.height)).toBeLessThan(1.5);
    // as wide as the wider half, the dragon
    const dragon = (await tabs.getByRole('tab', { name: 'Digimon' }).locator('svg').boundingBox())!;
    expect(Math.abs(box.width - dragon.width)).toBeLessThan(1.5);
    if (SHOTS) {
      await tabs.screenshot({ path: `${SHOTS}/custom-card-type-toggle.png` });
      await dual.click();
      await tabs.screenshot({ path: `${SHOTS}/custom-card-type-toggle-dual.png` });
    }
  });

  test('digivolve conditions: the Appmon grades are levels too (human 2027-01-02)', async ({
    page,
  }) => {
    await open(page);
    const level = page.getByLabel('Condition 1 level');
    await expect(level.locator('option')).toHaveText([
      '—',
      'from Lv.2',
      'from Lv.3',
      'from Lv.4',
      'from Lv.5',
      'from Lv.6',
      'from Lv.7',
      'from Stnd.',
      'from Sup.',
      'from Ult.',
      'from God',
    ]);
    for (const grade of ['Ult.', 'God', 'Sup.', 'Stnd.']) {
      await level.selectOption(grade);
      await expect(page.getByTestId('custom-card-digivolve')).toContainText(grade);
      await expect(page.getByTestId('custom-card-digivolve')).not.toContainText('Lv.');
    }
    if (SHOTS)
      await page
        .getByTestId('custom-card-digivolve')
        .screenshot({ path: `${SHOTS}/custom-card-digivolve-grade.png` });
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

  test('DigiXros stands directly above Assembly; one on turns the other off', async ({ page }) => {
    await open(page);
    const xros = page.getByRole('switch', { name: 'DigiXros' });
    const assembly = page.getByRole('switch', { name: 'Assembly' });
    const names = await page
      .getByRole('switch')
      .evaluateAll((els) =>
        els.map((el) =>
          (el as unknown as { getAttribute(n: string): string }).getAttribute('aria-label'),
        ),
      );
    expect(names.indexOf('Assembly')).toBe(names.indexOf('DigiXros') + 1);

    await xros.click();
    await expect(xros).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('custom-card-digixros')).toBeVisible();
    await assembly.click();
    await expect(assembly).toHaveAttribute('aria-checked', 'true');
    await expect(xros).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('custom-card-assembly')).toBeVisible();
    await expect(page.getByTestId('custom-card-digixros')).toHaveCount(0);
    await xros.click();
    await expect(xros).toHaveAttribute('aria-checked', 'true');
    await expect(assembly).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('custom-card-digixros')).toBeVisible();
    await expect(page.getByTestId('custom-card-assembly')).toHaveCount(0);
  });

  test('Link: the art crop shows in the window of the DP tab', async ({ page }) => {
    await open(page);
    await page.getByLabel('Art image URL').fill(ART);
    await page.getByRole('switch', { name: 'Link' }).click();
    const ess = page.getByTestId('custom-card-ess');
    await expect(ess).toHaveAttribute('data-rotated', 'true');
    // Of the frame pictures that cover the crop's centre, the coloured bar is painted before
    // the crop and only the tab picture (whose window is see-through) after it.
    const order = await page.evaluate(`(() => {
      const card = document.querySelector('[data-testid="custom-card"]');
      const ess = card.querySelector('[data-testid="custom-card-ess"]');
      const r = ess.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const covering = [...card.querySelectorAll('img')].filter((img) => {
        if (ess.contains(img)) return false;
        const b = img.getBoundingClientRect();
        return b.left <= x && x <= b.right && b.top <= y && y <= b.bottom;
      });
      const name = (img) => img.src.split('/').pop();
      const later = (img) => !!(ess.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING);
      return {
        under: covering.filter((img) => !later(img)).map(name),
        over: covering.filter(later).map(name),
      };
    })()`);
    expect(order).toMatchObject({ over: ['link-dp.webp'] });
    expect((order as { under: string[] }).under).toContain('name-plain-red.webp');
    if (SHOTS) await preview(page).screenshot({ path: `${SHOTS}/link-thumb.png` });
  });

  test('the draft has no Rulings link either (its number is still CUSTOM-XXX)', async ({
    page,
  }) => {
    await open(page);
    await expect(details(page)).toContainText('CUSTOM-XXX');
    await expect(details(page).getByRole('link', { name: /Rulings/ })).toHaveCount(0);
  });

  test('Rule text: a hint names the two rules the deck builder reads', async ({ page }) => {
    await open(page);
    const hint = page.getByTestId('custom-card-rule-hint');
    await expect(hint).toHaveCount(0);
    await page.getByRole('switch', { name: 'Rule text' }).click();
    await expect(hint).toContainText('You can include up to X copies');
    await expect(hint).toContainText('Also treated as');
    // directly under the rule text field
    const field = (await page.getByRole('textbox', { name: 'Rule text' }).boundingBox())!;
    const box = (await hint.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(field.y + field.height);
    expect(box.y - (field.y + field.height)).toBeLessThan(12);
  });

  test('Inherited effect and Link exclude each other', async ({ page }) => {
    await open(page);
    const inherited = page.getByRole('switch', { name: 'Inherited effect' });
    const link = page.getByRole('switch', { name: 'Link' });
    if ((await inherited.getAttribute('aria-checked')) !== 'true') await inherited.click();
    await expect(inherited).toHaveAttribute('aria-checked', 'true');
    await link.click();
    await expect(link).toHaveAttribute('aria-checked', 'true');
    await expect(inherited).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('custom-card-link-dp')).toBeVisible();
    await inherited.click();
    await expect(inherited).toHaveAttribute('aria-checked', 'true');
    await expect(link).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('custom-card-link-dp')).toHaveCount(0);
  });

  test('the small art picture is moved left / right and up / down, for inherited and Link', async ({
    page,
  }) => {
    await open(page);
    await page.getByLabel('Art image URL').fill(ART);
    const x = page.getByRole('slider', { name: 'Art crop horizontal position' });
    const y = page.getByRole('slider', { name: 'Art crop vertical position' });
    await expect(x).toHaveAttribute('aria-disabled', 'false');
    for (const slider of [x, y]) {
      await expect(slider).toHaveAttribute('aria-valuemin', '-40');
      await expect(slider).toHaveAttribute('aria-valuemax', '40');
      await expect(slider).toHaveAttribute('aria-valuenow', '0');
    }
    /** The picture's box inside the crop's box, in crop widths / heights from its top-left. */
    const place = () =>
      page.evaluate(`(() => {
        const ess = document.querySelector('[data-testid="custom-card-ess"]');
        const box = ess.firstElementChild;
        const img = box.querySelector('img');
        // untransformed layout boxes (whole pixels): offsets plus the translate of the image
        const move = new DOMMatrix(getComputedStyle(img).transform);
        return {
          left: (img.offsetLeft + move.e) / box.offsetWidth,
          top: (img.offsetTop + move.f) / box.offsetHeight,
          rotated: ess.dataset.rotated,
        };
      })()`) as Promise<{ left: number; top: number; rotated: string }>;
    // default: the crop is the image's 40–50 % (the image is ten boxes wide, four to the left)
    let at = await place();
    expect(at.left).toBeCloseTo(-4, 1);
    expect(at.top).toBeCloseTo(-4, 1);
    expect(at.rotated).toBe('false');

    // half-percent steps; 1 % of the image is a tenth of the box
    await x.press('ArrowRight');
    await expect(page.getByTestId('custom-card-crop-x')).toHaveText('0.5%');
    await x.press('End');
    await expect(page.getByTestId('custom-card-crop-x')).toHaveText('40%');
    await y.press('Home');
    await expect(page.getByTestId('custom-card-crop-y')).toHaveText('-40%');
    at = await place();
    expect(at.left).toBeCloseTo(0, 1); // the image's left edge at the box's left edge
    expect(at.top).toBeCloseTo(-8, 1); // the image's 80–90 %
    if (SHOTS) await preview(page).screenshot({ path: `${SHOTS}/crop-inherited.png` });

    // the same two values on a Link card's DP tab
    await page.getByRole('switch', { name: 'Link' }).click();
    at = await place();
    expect(at.rotated).toBe('true');
    expect(at.left).toBeCloseTo(0, 1);
    expect(at.top).toBeCloseTo(-8, 1);
    if (SHOTS) await preview(page).screenshot({ path: `${SHOTS}/crop-link.png` });

    // a frame without the picture: the two sliders are off, the art's own stay on
    await page.getByRole('switch', { name: 'Security effect' }).click();
    if ((await page.getByTestId('custom-card-ess').count()) === 0) {
      await expect(page.getByTestId('custom-card-crop-controls')).toHaveAttribute(
        'data-disabled',
        'true',
      );
      await expect(x).toHaveAttribute('aria-disabled', 'true');
      await expect(page.getByRole('slider', { name: 'Art zoom' })).toHaveAttribute(
        'aria-disabled',
        'false',
      );
      await page.getByRole('switch', { name: 'Security effect' }).click();
    }

    // Reset position brings the picture back
    await page.getByRole('button', { name: 'Reset position' }).click();
    await expect(page.getByTestId('custom-card-crop-x')).toHaveText('0%');
    await expect(page.getByTestId('custom-card-crop-y')).toHaveText('0%');
    expect((await place()).left).toBeCloseTo(-4, 1);
  });

  test('Reset is an icon in the page bar and restarts the current type', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('button', { name: /^New / })).toHaveCount(0);
    const reset = pageBar(page).getByRole('button', { name: 'Reset', exact: true });
    await expect(reset).toHaveText('');
    await expect(reset).toHaveAttribute('title', 'Reset');
    await expect(reset.locator('svg')).toHaveAttribute('data-icon', 'arrow-rotate-left');
    await page.getByLabel('Name', { exact: true }).fill('Changed');
    await reset.click();
    await expect(page.getByTestId('custom-card-name')).toHaveText('Greymon');
    // nothing was asked, but the edits can be brought back
    await page.getByTestId('custom-card-discarded').getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('custom-card-name')).toHaveText('Changed');
    await expect(page.getByTestId('custom-card-discarded')).toHaveCount(0);
  });

  test('a type change resets the draft for that type', async ({ page }) => {
    await open(page);
    // an untouched draft: no Undo
    await tab(page, 'Tamer').click();
    await expect(page.getByTestId('custom-card-name')).toHaveText('Tai Kamiya');
    await expect(page.getByTestId('custom-card-discarded')).toHaveCount(0);
    await page.getByLabel('Name', { exact: true }).fill('Changed');
    await page.getByLabel('Colour 1').selectOption('Blue');
    await page.getByLabel('Art image URL').fill(ART);
    await tab(page, 'Option').click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Giga Destroyer');
    await expect(page.getByLabel('Colour 1')).toHaveValue('Red');
    await expect(page.getByLabel('Art image URL')).toHaveValue('');
    await expect(page.getByTestId('custom-card-discarded')).toBeVisible();
  });

  test('page bar of the editor: Back left, the type centred, Reset right; no title', async ({
    page,
  }) => {
    await open(page);
    const bar = pageBar(page);
    await expect(bar.getByRole('heading')).toHaveCount(0);
    await expect(bar.getByRole('button', { name: 'Save' })).toHaveCount(0);
    // every label on one line
    const heights = await bar
      .getByRole('tab')
      .locator('span')
      .evaluateAll((spans) =>
        spans.map((el) => (el as unknown as { offsetHeight: number }).offsetHeight),
      );
    expect(new Set(heights).size).toBe(1);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const types = (await bar.getByRole('tablist', { name: 'Card type' }).boundingBox())!;
      const back = (await bar.getByRole('button', { name: 'Back' }).boundingBox())!;
      const reset = (await bar.getByRole('button', { name: 'Reset' }).boundingBox())!;
      // the pill moves in by a transform: its settled place
      const pill = (await bar.locator('> div').last().boundingBox())!;
      const middle = pill.y + pill.height / 2;
      expect(Math.abs(types.y + types.height / 2 - middle)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(reset.y + reset.height / 2 - middle)).toBeLessThanOrEqual(1.5);
      // space-between: Back at the left end, Reset at the right end, the type in the middle
      expect(back.x - pill.x).toBeLessThan(24);
      expect(pill.x + pill.width - (reset.x + reset.width)).toBeLessThan(24);
      expect(
        Math.abs(types.x + types.width / 2 - (pill.x + pill.width / 2)),
        `type centred at ${width}`,
      ).toBeLessThanOrEqual(1.5);
      expect(types.x).toBeGreaterThanOrEqual(back.x + back.width);
      expect(types.x + types.width).toBeLessThanOrEqual(reset.x);
    }
  });

  test('one form: no section headings, traits between colours and rarity', async ({ page }) => {
    await open(page);
    const form = editorForm(page);
    await expect(form.getByRole('heading')).toHaveCount(0);
    for (const text of ['Card', 'Stats', 'Effects', 'Art'])
      await expect(form.getByText(text, { exact: true })).toHaveCount(0);
    const top = async (label: string) =>
      (await page.getByLabel(label, { exact: true }).boundingBox())!.y;
    expect(await top('Traits')).toBeGreaterThan(await top('Colour 1'));
    expect(await top('Rarity')).toBeGreaterThan(await top('Traits'));
    // stats, effects and art sit in the same form
    for (const label of ['DP', 'Main effect', 'Art image URL'])
      await expect(form.getByLabel(label, { exact: true })).toBeVisible();
  });

  test('three colour slots for every card type', async ({ page }) => {
    await open(page);
    for (const type of ['Digimon', 'Dual', 'Digi-Egg', 'Tamer', 'Option']) {
      await tab(page, type).click();
      await expect(page.getByLabel(/^Colour \d$/)).toHaveCount(3);
    }
  });

  test('the add button: a framed plus between two lines, the whole row clickable', async ({
    page,
  }) => {
    await open(page);
    await expect(page.getByText('Digivolve conditions', { exact: true })).toBeVisible();
    await expect(page.getByText('share one circle')).toHaveCount(0);
    const add = page.getByRole('button', { name: 'Add digivolve condition' });
    const rows = page.getByTestId('digivolve-row');
    const row = (await rows.last().boundingBox())!;
    const box = (await add.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(row.y + row.height);
    expect(Math.abs(box.x - row.x)).toBeLessThan(1);
    expect(Math.abs(box.width - row.width)).toBeLessThan(1);
    const plus = (await add.locator('svg').boundingBox())!;
    expect(Math.abs(plus.x + plus.width / 2 - (box.x + box.width / 2))).toBeLessThan(1);
    // the block is narrower than the form; its colour select is at most half as wide as a
    // full-size select of the form (human 2026-12-31)
    const stage = (await page.getByLabel('Stage').boundingBox())!;
    const colour = (await page.getByLabel('Condition 1 colour').boundingBox())!;
    expect(colour.width).toBeLessThanOrEqual(stage.width / 2 + 1);
    expect(colour.width).toBeGreaterThan(90);
    expect(row.width).toBeLessThan(stage.width * 2);
    // the plus sits in a square framed like the row's remove button
    const frame = add.locator('[data-frame]');
    const square = (await frame.boundingBox())!;
    const remove = (await page.getByRole('button', { name: 'Remove condition 1' }).boundingBox())!;
    expect(square.width).toBe(square.height);
    expect(square.width).toBe(remove.width);
    expect(Math.abs(square.x + square.width / 2 - (box.x + box.width / 2))).toBeLessThan(1);
    await expect(frame).toHaveCSS('border-top-width', '1px');
    await expect(frame).toHaveCSS('border-top-style', 'solid');
    await expect(frame).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
    // one button, no nested one
    await expect(add.locator('button')).toHaveCount(0);
    const lines = add.locator('[data-line]');
    await expect(lines).toHaveCount(2);
    const left = (await lines.first().boundingBox())!;
    const right = (await lines.last().boundingBox())!;
    for (const line of [left, right]) {
      expect(line.height).toBe(1);
      expect(Math.abs(line.y + 0.5 - (box.y + box.height / 2))).toBeLessThanOrEqual(1);
    }
    expect(left.x + left.width).toBeLessThan(square.x);
    expect(right.x).toBeGreaterThan(square.x + square.width);
    expect(Math.abs(left.x - box.x)).toBeLessThan(1);
    expect(Math.abs(right.x + right.width - (box.x + box.width))).toBeLessThan(1);
    // clicks at both line ends count
    await add.click({ position: { x: 3, y: box.height / 2 } });
    await expect(rows).toHaveCount(2);
    if (SHOTS)
      await page.getByTestId('digivolve-rows').screenshot({ path: `${SHOTS}/add-condition.png` });
    await add.click({ position: { x: box.width - 3, y: box.height / 2 } });
    await expect(rows).toHaveCount(3);
    await add.click();
    // the server's limit
    await expect(rows).toHaveCount(4);
    await expect(add).toBeDisabled();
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

  test('the art controls are off until a valid image URL is entered', async ({ page }) => {
    await open(page);
    const controls = page.getByTestId('custom-card-art-controls');
    const sliders = [
      'Art horizontal position',
      'Art vertical position',
      'Art zoom',
      'Rotate art',
      'Art crop horizontal position',
      'Art crop vertical position',
    ];
    const buttons = ['Reset position'];
    const expectOff = async () => {
      await expect(controls).toHaveAttribute('data-disabled', 'true');
      for (const name of sliders) {
        const slider = page.getByRole('slider', { name });
        await expect(slider).toHaveAttribute('aria-disabled', 'true');
        await expect(slider).toHaveAttribute('tabindex', '-1');
      }
      for (const name of buttons) await expect(page.getByRole('button', { name })).toBeDisabled();
    };
    await expectOff();
    // text that is no URL, and a URL that is no image
    await page.getByLabel('Art image URL').fill('greymon');
    await expectOff();
    await page.getByLabel('Art image URL').fill('/no-such-image.jpg');
    await expectOff();
    await page.getByLabel('Art image URL').fill(ART);
    await expect(controls).toHaveAttribute('data-disabled', 'false');
    for (const name of sliders)
      await expect(page.getByRole('slider', { name })).toHaveAttribute('aria-disabled', 'false');
    for (const name of buttons) await expect(page.getByRole('button', { name })).toBeEnabled();
    await page.getByRole('slider', { name: 'Rotate art' }).press('ArrowRight');
    await expect(page.getByTestId('custom-card-art-rotation')).toHaveText('1°');
    // without the URL they are off again
    await page.getByLabel('Art image URL').fill('');
    await expectOff();
  });

  test("Save is the form's main button: aquamarine and larger than the others", async ({
    page,
  }) => {
    await open(page);
    const save = page.getByTestId('custom-card-save');
    await expect(save).toHaveCSS('border-top-color', 'rgba(127, 255, 212, 0.7)');
    await expect(save).toHaveCSS('background-image', /127, 255, 212/);
    const box = (await save.boundingBox())!;
    const reset = (await page.getByRole('button', { name: 'Reset position' }).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThan(reset.height);
    if (SHOTS) {
      await save.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/save-and-art-controls.png` });
    }
  });
});

test.describe('list view (human 2026-12-31)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('lists the own cards; Edit opens the editor on the same route, Back returns', async ({
    page,
  }) => {
    await openList(page, [savedCard('CUSTOM-002'), savedCard('CUSTOM-001', {}, true)]);
    const cards = page.getByTestId('my-custom-card');
    await expect(cards).toHaveCount(2);
    await expect(page.getByTestId('my-custom-card-status')).toHaveText(['Pending', 'Approved']);
    await expect(page.getByTestId('new-tile-quota')).toHaveText('2 / 10');
    // no editor, no preview here
    await expect(editorForm(page)).toHaveCount(0);
    await expect(preview(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit CUSTOM-001' }).click();
    await expect(page).toHaveURL(/\/custom-card$/);
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Saved CUSTOM-001');
    await expect(page.getByTestId('custom-card-editing')).toContainText('Editing CUSTOM-001');
    await expect(page.getByTestId('my-custom-cards')).toHaveCount(0);
    await pageBar(page).getByRole('button', { name: 'Back' }).click();
    await expect(cards).toHaveCount(2);
    await expect(page).toHaveURL(/\/custom-card$/);
    // nothing was edited: no draft to continue; Back from the list goes home
    await expect(page.getByTestId('custom-card-draft')).toHaveCount(0);
    await pageBar(page).getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('an edited draft survives Back; New replaces it with Undo', async ({ page }) => {
    await open(page);
    await page.getByLabel('Name', { exact: true }).fill('Half done');
    await pageBar(page).getByRole('button', { name: 'Back' }).click();
    const draft = page.getByTestId('custom-card-draft');
    await expect(draft).toContainText('Half done');
    await draft.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Half done');
    await pageBar(page).getByRole('button', { name: 'Back' }).click();
    await newCard(page).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Greymon');
    await page.getByTestId('custom-card-discarded').getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Half done');
  });

  test('at the limit the new-card tile is disabled', async ({ page }) => {
    await openList(page, [savedCard('CUSTOM-001')], 1);
    await expect(newCard(page)).toBeDisabled();
  });

  test('a saved card with four colours loads and renders, three slots', async ({ page }) => {
    await openList(page, [savedCard('CUSTOM-001', { color: ['Red', 'Blue', 'Green', 'Black'] })]);
    await page.getByRole('button', { name: 'Edit CUSTOM-001' }).click();
    await expect(page.getByTestId('custom-card-band')).toHaveAttribute('data-colors', '4');
    await expect(page.getByLabel(/^Colour \d$/)).toHaveCount(3);
    await expect(page.getByTestId('custom-card-colors-hint')).toContainText('keeps the first 3');
  });

  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    test(`list and editor fit ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openList(page, [
        savedCard('CUSTOM-003', { name: 'A Custom Card With A Very Long Name Indeed' }),
        savedCard('CUSTOM-001', {}, true),
      ]);
      const overflow = () =>
        page.evaluate<number>(
          'document.documentElement.scrollWidth - document.documentElement.clientWidth',
        );
      await expect(newCard(page)).toBeVisible();
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.waitForTimeout(800); // the title's decode animation
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/list-${width}.png`, fullPage: true });
      await page.getByRole('button', { name: 'Edit CUSTOM-003' }).click();
      await page.getByRole('button', { name: 'Reset', exact: true }).click();
      await tab(page, 'Digimon').click();
      expect(await overflow()).toBeLessThanOrEqual(0);
      // the bar's controls stay inside the bar
      const reset = (await page.getByRole('button', { name: 'Reset', exact: true }).boundingBox())!;
      expect(reset.x + reset.width).toBeLessThanOrEqual(width);
      await page.waitForTimeout(300);
      if (SHOTS) {
        await page.screenshot({ path: `${SHOTS}/editor-${width}.png` });
        await page.screenshot({ path: `${SHOTS}/editor-${width}-full.png`, fullPage: true });
      }
    });
  }
});

/** The point of the rotate slider (scrolled into view) for `degrees`, in client coordinates. */
async function rotationPoint(page: Page, degrees: number) {
  const root = page.getByTestId('custom-card-art-rotate');
  await root.scrollIntoViewIfNeeded();
  const track = (await root.boundingBox())!;
  const x = track.x + ((degrees + 180) / 360) * track.width;
  return {
    // inside the track at both ends
    x: Math.min(Math.max(x, track.x + 1), track.x + track.width - 1),
    y: track.y + track.height / 2,
  };
}

/** Angle and growth of the art image's computed transform. */
async function artTurn(page: Page) {
  const transform = await page
    .getByTestId('custom-card-art')
    .locator('img')
    .evaluate(
      (el) =>
        (
          globalThis as unknown as { getComputedStyle: (e: unknown) => { transform: string } }
        ).getComputedStyle(el).transform,
    );
  const [a, b] = transform.replace('matrix(', '').split(',').map(Number) as [number, number];
  return { degrees: Math.round((Math.atan2(b, a) * 180) / Math.PI), cover: Math.hypot(a, b) };
}

/** Whether the art image lies under all four corners of the card (no empty corner). */
const coversCorners = (page: Page) =>
  page.getByTestId('custom-card-art').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [
      [r.left + 1, r.top + 1],
      [r.right - 1, r.top + 1],
      [r.left + 1, r.bottom - 1],
      [r.right - 1, r.bottom - 1],
    ].map(([x, y]) =>
      el.ownerDocument.elementsFromPoint(x!, y!).includes(el.querySelector('img')!),
    );
  });

test.describe('art rotation slider (human 2027-01-01)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const slider = (page: Page) => page.getByRole('slider', { name: 'Rotate art' });
  const degrees = (page: Page) => page.getByTestId('custom-card-art-rotation');
  async function openWithArt(page: Page) {
    await open(page);
    await page.getByLabel('Art image URL').fill(ART);
    await expect(slider(page)).toHaveAttribute('aria-disabled', 'false');
  }

  test('-180 to 180 with 0 in the middle; keys go in steps of 1 and do not snap', async ({
    page,
  }) => {
    await openWithArt(page);
    await expect(page.getByRole('button', { name: /^Rotate art/ })).toHaveCount(0);
    await expect(slider(page)).toHaveAttribute('aria-valuemin', '-180');
    await expect(slider(page)).toHaveAttribute('aria-valuemax', '180');
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '0');
    await expect(degrees(page)).toHaveText('0°');
    const middle = await rotationPoint(page, 0);
    const thumb = (await slider(page).boundingBox())!;
    expect(Math.abs(thumb.x + thumb.width / 2 - middle.x)).toBeLessThan(1.5);
    expect(await artTurn(page)).toEqual({ degrees: 0, cover: 1 });

    await slider(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(degrees(page)).toHaveText('1°');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
    await expect(degrees(page)).toHaveText('-2°');
    expect((await artTurn(page)).degrees).toBe(-2);
    await page.keyboard.press('End');
    await expect(degrees(page)).toHaveText('180°');
    expect((await artTurn(page)).cover).toBeCloseTo(1, 5);
    await page.keyboard.press('Home');
    await expect(degrees(page)).toHaveText('-180°');
    await page.getByRole('button', { name: 'Reset position' }).click();
    await expect(degrees(page)).toHaveText('0°');
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '0');
  });

  test('dragging catches near 0 and the quarter turns, nowhere else', async ({ page }) => {
    await openWithArt(page);
    const dragTo = async (target: number) => {
      const to = await rotationPoint(page, target);
      await page.mouse.move(to.x, to.y, { steps: 4 });
    };
    const start = await rotationPoint(page, 0);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await dragTo(45);
    await expect(degrees(page)).toHaveText('45°');
    for (const [target, caught] of [
      [92, 90],
      [88, 90],
      [94, 94],
      [178, 180],
      [-2, 0],
      [-35, -35],
      [-88, -90],
    ] as const) {
      await dragTo(target);
      await expect(degrees(page), String(target)).toHaveText(`${caught}°`);
    }
    await page.mouse.up();
    // the thumb stands on the caught value, and the keys go on from there
    await expect(slider(page)).toHaveAttribute('aria-valuenow', '-90');
    const at = await rotationPoint(page, -90);
    await expect
      .poll(async () => {
        const box = (await slider(page).boundingBox())!;
        // the thumb stays flush inside the track: a quarter along, its own quarter is at the value
        return Math.abs(box.x + box.width * 0.25 - at.x);
      })
      .toBeLessThan(1);
    await slider(page).press('ArrowRight');
    await expect(degrees(page)).toHaveText('-89°');
  });

  test('the art covers the card at every angle and moves in screen directions', async ({
    page,
  }) => {
    await openWithArt(page);
    const img = page.getByTestId('custom-card-art').locator('img');
    for (const angle of [-35, 45, 90, 135, 180, -90]) {
      const at = await rotationPoint(page, angle);
      await page.mouse.click(at.x, at.y);
      await expect(degrees(page)).toHaveText(`${angle}°`);
      expect(await coversCorners(page), `${angle}°`).toEqual([true, true, true, true]);
      const card = (await page.getByTestId('custom-card-art').boundingBox())!;
      const box = (await img.boundingBox())!;
      expect(box.x).toBeLessThanOrEqual(card.x + 0.5);
      expect(box.y).toBeLessThanOrEqual(card.y + 0.5);
      expect(box.x + box.width).toBeGreaterThanOrEqual(card.x + card.width - 0.5);
      expect(box.y + box.height).toBeGreaterThanOrEqual(card.y + card.height - 0.5);
    }
    const at = await rotationPoint(page, 45);
    await page.mouse.click(at.x, at.y);
    const before = (await img.boundingBox())!;
    await page.getByRole('slider', { name: 'Art horizontal position' }).press('ArrowRight');
    const right = (await img.boundingBox())!;
    expect(right.x).toBeGreaterThan(before.x);
    expect(Math.abs(right.y - before.y)).toBeLessThan(0.1);
    await page.getByRole('slider', { name: 'Art vertical position' }).press('ArrowRight');
    const down = (await img.boundingBox())!;
    expect(down.y).toBeGreaterThan(right.y);
    expect(Math.abs(down.x - right.x)).toBeLessThan(0.1);
  });

  for (const [stored, shown] of [
    [-35, -35],
    [270, -90],
  ] as const)
    test(`a card stored with ${stored}° opens at ${shown}°`, async ({ page }) => {
      const saved = savedCard('CUSTOM-001');
      await openList(page, [
        { ...saved, art: { ...saved.art, rotation: stored } } as ReturnType<typeof savedCard>,
      ]);
      await page.getByRole('button', { name: 'Edit CUSTOM-001' }).click();
      await expect(degrees(page)).toHaveText(`${shown}°`);
      await expect(slider(page)).toHaveAttribute('aria-valuenow', String(shown));
      expect((await artTurn(page)).degrees).toBe(shown);
    });

  test('screenshots: art fields and turned previews', async ({ page }) => {
    test.skip(!SHOTS, 'E2E_SHOTS not set');
    // Many rendered card pictures in one test: beside the other workers of a full run they take
    // longer than the default 30 s.
    test.setTimeout(90_000);
    const controls = page.getByTestId('custom-card-art-controls');
    const turnTo = async (angle: number) => {
      const at = await rotationPoint(page, angle);
      await page.mouse.click(at.x, at.y);
      await expect(degrees(page)).toHaveText(`${angle}°`);
      await page.waitForTimeout(600); // the thumb's glide
    };
    for (const [mode, width, height] of [
      ['dark', 1440, 900],
      ['dark', 390, 844],
      ['light', 1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openWithArt(page);
      if (mode === 'light') {
        await page.evaluate("localStorage.setItem('drasil.theme', 'nature')");
        await openWithArt(page);
      }
      await controls.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await controls.screenshot({ path: `${SHOTS}/rotate-${mode}-${width}-0.png` });
      await turnTo(-35);
      await controls.screenshot({ path: `${SHOTS}/rotate-${mode}-${width}-m35.png` });
      await page.screenshot({ path: `${SHOTS}/rotate-${mode}-${width}-page.png` });
    }
    await page.evaluate("localStorage.removeItem('drasil.theme')");
    await openWithArt(page);
    await page.getByLabel('Art image URL').fill('/cards/token.jpg');
    await expect(slider(page)).toHaveAttribute('aria-disabled', 'false');
    for (const frame of ['digimon', 'link']) {
      if (frame === 'link') await page.getByRole('switch', { name: 'Link' }).click();
      await expect(preview(page)).toHaveAttribute('data-frame', frame);
      for (const angle of [-35, 45, 90, 180]) {
        await turnTo(angle);
        await preview(page).screenshot({ path: `${SHOTS}/turn-${frame}-${angle}.png` });
      }
    }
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
    // the number survives a type switch and Reset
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

  test('Save sits under the whole form', async ({ page }) => {
    await open(page);
    const save = page.getByRole('button', { name: 'Save' });
    const box = (await save.boundingBox())!;
    const last = (await page.getByRole('button', { name: 'Reset position' }).boundingBox())!;
    const effect = (await page.getByLabel('Main effect', { exact: true }).boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(last.y + last.height);
    expect(box.y).toBeGreaterThan(effect.y + effect.height);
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
    const editor = (await editorForm(page).boundingBox())!;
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
    const editor = (await editorForm(page).boundingBox())!;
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
    await page.getByLabel('Colour 2').selectOption('Blue');
    await page.getByLabel('Colour 3').selectOption('Yellow');
    await page.getByRole('switch', { name: 'Rule text' }).click();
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
      await page.getByRole('button', { name: 'Reset', exact: true }).click();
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
      await page.getByRole('button', { name: 'Reset', exact: true }).click();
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
