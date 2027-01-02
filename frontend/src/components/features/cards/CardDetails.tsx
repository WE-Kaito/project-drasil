import {
  CUSTOM_CARD_PREFIX,
  digivolveGroups,
  tokenizeEffect,
  type Card,
  type EffectToken,
  type InheritedSource,
  type LinkedCardsInfo,
} from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
  faArrowRight,
  faChild,
  faDragon,
  faEgg,
  faLink,
  faLock,
  faMicrochip,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';
import { Tooltip } from '../../molecules/Tooltip';
import { CARD_COLORS, colorKey, textOnColors } from './cardColors';
import { dualNames, isDualCard, optionSideColors } from './dualCard';
import { useCardTraits } from '../../../data/cardTraits';
import { EffectText } from './EffectText';
import { effectTokens, type EffectField } from './effectTokens';

// Old HybridNames: Tamers with these names keep the "INHERITED EFFECT" heading.
const HYBRID_NAMES = [
  'Takuya Kanbara',
  'Koji Minamoto',
  'Koichi Kimura',
  'Tommy Himi',
  'Zoe Orimoto',
  'J.P. Shibayama',
  'Satsuki Tamahime',
  'Eiji Nagasumi',
  'Marvin Jackson',
  'Xu Yulin',
  'Hacker Judge',
  'Kosuke Kisakata',
];
// X Antibody options keep the "INHERITED EFFECT" heading.
const X_ANTIBODY_OPTIONS = ['BT9-109', 'EX5-070'];

const TYPE_ICONS: Readonly<Record<string, IconDefinition>> = {
  Digimon: faDragon,
  Tamer: faChild,
  Option: faMicrochip,
  'Digi-Egg': faEgg,
};

/** Attribute → icon file under `/icons/attribute/`. Other attributes show no icon. */
const ATTRIBUTE_ICONS: Readonly<Record<string, string>> = {
  Virus: 'virus.webp',
  Data: 'data.webp',
  Vaccine: 'vaccine.webp',
  Free: 'free.webp',
  Variable: 'variable.webp',
  Unknown: 'unknown.webp',
  'NO DATA': 'no-data.webp',
  God: 'appmon/god.png',
  Game: 'appmon/game.png',
  Life: 'appmon/life.png',
  Navi: 'appmon/navi.png',
  Social: 'appmon/social.png',
  System: 'appmon/system.png',
  Tool: 'appmon/tool.png',
};

// Old CardDetails getDnaColor (the digivolve line's variant: else word + " "). "all" is the
// rainbow alone (human 2027-01-01; the old app wrote "ALL 🌈").
const DIGIVOLVE_COLOR: Readonly<Record<string, string>> = {
  red: '🔴',
  yellow: '🟡',
  green: '🟢',
  blue: '🔵',
  purple: '🟣',
  black: '⚫',
  white: '⚪',
  all: '🌈',
};

// Shared box look (old CardDetails `Card` / EffectCard `Wrapper`).
const boxSurface =
  'rounded-[3px] text-[ghostwhite] shadow-[inset_5px_5px_30px_5px_rgba(255,255,255,0.05)] drop-shadow-[0_0_1px_rgba(0,0,0,0.5)]';
const boxBorder = 'border border-[rgba(124,124,118,0.4)]';
const boxBg = 'bg-[rgba(12,21,16,0.25)]';
// Old EffectText and DetailText.
const effectFont = 'text-left font-sans';
const effectText = `${effectFont} font-light text-[1rem] px-[5px] pt-[5px] pb-[2px]`;
const detailText = `${effectFont} font-light text-[18px] leading-[1.4rem] translate-y-[0.1rem] px-[5px] pt-[5px] pb-[2px]`;
const metric = 'font-awsum text-[0.95em] text-[lightcyan]';

/** " Lv.5" with the number in the metric font; any other level text as it is (" Ult."). */
function EvoLevel({ level }: { level: string | null }) {
  if (level === null) return null;
  if (!/^\d+$/.test(level)) return <span>{` ${level}`}</span>;
  return (
    <>
      {' Lv.'}
      <span className={metric}>{level}</span>
    </>
  );
}
// EffectText with a dotted bottom rule (option colour requirement, link requirement).
const separatedText = `${effectFont} font-light text-[1rem] px-[5px] pt-[5px] pb-[0.4em] mb-[0.25em] border-b border-dotted border-[rgba(255,255,255,0.35)]`;
// MUI indigo[500] tooltips of the old details header.
const HEADER_TIP_BG = '#3f51b5';
/** Stands where a card has no number (level, play cost, link DP). */
const NO_VALUE = '–';
const headerTip = 'bg-[#3f51b5] font-sans text-[1.2rem] font-normal text-[ghostwhite]';
// The tooltip's trigger fills the header's height; its icon stands in the middle of it.
const headerIconTrigger = 'flex items-center';

type HeadedVariant = 'main' | 'inherited' | 'security';

// Old EffectCard `Wrapper` with `inherited` (the "digivolution cards" box).
const digivolutionBg =
  'bg-[linear-gradient(to_right_top,rgba(37,170,225,0.2)_0%,rgba(57,190,255,0.2)_20%,rgba(67,190,255,0.2)_75%,rgba(67,200,250,0.15)_100%)]';

/** Effect box (old EffectCard). Special and link boxes have no heading. */
function EffectBox({
  variant,
  children,
}: {
  variant: HeadedVariant | 'digivolution' | 'special' | 'link';
  children: ReactNode;
}) {
  const special = variant === 'special';
  const headed = variant !== 'special' && variant !== 'link';
  const digivolution = variant === 'digivolution';
  return (
    <div
      data-effect-box={variant}
      className={`relative w-[99.25%] ${boxSurface} ${digivolution ? digivolutionBg : boxBg} ${special ? 'effect-special' : boxBorder}`}
    >
      {headed ? (
        <div className={effectText}>
          <div className="relative z-[2] w-full translate-y-[0.35rem] text-start leading-[0.4]">
            <span>{digivolution ? 'DIGIVOLUTION CARDS' : `${variant.toUpperCase()} EFFECT`}</span>
            {digivolution && (
              <FontAwesomeIcon
                icon={faArrowRight}
                className="absolute w-[20px]! translate-x-[2px] -translate-y-[9px] rotate-[135deg] text-[15px] drop-shadow-[0_0_2px_#0000ff]"
              />
            )}
            {variant === 'security' && (
              <FontAwesomeIcon
                icon={faLock}
                className="absolute w-[16px]! translate-x-[2px] -translate-y-[11px] text-[13px]"
              />
            )}
            {variant === 'inherited' && (
              <FontAwesomeIcon
                icon={faArrowRight}
                className="absolute w-[17px]! translate-x-[2px] -translate-y-[11px] -rotate-45 text-[13px]"
              />
            )}
          </div>
          <hr className="my-2 translate-y-[2px] scale-x-[1.025] border-t border-current opacity-40" />
          {children}
        </div>
      ) : (
        <div className={`${effectFont} font-light text-[1rem] px-[5px] pt-[3px]`}>{children}</div>
      )}
    </div>
  );
}

function Effect({ card, field }: { card: Card; field: EffectField }) {
  const traits = useCardTraits();
  // `data-kw-fit`: the line width a too long keyword pill shrinks to (`index.css`, #158)
  return (
    <div data-kw-fit>
      <EffectText tokens={effectTokens(card, field, traits)} />
    </div>
  );
}

/**
 * Old "DIGIVOLUTION CARDS" box: the inherited effects of the cards under the inspected stack top,
 * nearest the top first, each with its "name • Lv.n" line (no level part for level 0 / none).
 */
function DigivolutionCards({ sources }: { sources: readonly InheritedSource[] }) {
  return (
    <EffectBox variant="digivolution">
      <div className="flex flex-col gap-[8px]">
        {sources.map(({ uid, card }) => (
          <div
            key={uid}
            data-inherited-source={card.uniqueCardNumber}
            className="rounded-[4px] border border-[rgba(185,202,216,0.38)] bg-[rgba(8,18,30,0.28)] px-[8px] pt-[7px] pb-[8px] shadow-[inset_0_0_12px_rgba(145,190,220,0.06)]"
          >
            <div className="mb-[6px] text-[0.72em] font-medium tracking-[0.035em] text-[rgba(205,211,218,0.72)]">
              {card.name}
              {card.level ? ` • Lv.${card.level}` : ''}
            </div>
            <Effect card={card} field="inheritedEffect" />
          </div>
        ))}
      </div>
    </EffectBox>
  );
}

/** Tokens of a linked-cards text, once per precomputed info object (stack content). */
const linkedTokens = new WeakMap<
  LinkedCardsInfo,
  { traits: ReadonlySet<string> | undefined; tokens: EffectToken[] }
>();
function tokensOf(info: LinkedCardsInfo, traits: ReadonlySet<string> | undefined): EffectToken[] {
  let entry = linkedTokens.get(info);
  if (!entry || entry.traits !== traits) {
    entry = { traits, tokens: tokenizeEffect(info.effect, traits) };
    linkedTokens.set(info, entry);
  }
  return entry.tokens;
}

/**
 * Old `LinkEffectCard` ("LINKED CARDS"): green box, link icon, the summed link DP on the right,
 * the linked cards' link effects (last attached first) in one text.
 */
function LinkedCards({ info }: { info: LinkedCardsInfo }) {
  const traits = useCardTraits();
  return (
    <div
      data-effect-box="linked"
      className={`relative w-[99.25%] ${boxSurface} ${boxBorder} bg-[linear-gradient(to_right_top,rgba(47,225,172,0.15)_0%,rgba(67,245,192,0.15)_20%,rgba(67,245,192,0.15)_75%,rgba(77,255,200,0.1)_100%)]`}
    >
      <div className={effectText}>
        <div className="relative z-[2] w-full translate-y-[0.35rem] text-start leading-[0.4]">
          <span>LINKED CARDS</span>
          <FontAwesomeIcon
            icon={faLink}
            className="absolute translate-x-[5px] -translate-y-[12px] text-[20px] drop-shadow-[0_0_1px_#00ff00]"
          />
          <span data-testid="linked-dp" className="absolute right-0 [font-weight:bolder]">
            {`+ ${info.dp} DP`}
          </span>
        </div>
        <hr className="my-2 translate-y-[2px] scale-x-[1.025] border-t border-current opacity-40" />
        <div data-kw-fit className="[text-shadow:0_0_3px_#000000]">
          <EffectText tokens={tokensOf(info, traits)} />
        </div>
      </div>
    </div>
  );
}

/**
 * The header's coloured middle (human 2026-12-25; before: each colour's area carried the colour's
 * word, the name stood as a heading above the header): the name stands on the card's colours, and
 * every colour's word moves, tiny, into the bottom-right corner of its area (with two or more
 * colours the first one's into the bottom-left corner). `headingId` makes the
 * name the details' heading (a dual card's sides are plain text under one hidden heading). Long
 * names are set smaller and wrap; the header grows with them.
 */
function ColorHeader({
  colors,
  title,
  headingId,
  heading = false,
}: {
  colors: readonly string[];
  title: string;
  headingId?: string;
  heading?: boolean;
}) {
  const Name = heading ? 'h2' : 'span';
  return (
    <div
      data-side-header
      className="relative flex min-h-[30px] w-full min-w-0 items-center justify-center px-[6px] py-[2px]"
    >
      <div className="absolute inset-0 flex">
        {colors.map((color, i) => {
          const [bg, text] = CARD_COLORS[color] ?? ['bg-transparent', 'text-[whitesmoke]'];
          return (
            <div key={color + i} data-color={color} className={`relative h-full w-full ${bg}`}>
              <span
                data-testid="side-color"
                // with several colours the first one's word stands in the left corner, away from
                // the next colour's area (human 2026-12-25)
                className={`absolute ${i === 0 && colors.length > 1 ? 'left-[3px]' : 'right-[3px]'} bottom-px font-sans text-[9px] leading-none font-normal ${text} ${text === 'text-black' ? '' : '[text-shadow:0_0_2px_#000000]'}`}
              >
                {color}
              </span>
            </div>
          );
        })}
      </div>
      <Name
        id={headingId}
        data-testid="side-name"
        className={`relative translate-y-[0.125rem] text-center font-sans leading-none font-normal text-balance ${title.length >= 24 ? 'text-[1.05rem]' : 'text-[1.4rem]'} ${textOnColors(colorKey(colors))}`}
      >
        {title}
      </Name>
    </div>
  );
}

function TypeIcons({ cardType }: { cardType: string }) {
  const parts = cardType.split('/');
  return (
    <span className="flex shrink-0 items-center">
      {parts.map((part, i) => {
        const icon = TYPE_ICONS[part];
        return icon ? (
          <FontAwesomeIcon
            key={part}
            icon={icon}
            aria-hidden
            className={`h-[22px]! w-[26px]! py-[2px] text-[ghostwhite] ${parts.length > 1 ? (i === 0 ? 'pr-px pl-[2px]' : 'pr-[2px] pl-px') : 'px-[2px]'}`}
          />
        ) : null;
      })}
    </span>
  );
}

/**
 * Card details content (old CardDetails.tsx): type / name-on-colours / attribute header (human
 * 2026-12-25; before: name, traits, then the header with the colours' words), traits, stats,
 * effect boxes in the old order (in a game with the "LINKED CARDS" and "DIGIVOLUTION CARDS" boxes
 * of the inspected stack before the card's own inherited effect), footer with illustrator and Rulings link. Missing
 * numbers read "–" (level, play cost, link DP; human 2027-01-02, the old app wrote 0); DP without a
 * value is left out; stage and illustrator default to "".
 * `nameId` names the dialog that shows it.
 */
export function CardDetails({
  card,
  nameId,
  inherited = [],
  linked = null,
  illustratorSuffix,
}: {
  card: Card;
  nameId?: string;
  /** In a game: the digivolution sources of the inspected stack top (legacy `inheritCardInfo`). */
  inherited?: readonly InheritedSource[];
  /** In a game: the linked cards of the inspected battle-area top (legacy `linkCardInfo`). */
  linked?: LinkedCardsInfo | null;
  /** Shown after the illustrator (the custom card creator's account, human 2026-11-16). */
  illustratorSuffix?: ReactNode;
}) {
  const { name, cardType, cardNumber, attribute, aceEffect } = card;
  // A dual card (human 2026-12-25): the Digimon's and the Option's name each on its own header.
  const dual = isDualCard(card);
  const [digimonName = name, optionName = digimonName] = dual ? dualNames(name) : [name];
  // A number the card does not have reads "–" (human 2027-01-02; before: 0, as in the old app).
  // No card is level 0; a cost of 0 is a real cost ("Use: 0").
  const level = card.level || NO_VALUE;
  const playCost = card.playCost ?? NO_VALUE;
  const dp = card.dp ?? 0;
  const stage = card.stage ?? '';
  const illustrator = card.illustrator ?? '';
  const linkDP = card.linkDP ?? 0;
  // Conditions with the same cost and level read as one: "from 🔴 | 🔵 Lv.4". Until 2027-01-01
  // the line named the first condition's cost and level for the colours of all of them.
  const evoGroups = digivolveGroups(card.digivolveConditions);
  const sameEvoCost = evoGroups.every((group) => group.cost === evoGroups[0]!.cost);
  const aceOverflow = aceEffect ? aceEffect[aceEffect.indexOf('-') + 1] : null;
  const inheritedVariant: HeadedVariant =
    (cardType === 'Option' && !X_ANTIBODY_OPTIONS.includes(String(cardNumber))) ||
    (cardType === 'Tamer' && !HYBRID_NAMES.includes(name))
      ? 'security'
      : 'inherited';

  // Traits: under the header that carries the name (human 2026-12-25; before: between the name
  // heading and the header).
  const traits = (
    <span data-testid="details-traits" className="text-center">
      {card.digiType.map((type, i) => (
        <span
          key={type}
          className="inline-block font-sans text-[1.25rem] leading-none font-light text-[whitesmoke]"
        >
          {i !== 0 && <span className="whitespace-pre"> | </span>}
          {type}
        </span>
      ))}
    </span>
  );

  return (
    <div className="flex h-fit w-full flex-col gap-[8px] rounded-[5px] p-[5px]">
      {dual && (
        // the two names stand on the headers; one hidden heading carries the whole name
        <h2 id={nameId} className="sr-only">
          {name}
        </h2>
      )}

      <div
        className={`relative z-[1] flex h-full w-[calc(100%-4px)] flex-row justify-between gap-[2px] ${boxSurface} ${boxBg} ${boxBorder}`}
      >
        {!!cardType && (
          <Tooltip
            content={dual ? 'Digimon' : cardType}
            className={headerTip}
            arrowColor={HEADER_TIP_BG}
            triggerClassName={headerIconTrigger}
          >
            <TypeIcons cardType={dual ? 'Digimon' : cardType} />
          </Tooltip>
        )}

        <ColorHeader
          colors={card.color}
          title={dual ? digimonName : name}
          heading={!dual}
          headingId={dual ? undefined : nameId}
        />

        {!!attribute && (
          <Tooltip
            content={attribute}
            className={headerTip}
            arrowColor={HEADER_TIP_BG}
            triggerClassName={headerIconTrigger}
          >
            <img
              width={30}
              className="w-[30px] max-w-none p-[2px]"
              alt="attribute"
              src={
                ATTRIBUTE_ICONS[attribute]
                  ? `/icons/attribute/${ATTRIBUTE_ICONS[attribute]}`
                  : undefined
              }
            />
          </Tooltip>
        )}
      </div>

      {traits}

      <div
        data-ace={aceOverflow ? true : undefined}
        className={`relative z-[1] flex h-full w-[99.25%] flex-col ${boxSurface} ${aceOverflow ? 'ace-metal' : `${boxBg} ${boxBorder}`}`}
      >
        <div className="flex w-full items-center justify-between">
          {['Digimon', 'Digi-Egg', 'Digimon/Option'].includes(cardType) && (
            <div className={detailText}>
              Lv.
              <span className={metric}>{level}</span>
            </div>
          )}
          {!!stage && (
            <div className={detailText}>
              {'Stage: '}
              <span className={metric}>{stage}</span>
            </div>
          )}
          {!!dp && (
            <div className={detailText}>
              DP: <span className={metric}>{dp}</span>
            </div>
          )}
          {!!aceEffect && (
            <Tooltip
              arrowColor={HEADER_TIP_BG}
              content={`As this card moves from the battle area or under a card to another area, lose ${aceOverflow} memory.`}
              className={headerTip}
            >
              <span className="bg-[linear-gradient(320deg,#d2d2d2,#757575)] bg-clip-text pr-[6px] font-sakana text-[20px] leading-none text-transparent drop-shadow-[0_0_2px_#000000] [text-shadow:none]">
                ACE-{aceOverflow}
              </span>
            </Tooltip>
          )}
        </div>

        <div className="flex w-[calc(100%-4px)] items-center justify-between pr-[4px]">
          {cardType !== 'Digi-Egg' && (
            <div className={detailText}>
              {dual ? (
                // the Digimon side has no play cost; the use cost stands on the Option header
                <>
                  {"Can't "}
                  <span className="font-bold">play</span>
                </>
              ) : (
                <>
                  {cardType === 'Option' ? 'Use: ' : 'Play: '}
                  <span className={metric}>{playCost}</span>
                </>
              )}
            </div>
          )}
          {evoGroups[0] && (
            <div className="flex translate-y-[2px] gap-[7px]" data-testid="details-digivolve">
              {/* One cost for all (the usual card): named once, in front. */}
              {sameEvoCost && (
                <div>
                  <span>{'Digivolve: '}</span>
                  <span className={metric}>{evoGroups[0].cost}</span>
                </div>
              )}
              <div>
                {!sameEvoCost && <span>{'Digivolve: '}</span>}
                {evoGroups.map((group, g) => (
                  <span key={`${group.cost}|${group.level}`}>
                    {g !== 0 && ' | '}
                    {!sameEvoCost && <span className={metric}>{group.cost}</span>}
                    {(g === 0 || !sameEvoCost) && <span className="text-[12px]">{' from '}</span>}
                    {group.colors.map((color, i) => (
                      <span key={color + i}>
                        {i !== 0 && ' | '}
                        {DIGIVOLVE_COLOR[color.toLowerCase()] ?? `${color.toLowerCase()} `}
                      </span>
                    ))}
                    <EvoLevel level={group.level} />
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex w-full flex-col items-center justify-start gap-[8px]">
        {card.dnaDigivolve && (
          <EffectBox variant="special">
            <Effect card={card} field="dnaDigivolve" />
          </EffectBox>
        )}
        {card.burstDigivolve && (
          <EffectBox variant="special">
            <Effect card={card} field="burstDigivolve" />
          </EffectBox>
        )}
        {card.specialDigivolve && (
          <EffectBox variant="special">
            <Effect card={card} field="specialDigivolve" />
          </EffectBox>
        )}
        {card.digiXros && (
          <EffectBox variant="special">
            <Effect card={card} field="digiXros" />
          </EffectBox>
        )}
        {card.assembly && (
          <EffectBox variant="special">
            <Effect card={card} field="assembly" />
          </EffectBox>
        )}
        {card.dualEffect && (
          <div data-effect-box="dual" className={`${effectText} w-[99.25%]`}>
            <Effect card={card} field="dualEffect" />
          </div>
        )}
        {card.mainEffect && (
          <EffectBox variant="main">
            <Effect card={card} field="mainEffect" />
          </EffectBox>
        )}
        {!dual && (card.optionCardEffect || card.optionCardColorRequirement) && (
          <EffectBox variant="special">
            <div className="flex w-full flex-col">
              {card.optionCardColorRequirement && (
                <div className={separatedText}>
                  <Effect card={card} field="optionColor" />
                </div>
              )}
              {card.optionCardEffect && (
                <div className={effectText}>
                  <Effect card={card} field="optionCardEffect" />
                </div>
              )}
            </div>
          </EffectBox>
        )}
        {(card.linkEffect || linkDP !== 0) && (
          <EffectBox variant="link">
            <div className="mb-px flex items-center">
              <div className="flex w-full flex-col">
                <div className={separatedText}>
                  <Effect card={card} field="linkRequirement" />
                </div>
                <div className={effectText}>
                  <Effect card={card} field="linkEffect" />
                </div>
              </div>
              <div className="mb-[0.15em] flex w-fit flex-col items-center rounded-[3px] border border-[rgba(255,255,255,0.25)] bg-[linear-gradient(to_right_top,rgba(47,225,172,0.4)_0%,rgba(67,245,192,0.4)_20%,rgba(67,245,192,0.3)_75%,rgba(77,255,200,0.2)_100%)] px-[10px] pt-[8px] pb-[4px] [text-shadow:0_0_2px_#000000]">
                <span className="text-[1.1em] leading-none font-medium">{'+ DP'}</span>
                <span className="min-w-[4ch] font-awsum">{linkDP || NO_VALUE}</span>
              </div>
            </div>
          </EffectBox>
        )}
        {card.rule && (
          <div
            data-effect-box="rule"
            className={`relative w-[99.25%] ${boxSurface} ${boxBorder} bg-[rgba(255,255,255,0.675)]`}
          >
            <div
              className={`${effectFont} font-medium text-[1rem] px-[5px] pt-[5px] pb-[2px] text-black`}
            >
              <Effect card={card} field="rule" />
            </div>
          </div>
        )}
        {linked && <LinkedCards info={linked} />}
        {inherited.length > 0 && <DigivolutionCards sources={inherited} />}
        {card.inheritedEffect && (
          <EffectBox variant={inheritedVariant}>
            <Effect card={card} field="inheritedEffect" />
          </EffectBox>
        )}
        {dual && (
          // The Option side under the Digimon's effects: its own header (name on the Option
          // side's colours, use cost on the right), then its effect as a main effect box.
          <>
            <div
              data-testid="option-header"
              className={`relative z-[1] flex w-[calc(100%-4px)] flex-row justify-between gap-[2px] ${boxSurface} ${boxBg} ${boxBorder}`}
            >
              <Tooltip
                content="Option"
                className={headerTip}
                arrowColor={HEADER_TIP_BG}
                triggerClassName={headerIconTrigger}
              >
                <TypeIcons cardType="Option" />
              </Tooltip>
              <ColorHeader colors={optionSideColors(card)} title={optionName} />
              <div className={`${detailText} shrink-0 pr-[6px] whitespace-nowrap`}>
                {'Use: '}
                <span className={metric}>{playCost}</span>
              </div>
            </div>
            {card.optionCardEffect && (
              <EffectBox variant="main">
                <Effect card={card} field="optionCardEffect" />
              </EffectBox>
            )}
          </>
        )}
        {card.securityEffect && (
          <EffectBox variant="security">
            <Effect card={card} field="securityEffect" />
          </EffectBox>
        )}

        <div className="flex w-full justify-between">
          {cardNumber && <div className={`${detailText} w-fit text-nowrap`}>{cardNumber}</div>}
          <div className={`${detailText} w-fit text-nowrap`}>
            {'✒️ '}
            {illustrator}
            {illustratorSuffix && (
              <>
                {illustrator ? ' ' : ''}
                {illustratorSuffix}
              </>
            )}
          </div>
          {/* Custom cards have no rulings page (human 2027-01-01). */}
          {cardNumber && !String(cardNumber).startsWith(CUSTOM_CARD_PREFIX) && (
            <div className={detailText}>
              <a
                href={`https://digimoncardgame.fandom.com/wiki/${cardNumber}/Rulings`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-[5px] border border-[rgba(22,171,255,0.15)] bg-[rgba(56,111,240,0.15)] pt-[3px] pr-[3px] pb-px font-medium text-nowrap text-[ghostwhite] shadow-[inset_5px_5px_5px_5px_rgba(255,255,255,0.05)] hover:border-[rgba(22,171,255,0.25)] hover:bg-[rgba(56,111,240,0.5)]"
              >
                <span className="pointer-events-none">ℹ️ Rulings</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
