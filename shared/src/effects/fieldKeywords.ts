/**
 * Field badges detected from effect texts (legacy `utils/effectKeywords.ts`, verbatim logic) and
 * the modifier lists of legacy `utils/functions.ts`.
 *
 * A keyword counts only when its line consists of ＜…＞ tags alone ("standalone"); keywords inside
 * timed effect prose (`[All Turns] This Digimon gains ＜Blocker＞.`) are ignored. ＜Security Attack ±n＞
 * tags are summed as a modifier instead of shown as a keyword.
 */
import type { Card } from '../types/card';
import type { CardInstance } from '../types/state';

/** Legacy `numbersWithModifiers`: tamers that have DP and take modifiers like Digimon. */
export const TAMERS_WITH_DP: readonly string[] = [
  'BT12-092',
  'BT17-087',
  'BT13-095',
  'BT13-099',
  'EX2-007',
  'BT21-086',
];

/** Legacy `cardTypesWithModifiers`: card types whose menu offers Set / Clear Modifiers. */
export const CARD_TYPES_WITH_MODIFIERS: readonly string[] = ['Digimon', 'Digimon/Option'];

/** Legacy `hasModifierMenu`: the card type is in the list, or the card is a tamer with DP. */
export const hasModifierMenu = (card: Pick<Card, 'cardType' | 'cardNumber'>): boolean =>
  CARD_TYPES_WITH_MODIFIERS.includes(card.cardType) ||
  TAMERS_WITH_DP.includes(card.cardNumber ?? '');

/** Legacy `isTamerWithDP`. */
export const isTamerWithDp = (card: Pick<Card, 'cardNumber'>): boolean =>
  TAMERS_WITH_DP.includes(card.cardNumber ?? '');

const standaloneKeywordLine = /^\s*(?:＜[^＞\r\n]+＞[\s.,;:]*)+$/;
const keywordTag = /＜([^＞\r\n]+)＞/g;

/** Legacy `supportsAutoDetectedEffectKeywords`: the type before the first "/" is "Digimon". */
export function supportsAutoDetectedEffectKeywords(cardType: string): boolean {
  return cardType.split('/', 1)[0]!.trim() === 'Digimon';
}

function fieldKeywordLabel(keyword: string): string {
  if (/^Decode(?:\s|\(|$)/i.test(keyword)) return 'Decode';
  if (/^Succession(?:\s|\(|$)/i.test(keyword)) return 'Succession';
  if (/^Partition(?:\s|\(|$)/i.test(keyword)) return 'Partition';
  if (/^Decoy(?:\s|\(|$)/i.test(keyword)) return 'Decoy';
  return keyword;
}

function securityAttackModifier(keyword: string): number | null {
  const match = keyword.match(/^Security(?:\s*Attack|\s*A\.)?\s*([+-])\s*(\d+)/i);
  if (!match) return null;
  const value = Number(match[2]);
  return match[1] === '-' ? -value : value;
}

/** Legacy `extractStandaloneEffectKeywords`: unique keyword labels of standalone keyword lines. */
export function extractStandaloneEffectKeywords(effect?: string | null): string[] {
  if (!effect) return [];
  const keywords = effect.split(/\r?\n/).flatMap((line) => {
    if (!standaloneKeywordLine.test(line)) return [];
    return Array.from(line.matchAll(keywordTag), (m) => m[1]!.trim())
      .filter(Boolean)
      .filter((k) => securityAttackModifier(k) === null)
      .map(fieldKeywordLabel);
  });
  return [...new Set(keywords)];
}

/** Legacy `extractStandaloneSecurityAttackModifier`: sum of standalone ＜Security Attack ±n＞ tags. */
export function extractStandaloneSecurityAttackModifier(effect?: string | null): number {
  if (!effect) return 0;
  return effect.split(/\r?\n/).reduce((total, line) => {
    if (!standaloneKeywordLine.test(line)) return total;
    return (
      total +
      Array.from(
        line.matchAll(keywordTag),
        (m) => securityAttackModifier(m[1]!.trim()) ?? 0,
      ).reduce((sum, n) => sum + n, 0)
    );
  }, 0);
}

/**
 * Keywords a top card shows by itself (legacy `Card.tsx` `displayedKeywords` minus the modifiers):
 * its main effect's standalone keywords, plus the inherited effects of the face-up cards under it.
 * `sources` = the face-up cards below the top card (pass [] outside stacks). Only for Digimon types.
 */
export function detectEffectKeywords(card: Card, sources: readonly Card[] = []): string[] {
  if (!supportsAutoDetectedEffectKeywords(card.cardType)) return [];
  return [
    ...new Set([
      ...extractStandaloneEffectKeywords(card.mainEffect),
      ...sources.flatMap((s) => extractStandaloneEffectKeywords(s.inheritedEffect)),
    ]),
  ];
}

/** Security-attack modifier from effects (legacy `autoDetectedSecurityAttackModifier`). */
export function detectSecurityAttacks(card: Card, sources: readonly Card[] = []): number {
  if (!supportsAutoDetectedEffectKeywords(card.cardType)) return 0;
  return (
    extractStandaloneSecurityAttackModifier(card.mainEffect) +
    sources.reduce((sum, s) => sum + extractStandaloneSecurityAttackModifier(s.inheritedEffect), 0)
  );
}

type Lookup = (cardId: string) => Card | undefined;

/** Catalog cards of the face-up cards under a stack's top card (inherited effects count). */
export function faceUpSourceCards(cards: readonly CardInstance[], catalog: Lookup): Card[] {
  return cards
    .slice(0, -1)
    .filter((c) => c.faceUp)
    .flatMap((c) => catalog(c.cardId) ?? []);
}

/**
 * Keywords the board shows by itself on a stack's top card (#41): `detectEffectKeywords` of the
 * face-up top with the face-up sources. Empty for a face-down or unknown top and for a stack
 * without cards. The one source of the automatic keyword badges and of the modifier dialog's
 * "already applied" filter (human 2026-10-30).
 */
export function detectStackKeywords(cards: readonly CardInstance[], catalog: Lookup): string[] {
  const top = cards.at(-1);
  if (!top || !top.faceUp) return [];
  const card = catalog(top.cardId);
  return card ? detectEffectKeywords(card, faceUpSourceCards(cards, catalog)) : [];
}
