/** One card id with its copy count. */
export interface CardCount {
  card: string;
  count: number;
}

export type StarterDeckId =
  | 'starter-gallantmon'
  | 'starter-beelzemon'
  | 'starter-dragon-of-courage'
  | 'starter-vortex-warriors';

/** A premade deck every user can play or copy. Lives in code, not in the database. */
export interface StarterDeck {
  id: StarterDeckId;
  name: string;
  mainSleeveId: string;
  eggSleeveId: string;
  /**
   * Card image code of the cover (`cardImageUrl(coverCardNumber)`). Usually a card number; may be
   * an image-only variant such as "P-038_P4-J", exactly as the old app stored the cover URL.
   */
  coverCardNumber: string;
  main: readonly CardCount[];
  egg: readonly CardCount[];
}

/** Expands a compact count list to one id per copy, in list order. */
export const expandDeck = (list: readonly CardCount[]): string[] =>
  list.flatMap(({ card, count }) => Array<string>(count).fill(card));

/**
 * The old app's four starter decks (StarterDeckService.java), transcribed verbatim; each list
 * expands to exactly the old card order.
 */
export const STARTER_DECKS: readonly StarterDeck[] = [
  {
    id: 'starter-gallantmon',
    name: '[STARTER] Gallantmon',
    mainSleeveId: 'guilmon',
    eggSleeveId: 'default',
    coverCardNumber: 'ST7-09',
    main: [
      { card: 'ST1-16', count: 4 },
      { card: 'ST7-11', count: 2 },
      { card: 'ST7-12', count: 4 },
      { card: 'BT1-009', count: 4 },
      { card: 'ST7-02', count: 4 },
      { card: 'ST7-03', count: 2 },
      { card: 'ST7-04', count: 4 },
      { card: 'BT1-019', count: 4 },
      { card: 'ST7-05', count: 2 },
      { card: 'ST7-06', count: 4 },
      { card: 'BT1-020', count: 2 },
      { card: 'ST7-07', count: 4 },
      { card: 'ST7-08', count: 4 },
      { card: 'ST7-09', count: 2 },
      { card: 'ST7-10', count: 4 },
    ],
    egg: [{ card: 'ST7-01', count: 4 }],
  },
  {
    id: 'starter-beelzemon',
    name: '[STARTER] Beelzemon',
    mainSleeveId: 'impmon',
    eggSleeveId: 'default',
    coverCardNumber: 'ST14-10',
    main: [
      { card: 'EX2-071', count: 4 },
      { card: 'ST14-12', count: 2 },
      { card: 'ST14-11', count: 4 },
      { card: 'ST14-04', count: 4 },
      { card: 'BT2-068', count: 4 },
      { card: 'ST14-02', count: 2 },
      { card: 'ST14-03', count: 4 },
      { card: 'P-077', count: 4 },
      { card: 'ST14-05', count: 4 },
      { card: 'ST14-06', count: 4 },
      { card: 'BT8-079', count: 4 },
      { card: 'ST14-07', count: 4 },
      { card: 'ST14-08', count: 2 },
      { card: 'ST14-09', count: 2 },
      { card: 'ST14-10', count: 2 },
    ],
    egg: [{ card: 'ST14-01', count: 4 }],
  },
  {
    id: 'starter-dragon-of-courage',
    name: '[STARTER] Dragon Of Courage',
    mainSleeveId: 'agumon',
    eggSleeveId: 'default',
    coverCardNumber: 'ST15-12',
    main: [
      { card: 'ST15-02_P1', count: 1 },
      { card: 'ST15-12_P1', count: 1 },
      { card: 'ST15-11_P1', count: 2 },
      { card: 'ST15-02', count: 1 },
      { card: 'ST15-03', count: 4 },
      { card: 'ST15-04', count: 4 },
      { card: 'ST15-05', count: 4 },
      { card: 'ST15-06', count: 4 },
      { card: 'ST15-07', count: 4 },
      { card: 'ST15-08', count: 2 },
      { card: 'ST15-09', count: 4 },
      { card: 'ST15-10', count: 4 },
      { card: 'ST15-12', count: 1 },
      { card: 'ST15-13', count: 4 },
      { card: 'ST15-14', count: 4 },
      { card: 'ST15-15', count: 2 },
      { card: 'ST15-16', count: 4 },
    ],
    egg: [{ card: 'ST15-01', count: 4 }],
  },
  {
    id: 'starter-vortex-warriors',
    name: '[STARTER] Vortex Warriors',
    mainSleeveId: 'pteromon',
    eggSleeveId: 'default',
    coverCardNumber: 'P-038_P4-J',
    main: [
      { card: 'P-038_P4', count: 2 },
      { card: 'ST18-15', count: 4 },
      { card: 'ST18-14', count: 4 },
      { card: 'ST18-13', count: 4 },
      { card: 'ST18-12', count: 2 },
      { card: 'ST18-11', count: 4 },
      { card: 'ST18-10', count: 2 },
      { card: 'ST18-09', count: 4 },
      { card: 'ST18-08', count: 2 },
      { card: 'ST18-07', count: 4 },
      { card: 'ST18-06', count: 4 },
      { card: 'ST18-05', count: 4 },
      { card: 'ST18-04', count: 2 },
      { card: 'ST18-03', count: 4 },
      { card: 'ST18-02', count: 4 },
    ],
    egg: [{ card: 'ST18-01', count: 4 }],
  },
];
