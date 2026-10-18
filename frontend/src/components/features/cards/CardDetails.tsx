import type { Card } from '@drasil/shared';
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
  faArrowRight,
  faChild,
  faDragon,
  faEgg,
  faLock,
  faMicrochip,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';
import { Tooltip } from '../../molecules/Tooltip';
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

const ATTRIBUTE_ICONS: Readonly<Record<string, string>> = {
  Virus: 'virus',
  Data: 'data',
  Vaccine: 'vaccine',
  Free: 'free',
  Variable: 'variable',
  Unknown: 'unknown',
  God: 'appmon/god',
  Game: 'appmon/game',
  Life: 'appmon/life',
  Navi: 'appmon/navi',
  Social: 'appmon/social',
  System: 'appmon/system',
  Tool: 'appmon/tool',
};

// Old ColorSpan getCardColor: [background, text colour]; unknown colours are transparent.
const CARD_COLORS: Readonly<Record<string, readonly [string, string]>> = {
  Red: ['bg-[#b02626]', 'text-[ghostwhite]'],
  Yellow: ['bg-[#cbbc2f]', 'text-black'],
  Green: ['bg-[#0c8a3e]', 'text-[ghostwhite]'],
  Blue: ['bg-[#017fc2]', 'text-[ghostwhite]'],
  Purple: ['bg-[#7f2dbd]', 'text-[ghostwhite]'],
  Black: ['bg-[#212121]', 'text-[ghostwhite]'],
  White: ['bg-[#DBDBDB]', 'text-black'],
};

// Old CardDetails getDnaColor (the digivolve line's variant: "all" → "ALL 🌈", else word + " ").
const DIGIVOLVE_COLOR: Readonly<Record<string, string>> = {
  red: '🔴',
  yellow: '🟡',
  green: '🟢',
  blue: '🔵',
  purple: '🟣',
  black: '⚫',
  white: '⚪',
  all: 'ALL 🌈',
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
// EffectText with a dotted bottom rule (option colour requirement, link requirement).
const separatedText = `${effectFont} font-light text-[1rem] px-[5px] pt-[5px] pb-[0.4em] mb-[0.25em] border-b border-dotted border-[rgba(255,255,255,0.35)]`;
// MUI indigo[500] tooltips of the old details header.
const HEADER_TIP_BG = '#3f51b5';
const headerTip = 'bg-[#3f51b5] font-sans text-[1.2rem] font-normal text-[ghostwhite]';

type HeadedVariant = 'main' | 'inherited' | 'security';

/** Effect box (old EffectCard). Special and link boxes have no heading. */
function EffectBox({
  variant,
  children,
}: {
  variant: HeadedVariant | 'special' | 'link';
  children: ReactNode;
}) {
  const special = variant === 'special';
  const headed = variant !== 'special' && variant !== 'link';
  return (
    <div
      data-effect-box={variant}
      className={`relative w-[99.25%] ${boxSurface} ${boxBg} ${special ? 'effect-special' : boxBorder}`}
    >
      {headed ? (
        <div className={effectText}>
          <div className="relative z-[2] w-full translate-y-[0.35rem] text-start leading-[0.4]">
            <span>{variant.toUpperCase()} EFFECT</span>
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
  return <EffectText tokens={effectTokens(card, field)} />;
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
 * Card details content (old CardDetails.tsx outside the game): name, traits, type/colour/attribute
 * header, stats, effect boxes in the old order, footer with illustrator and Rulings link. Missing
 * numbers default as in the old app (level, play cost, DP and link DP 0; stage and illustrator "").
 * `nameId` names the dialog that shows it.
 */
export function CardDetails({ card, nameId }: { card: Card; nameId?: string }) {
  const { name, cardType, cardNumber, attribute, aceEffect } = card;
  const level = card.level ?? 0;
  const playCost = card.playCost ?? 0;
  const dp = card.dp ?? 0;
  const stage = card.stage ?? '';
  const illustrator = card.illustrator ?? '';
  const linkDP = card.linkDP ?? 0;
  const conditions = card.digivolveConditions;
  const aceOverflow = aceEffect ? aceEffect[aceEffect.indexOf('-') + 1] : null;
  const inheritedVariant: HeadedVariant =
    (cardType === 'Option' && !X_ANTIBODY_OPTIONS.includes(String(cardNumber))) ||
    (cardType === 'Tamer' && !HYBRID_NAMES.includes(name))
      ? 'security'
      : 'inherited';

  return (
    <div className="flex h-fit w-full flex-col gap-[8px] rounded-[5px] p-[5px]">
      {!!name && (
        <h2
          id={nameId}
          className={`block text-center font-sans leading-[0.7] font-normal text-[ghostwhite] ${name.length >= 30 ? 'text-[1.25rem]' : 'text-[1.8rem]'}`}
        >
          {name}
        </h2>
      )}

      <span className="text-center">
        {card.digiType.map((type, i) => (
          <span
            key={type}
            className="inline-block font-sans text-[1.25rem] leading-none font-light text-[whitesmoke]"
          >
            {i !== 0 && ' | '}
            {type}
          </span>
        ))}
      </span>

      <div
        className={`relative z-[1] flex h-full w-[calc(100%-4px)] flex-row justify-between gap-[2px] ${boxSurface} ${boxBg} ${boxBorder}`}
      >
        {!!cardType && (
          <Tooltip content={cardType} className={headerTip} arrowColor={HEADER_TIP_BG}>
            <TypeIcons cardType={cardType} />
          </Tooltip>
        )}

        <div className="flex w-full">
          {card.color.map((color, i) => {
            const [bg, text] = CARD_COLORS[color] ?? ['bg-transparent', 'text-[whitesmoke]'];
            return (
              <div
                key={color + i}
                className={`flex h-full w-full items-center justify-center ${bg} ${text === 'text-black' ? '' : '[text-shadow:0_0_3px_#000000]'}`}
              >
                <span
                  className={`inline-block translate-y-[0.175rem] font-sans text-[1.5rem] leading-none font-normal ${text}`}
                >
                  {color}
                </span>
              </div>
            );
          })}
        </div>

        {!!attribute && (
          <Tooltip content={attribute} className={headerTip} arrowColor={HEADER_TIP_BG}>
            <img
              width={30}
              className="w-[30px] max-w-none p-[2px]"
              alt="attribute"
              src={
                ATTRIBUTE_ICONS[attribute]
                  ? `/icons/attribute/${ATTRIBUTE_ICONS[attribute]}.png`
                  : undefined
              }
            />
          </Tooltip>
        )}
      </div>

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
              {['Option', 'Digimon/Option'].includes(cardType) ? 'Use: ' : 'Play: '}
              <span className={metric}>{playCost}</span>
            </div>
          )}
          {conditions[0] && (
            <div className="flex translate-y-[2px] gap-[7px]">
              <div>
                <span>{'Digivolve: '}</span>
                <span className={metric}>{conditions[0].cost}</span>
              </div>
              <div>
                <span className="text-[12px]">{' from '}</span>
                {conditions.map((condition, i) => (
                  <span key={condition.color + i}>
                    {i !== 0 && ' | '}
                    {DIGIVOLVE_COLOR[condition.color.toLowerCase()] ??
                      `${condition.color.toLowerCase()} `}
                  </span>
                ))}
                {' Lv.'}
                <span className={metric}>{conditions[0].level}</span>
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
        {(card.optionCardEffect || card.optionCardColorRequirement) && (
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
                <span className="min-w-[4ch] font-awsum">{linkDP}</span>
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
        {card.inheritedEffect && (
          <EffectBox variant={inheritedVariant}>
            <Effect card={card} field="inheritedEffect" />
          </EffectBox>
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
          </div>
          {cardNumber && (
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
