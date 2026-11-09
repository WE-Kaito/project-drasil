/**
 * Token catalog, transcribed from legacy `frontend/src/utils/tokens.ts` (`tokenCollection`).
 * Images are copied verbatim to `frontend/public/tokens/`.
 *
 * Ids: the legacy `uniqueCardNumber`, except Petrification (legacy reused "AthoRenePor-TOKEN",
 * divergence #27). The legacy fallback `generalToken` (unknown names) is not a catalog entry (#28).
 */
import type { Card, CardRestrictions } from '../types/card';

export const TOKEN_IMAGE_DIR = '/tokens/';

const tokenEffect = (digimon: string): string =>
  `•This card can be used as a [${digimon}] token.\n•Tokens can't be included in decks.\n•Tokens can't digivolve or be used as digivolution cards.\n•Tokens are removed from the game when they leave play.`;

const emptyRestrictions: CardRestrictions = { chinese: '', english: '', japanese: '', korean: '' };

interface TokenFields {
  id: string;
  image: string;
  name: string;
  color: string[];
  dp: number | null;
  mainEffect: string | null;
  illustrator: string;
  level?: number;
  playCost?: number;
  attribute?: string;
  stage?: string;
  digiType?: string[];
}

const token = (t: TokenFields): Card => ({
  uniqueCardNumber: t.id,
  name: t.name,
  imgUrl: `${TOKEN_IMAGE_DIR}${t.image}`,
  cardType: 'Digimon',
  color: t.color,
  attribute: t.attribute ?? null,
  cardNumber: '',
  digivolveConditions: [],
  specialDigivolve: null,
  stage: t.stage ?? null,
  digiType: t.digiType ?? [],
  dp: t.dp,
  playCost: t.playCost ?? null,
  level: t.level ?? null,
  mainEffect: t.mainEffect,
  inheritedEffect: null,
  aceEffect: null,
  burstDigivolve: null,
  digiXros: null,
  dnaDigivolve: null,
  securityEffect: null,
  rule: null,
  linkDP: null,
  linkEffect: null,
  linkRequirement: null,
  assembly: null,
  dualEffect: null,
  optionCardColorRequirement: null,
  optionCardEffect: null,
  restrictions: emptyRestrictions,
  illustrator: t.illustrator,
  rarity: null,
});

const SERGIO = 'Template By SergioGranSol';
const NANAMI = '765Nanami';

/** Id of the legacy blank token (the test-mode opponent's battle area starts with one). */
export const BLANK_TOKEN_ID = 'TOKEN';

/** Legacy `blankToken` (= `generalToken` with name "_BLANK", dp 0). */
const blank: Card = token({
  id: BLANK_TOKEN_ID,
  image: 'tokenCard.jpg',
  name: '_BLANK',
  color: ['Unknown'],
  attribute: 'Unknown',
  dp: 0,
  mainEffect: null,
  illustrator: '',
});

/** Legacy `tokenCollection` order (picker order). */
export const TOKENS: readonly Card[] = [
  blank,
  token({
    id: 'BT14-018-Amon-TOKEN',
    image: 'Amon.webp',
    name: 'Amon of Crimson Flame',
    color: ['Red'],
    dp: 6000,
    mainEffect: '＜Rush＞\n' + tokenEffect('Amon of Crimson Flame'),
    illustrator: SERGIO,
  }),
  token({
    id: 'AthoRenePor-TOKEN',
    image: 'ARP_Token.webp',
    name: 'Atho, Rene & Por',
    color: ['White'],
    dp: 6000,
    mainEffect: '＜Reboot＞ ＜Blocker＞ ＜Decoy (Red/Black)＞.\n' + tokenEffect('Atho, Rene & Por'),
    illustrator: NANAMI,
  }),
  token({
    id: 'DIABOROMON-TOKEN',
    image: 'Diaboromon.webp',
    name: 'Diaboromon',
    color: ['White'],
    level: 6,
    playCost: 14,
    dp: 3000,
    attribute: 'Unknown',
    stage: 'Mega',
    digiType: ['Unidentified'],
    mainEffect: tokenEffect('Diaboromon'),
    illustrator: SERGIO,
  }),
  token({
    id: 'Familiar-TOKEN',
    image: 'Familiar_Token.webp',
    name: 'Familiar',
    color: ['Yellow'],
    dp: 3000,
    mainEffect:
      "[On Deletion] 1 of your opponent's Digimon gets -3000 DP for the turn.\n" +
      tokenEffect('Familiar'),
    illustrator: NANAMI,
  }),
  token({
    id: 'EX5-058-TOKEN',
    image: 'Fujitsumon.webp',
    name: 'Fujitsumon',
    color: ['Purple'],
    dp: 3000,
    mainEffect:
      "[All Turns] This Digimon doesn't unsuspend.\n[On Deletion] Trash 1 card in your hand.\n" +
      tokenEffect('Fujitsumon'),
    illustrator: SERGIO,
  }),
  token({
    id: 'LM-018-TOKEN',
    image: 'Gyuukimon.webp',
    name: 'Gyuukimon',
    color: ['Purple'],
    level: 5,
    playCost: 7,
    dp: 6000,
    attribute: 'Virus',
    stage: 'Ultimate',
    digiType: ['Dark Animal'],
    mainEffect: tokenEffect('Gyuukimon'),
    illustrator: SERGIO,
  }),
  token({
    id: 'Hinukamuy-TOKEN',
    image: 'Hinukamuy_Token.png',
    name: 'Hinukamuy',
    color: ['White'],
    dp: 6000,
    mainEffect: '＜Alliance＞ ＜Reboot＞ ＜Blocker＞\n' + tokenEffect('Hinukamuy'),
    illustrator: NANAMI,
  }),
  token({
    id: 'BT16-052-TOKEN',
    image: 'KoHagurumon.webp',
    name: 'KoHagurumon',
    color: ['Black'],
    dp: 1000,
    mainEffect: '＜Blocker＞ ＜Decoy (Black)＞\n' + tokenEffect('KoHagurumon'),
    illustrator: SERGIO,
  }),
  token({
    id: 'Kotenken-TOKEN',
    image: 'Kotenken_Token.jpg',
    name: 'Kotenken',
    color: ['Black'],
    dp: 9000,
    mainEffect: '＜Blocker＞\n' + tokenEffect('Kotenken'),
    illustrator: NANAMI,
  }),
  token({
    id: 'Paishu-TOKEN',
    image: 'Paishu_Token.jpg',
    name: 'Paishu',
    color: ['Yellow'],
    dp: 6000,
    mainEffect: '＜Guard＞ ＜Blocker＞\n' + tokenEffect('Paishu'),
    illustrator: NANAMI,
  }),
  token({
    id: 'Petrification-TOKEN',
    image: 'Petrification_Token.webp',
    name: 'Petrification',
    color: ['White'],
    dp: 3000,
    mainEffect:
      "[On Deletion] Trash your top security card.\n[Your Turn] This Digimon can't suspend.\n" +
      tokenEffect('Petrification'),
    illustrator: NANAMI,
  }),
  token({
    id: 'PipeFox-TOKEN',
    image: 'Fox_Token.webp',
    name: 'Pipe Fox',
    color: ['Yellow'],
    dp: 6000,
    mainEffect: '＜Blocker＞.\n' + tokenEffect('Pipe Fox'),
    illustrator: NANAMI,
  }),
  token({
    id: 'BT19-091-Rapidmon-TOKEN',
    image: 'Rapidmon.png',
    name: 'Rapidmon',
    color: ['Green'],
    dp: 6000,
    mainEffect: tokenEffect('Rapidmon'),
    illustrator: NANAMI,
  }),
  token({
    id: 'BT19-091-Taomon-TOKEN',
    image: 'Taomon.png',
    name: 'Taomon',
    color: ['Yellow'],
    dp: 6000,
    mainEffect: tokenEffect('Taomon'),
    illustrator: NANAMI,
  }),
  token({
    id: 'UkanoMitama-TOKEN',
    image: 'Mitama_Token.webp',
    name: 'Uka no Mitama',
    color: ['Yellow'],
    dp: 9000,
    mainEffect: '＜Rush＞.\n' + tokenEffect('Uka no Mitama'),
    illustrator: NANAMI,
  }),
  token({
    id: 'BT14-018-Umon-TOKEN',
    image: 'Umon.webp',
    name: 'Umon of Blue Thunder',
    color: ['Yellow'],
    dp: 6000,
    mainEffect: '＜Blocker＞\n' + tokenEffect('Umon of Blue Thunder'),
    illustrator: SERGIO,
  }),
  token({
    id: 'EX7-058-TOKEN',
    image: 'VoleeUndZerdruecken.webp',
    name: 'Volée & Zerdrücken',
    color: ['Purple'],
    level: 4,
    dp: 5000,
    mainEffect: '＜Blocker＞ ＜Retaliation＞\n' + tokenEffect('Volée & Zerdrücken'),
    illustrator: SERGIO,
  }),
  token({
    id: 'BT19-091-WarGrowlmon-TOKEN',
    image: 'WarGrowlmon.png',
    name: 'WarGrowlmon',
    color: ['Red'],
    dp: 6000,
    mainEffect: tokenEffect('WarGrowlmon'),
    illustrator: NANAMI,
  }),
];

const BY_ID: ReadonlyMap<string, Card> = new Map(TOKENS.map((t) => [t.uniqueCardNumber, t]));

/** Token catalog lookup by token id; `undefined` for anything that is not a token. */
export const findToken = (tokenId: string): Card | undefined => BY_ID.get(tokenId);
