import {
  FALLBACK_CARD,
  STARTER_DECKS,
  deckStatistics,
  expandDeck,
  indexCards,
  type Card,
  allowedFormats,
} from '@drasil/shared';
import { writeFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';

/** Screenshot folder (outside the repo by default; override with E2E_SHOTS). */
export const SHOTS = process.env.E2E_SHOTS ?? 'test-results/shots';

const tamer = {
  id: 'u1',
  discordId: '1',
  displayName: 'Tamer',
  avatarId: 'pteromon',
  winsStandard: 0,
  winsStarter: 0,
  winsTotal: 0,
  gamesPlayed: 0,
  useDiscordAvatar: false,
  discordAvatarUnlocked: false,
  discordAvatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
  // ADR-083
  isAdmin: false,
  activeReports: 0,
};

const card = (
  id: string,
  cardType: string,
  level: number | null,
  over: Partial<Card> = {},
): Card => ({
  ...FALLBACK_CARD,
  uniqueCardNumber: id,
  cardNumber: id,
  name: `Card ${id}`,
  imgUrl: `https://web-garage.takaotaku.de/${id}.webp`,
  cardType,
  color: ['Red'],
  level,
  dp: null,
  stage: null,
  mainEffect: null,
  digivolveConditions: [],
  restrictions: null,
  ...over,
});

export const APPMON = 'BT16-030';

export const CARDS: Card[] = [
  card('ST1-16', 'Option', null, { playCost: 2 }),
  card('ST7-11', 'Option', null),
  card('ST7-12', 'Tamer', null, { name: 'Takato Matsuki' }),
  card('BT1-009', 'Digimon', 3, { name: 'Guilmon', dp: 3000, stage: 'Rookie', playCost: 3 }),
  card('ST7-02', 'Digimon', 3, { dp: 2000 }),
  card('ST7-03', 'Digimon', 3, { dp: 3000 }),
  card('ST7-04', 'Digimon', 4, { dp: 5000 }),
  card('BT1-019', 'Digimon', 4, { dp: 4000 }),
  card('ST7-05', 'Digimon', 4, { dp: 5000 }),
  card('ST7-06', 'Digimon', 5, { dp: 7000 }),
  card('BT1-020', 'Digimon', 5, { dp: 7000 }),
  card('ST7-07', 'Digimon', 5, { dp: 7000 }),
  card('ST7-08', 'Digimon', 6, { dp: 11000 }),
  card('ST7-09', 'Digimon', 6, {
    name: 'Gallantmon',
    dp: 12000,
    aceEffect: 'Overflow ＜-4＞',
    // Long texts: the details pane must scroll inside its box, never grow the column.
    mainEffect: Array.from(
      { length: 12 },
      (_, i) =>
        `[When Digivolving] ＜Blocker＞ Delete 1 of your opponent's Digimon with ${i + 3}000 DP or less.`,
    ).join('\n'),
    inheritedEffect: '[Your Turn] This Digimon gets +1000 DP.\n＜Security Attack +1＞',
    securityEffect: '[Security] Play this card without paying the cost.',
  }),
  card('ST7-10', 'Digimon', 6, { dp: 12000, playCost: 12 }),
  card('ST7-01', 'Digi-Egg', 2, { name: 'Gigimon', playCost: null }),
  card(APPMON, 'Digimon', 3, {
    name: 'Dokamon',
    stage: 'Stnd./Appmon',
    dp: 3000,
    linkDP: 1000,
    linkEffect: '[Link] DP +1000',
  }),
];

const index = indexCards(CARDS);

/** Own complete deck: 40 Guilmon + 10 appmon, 5 eggs. */
const FIXTURE_MAIN = [...Array<string>(40).fill('BT1-009'), ...Array<string>(10).fill(APPMON)];
const FIXTURE_EGG = Array<string>(5).fill('ST7-01');
export const FIXTURE_DECK = {
  id: 'd1',
  ownerId: 'u1',
  name: 'Fixture Deck',
  main: FIXTURE_MAIN,
  egg: FIXTURE_EGG,
  coverCardNumber: 'BT1-009',
  mainSleeveId: 'default',
  eggSleeveId: 'default',
  statistics: deckStatistics(FIXTURE_MAIN, FIXTURE_EGG, index),
  allowedFormats: allowedFormats({ main: FIXTURE_MAIN, egg: FIXTURE_EGG }, index),
  createdAt: '2026-10-20T10:00:00.000Z',
  updatedAt: '2026-10-20T10:00:00.000Z',
};

/** Starter deck names come from the shared data (they carry set codes, e.g. "Gallantmon (ST-7)"). */
export const starterName = (id: string) => STARTER_DECKS.find((d) => d.id === id)!.name;
export const GALLANTMON_DECK = starterName('starter-gallantmon');
/** The first starter of the list (newest first): the default without own decks. */
export const FIRST_STARTER_DECK = STARTER_DECKS[0]!.name;

const STARTERS = STARTER_DECKS.map((deck) => {
  const main = expandDeck(deck.main);
  const egg = expandDeck(deck.egg);
  return {
    ...deck,
    ownerId: null,
    main,
    egg,
    statistics: deckStatistics(main, egg, index),
    allowedFormats: allowedFormats({ main, egg }, index),
  };
});

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/** Discord avatar of the fixtures (ADR-065); the CDN is served a local sprite by `loggedIn`. */
export const DISCORD_AVATAR_URL = 'https://cdn.discordapp.com/avatars/1/abc.png?size=128';

/** `me`: fields merged into the signed-in user (`MeUser`), e.g. the Discord avatar option. */
export async function loggedIn(page: Page, me: Record<string, unknown> = {}) {
  await page.route('**/api/me', (route) => route.fulfill(json({ ...tamer, ...me })));
  await page.route('https://cdn.discordapp.com/**', (route) =>
    route.fulfill({ path: 'public/avatars/airdramon.png' }),
  );
  await page.route('**/api/cards', (route) => route.fulfill(json(CARDS)));
  await page.route('**/api/decks', (route) => route.fulfill(json([FIXTURE_DECK])));
  await page.route('**/api/decks/*', (route) => {
    const url = route.request().url();
    if (url.endsWith('/api/decks/starters')) return route.fulfill(json(STARTERS));
    if (url.endsWith('/api/decks/quota')) return route.fulfill(json({ count: 1, max: 32 }));
    return route.fulfill(json({ error: 'not_found' }, 404));
  });
  await page.route('https://web-garage.takaotaku.de/**', (route) =>
    route.fulfill({ path: 'public/cards/token.jpg' }),
  );
  await page.route('**/api/auth/token', (route) => route.fulfill({ status: 401, body: '' }));
  await page.route('**/matchmake/**', (route) => route.abort());
}

/** Dev hook of `useGameRelay` (DEV builds only). */
export interface DevGame {
  sendAction: (action: Record<string, unknown>) => void;
  getSession: () => { status: 'idle' | 'playing'; deckName: string };
  getState: () => {
    seat: 0 | 1;
    hand: { uid: string; cardId: string; faceUp: boolean }[];
    deck: { uid: string; cardId: string }[];
    security: { uid: string; cardId: string }[];
    battleArea: { id: string; cards: { uid: string }[]; suspended: boolean }[];
    phase: string;
    memory: number;
    indicators: unknown[];
    log: { seq: number; entry: { kind: string; seat: 0 | 1 } }[];
  };
}

/**
 * The /playground solo opponent starts without security (human 2026-11-07, #60). Specs that need its
 * face-down security cards deal them through the DEV hook (the local relay plays seat 1).
 */
export async function dealSoloSecurity(page: Page) {
  await page.evaluate(() =>
    (
      globalThis as unknown as {
        __drasilGame: { relay: { commit(a: Record<string, unknown>): boolean } };
      }
    ).__drasilGame.relay.commit({ type: 'dealSecurity', seat: 1 }),
  );
  await expect(page.getByTestId('opp-security-count')).toHaveText('5');
}

/** `/playground` page bar: the button with the current deck's name ("Deck: <name>"). */
export const deckButton = (page: Page) =>
  page.getByRole('navigation', { name: 'Page' }).getByRole('button', { name: /^Deck: / });
/** The dialog it opens, and one deck's card button in there. */
export const deckDialog = (page: Page) => page.getByRole('dialog', { name: 'Choose a deck' });
export const deckChoice = (page: Page, name: string) =>
  deckDialog(page).getByRole('button', { name: `Choose ${name}`, exact: true });

/** Picks another deck in the page bar's dialog; the game restarts with it at once. */
export async function pickDeck(page: Page, name: string) {
  await deckButton(page).click();
  await deckChoice(page, name).click();
  await expect(deckDialog(page)).toBeHidden();
}

/**
 * /playground → the default deck (first own deck: "Fixture Deck") starts by itself; the "Gallantmon"
 * starter (`starter-gallantmon`) is picked in the page bar's dialog (restarts at once). No mulligan there
 * (divergence #170): the game runs as soon as the hand is dealt.
 */
export async function startGame(page: Page, deck: 'starter' | 'own' = 'starter') {
  await page.goto('/playground');
  const session = () =>
    page.evaluate(() =>
      (globalThis as unknown as { __drasilGame: DevGame }).__drasilGame.getSession(),
    );
  await expect.poll(async () => (await session()).deckName).toBe('Fixture Deck');
  if (deck === 'starter') {
    await pickDeck(page, GALLANTMON_DECK);
    await expect.poll(async () => (await session()).deckName).toBe(GALLANTMON_DECK);
  }
  await expectPlaygroundRunning(page);
}

/**
 * The /playground game is in progress without a mulligan question (human 2027-01-01, divergence
 * #170): no dialog, the 5 dealt cards on the board (landed: a restart flies them in), own phase.
 */
export async function expectPlaygroundRunning(page: Page) {
  const hand = page.getByTestId('hand');
  await expect(hand.locator(':scope > [data-uid]')).toHaveCount(5);
  await expect(hand).toHaveAttribute('data-mulligan', 'false');
  await expect(page.getByRole('dialog', { name: 'Keep this hand?' })).toHaveCount(0);
  await expect(page.getByTestId('phase')).toContainText('BREEDING');
  await expect(page.getByTestId('phase')).toHaveAttribute('data-state', 'mine');
  await expect(page.getByTestId('card-flight')).toHaveCount(0);
  await expect(hand.locator('img:visible')).toHaveCount(5);
}

/** Compact: taps the collapsed own hand (its strip at the bottom edge) and waits until it is up. */
export async function extendHand(page: Page) {
  const hand = page.getByTestId('hand');
  if ((await hand.getAttribute('data-extended')) !== 'true') {
    const b = (await hand.boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  }
  await expect(hand).toHaveAttribute('data-extended', 'true');
  await handAtRest(page);
}

/** Waits for the end of the compact hand's rise / fall. */
export const handAtRest = (page: Page) =>
  page.evaluate(
    `Promise.allSettled(document.querySelector('[data-testid="hand"]').getAnimations().map((a) => a.finished)).then(() => {})`,
  );

/**
 * Serves the catalog with some cards changed (call after `loggedIn`, before the page opens), e.g.
 * other colours or names. The shared `CARDS` stay as they are.
 */
export async function withCards(page: Page, changes: Record<string, Partial<Card>>) {
  const cards = CARDS.map((c) => ({ ...c, ...changes[c.uniqueCardNumber] }));
  await page.route('**/api/cards', (route) => route.fulfill(json(cards)));
}

/** A close-up (3×) of a page region. */
export async function zoomShot(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
  path: string,
) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { clip: { ...clip, scale: 3 } });
  await writeFile(path, Buffer.from(data, 'base64'));
  await cdp.detach();
}
