import {
  customCardImagePath,
  customCardNumber,
  digivolveLevelText,
  type AdminCustomCardDto,
  type Card,
  type CustomCardDto,
} from '@drasil/shared';
import type { AdminCustomCardRow, CustomCardMeta } from './customCardStore';

/*
 * Rows → API shapes (ADR-091). The stored card carries no number or image: both come from the row
 * (`id` → `CUSTOM-001`, `updated_at` → the image version), so they can never be forged or stale.
 */

/** The card as the card index and the games see it. */
export function customCardOf(row: Pick<CustomCardMeta, 'id' | 'card' | 'updatedAt'>): Card {
  const number = customCardNumber(row.id);
  return {
    ...row.card,
    // cards saved before 2027-01-01 hold their condition levels as numbers
    digivolveConditions: row.card.digivolveConditions.map((condition) => ({
      ...condition,
      level: digivolveLevelText(condition.level),
    })),
    uniqueCardNumber: number,
    cardNumber: number,
    imgUrl: customCardImagePath(number, row.updatedAt.getTime()),
    restrictions: null,
  };
}

export const toCustomCardDto = (row: CustomCardMeta): CustomCardDto => ({
  number: customCardNumber(row.id),
  card: customCardOf(row),
  art: row.art,
  artUrl: row.artUrl,
  approved: row.approved,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export const toAdminCustomCardDto = (row: AdminCustomCardRow): AdminCustomCardDto => ({
  ...toCustomCardDto(row),
  owner: { id: row.ownerId, displayName: row.ownerName, discordId: row.ownerDiscordId },
  approvedAt: row.approvedAt?.toISOString() ?? null,
  approvedBy: row.approved ? row.approvedByName : null,
});
