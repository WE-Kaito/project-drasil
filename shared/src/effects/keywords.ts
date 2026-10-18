/**
 * Angle-bracket keyword explanations and ruling-page slugs (old `KeywordTooltip.tsx`), verbatim.
 * Both are matched by `startsWith` in this exact order: the first prefix wins ("Blast DNA" before
 * "Blast", "Security" also covers "Security Attack +1"). Keywords without an entry explain as ""
 * and link to the empty slug, as before; Ascension, Detach, Engage and Guard have an explanation but
 * no slug in the old app.
 */
export const KEYWORD_EXPLANATIONS: readonly (readonly [prefix: string, explanation: string])[] = [
  [
    'Alliance',
    "When this Digimon attacks, by suspending 1 of your other Digimon, add the suspended Digimon's DP to this Digimon and it gains ＜Security Attack +1＞ for the attack.",
  ],
  [
    'Armor',
    'When this Digimon would be deleted, you may trash the top card of this Digimon to prevent that deletion.',
  ],
  ['Ascension', 'When this Digimon is deleted, you may place that card as your top security card.'],
  [
    'Barrier',
    'When this Digimon would be deleted in battle, by trashing the top card of your security stack, prevent that deletion.',
  ],
  ['Blast DNA', 'Your Digimon may digivolve into this card without paying the cost.'],
  ['Blast', 'Your Digimon may digivolve into this card without paying the cost.'],
  ['Blitz', 'This Digimon can attack when your opponent has 1 or more memory.'],
  ['Blocker', 'This Digimon can block in the blocker timing'],
  [
    'Collision',
    "During this Digimon's attack, all of your opponent's Digimon gain ＜Blocker＞, and the opponent blocks if able.",
  ],
  [
    'De-Digivolve',
    "Trash up to X cards from the top of one of your opponent's Digimon. If it has no digivolution cards, or becomes a level 3 Digimon, you can't trash any more cards.",
  ],
  [
    'Decode',
    'When this Digimon would leave the battle area other than in battle, you may play 1 specified Digimon card from its digivolution cards without paying the cost.',
  ],
  [
    'Decoy',
    "When your opponent's effects would delete any of your other X Digimon, by deleting this Digimon, 1 of those Digimon isn't deleted.",
  ],
  [
    'Delay',
    'After this card is placed, by trashing it next turn or later, activate the effect below.',
  ],
  [
    'Detach',
    "When this Digimon would leave the battle area other than by your effects, by trashing 1 of its specified link cards, it doesn't leave.",
  ],
  ['Digi-Burst', "Trash X of this Digimon's digivolution cards to activate the effect below."],
  [
    'Digisorption',
    'When this card in your hand would be digivolved into, by suspending 1 of your Digimon, reduce the digivolution cost by X',
  ],
  ['Draw', 'Draw X card(s) from your deck.'],
  ['Evade', 'When this Digimon would be deleted, you may suspend it to prevent that deletion.'],
  ['Engage', 'At the end of your turn, this Digimon may attack.'],
  [
    'Execute',
    "At the end of the turn, this Digimon may attack. At the end of that attack, delete this Digimon. Your opponent's unsuspended Digimon can also be attacked with this effect.",
  ],
  [
    'Fortitude',
    'When this Digimon with Digivolution cards is deleted, play this card without paying the cost.',
  ],
  [
    'Fragment',
    "When this Digimon would be deleted, by trashing any X of its digivolution cards, it isn't deleted.",
  ],
  [
    'Guard',
    "When any of your other Digimon would leave the battle area by your opponent's effects, by deleting this Digimon, they don't leave.",
  ],
  [
    'Ice',
    "Other than against Security Digimon, compare the number of digivolution cards instead of DP in this Digimon's battles.",
  ],
  ['Jamming', "This Digimon can't be deleted in battles against Security Digimon."],
  ['Link', "Add X to this Digimon's maximum links."],
  [
    'Material',
    'When this Digimon would be deleted, you may place X digivolution cards from its DigiXros requirements under one of your Tamers.',
  ],
  ['Mind', 'Place this Tamer under 1 of your Digimon without a Tamer in its digivolution cards.'],
  [
    'Overclock',
    'At the end of your turn, by deleting 1 of your tokens or 1 of your other [X] trait Digimon, this Digimon attacks a player without suspending.',
  ],
  [
    'Partition',
    'When this Digimon that has 1 of each specified cards in its digivolution cards would leave the battle area other than by your own effects or by battle, you may play 1 of each card without paying their costs.',
  ],
  [
    'Piercing',
    "When this Digimon attacks and deletes your opponent's Digimon in battle, it checks security before the attack ends.",
  ],
  ['Progress', "While attacking, your opponent's effects don't affect this Digimon."],
  [
    'Raid',
    "When this Digimon attacks, you may switch the target of attack to 1 of your opponent's unsuspended Digimon with the highest DP.",
  ],
  ['Reboot', "Unsuspend this Digimon during your opponent's unsuspend phase."],
  ['Recovery', 'Place the top X card(s) of your deck on top of your Security Stack.'],
  [
    'Retaliation',
    'When this Digimon is deleted after losing a battle, delete the Digimon it was battling.',
  ],
  ['Rush', 'This Digimon can attack the turn it comes into play.'],
  ['Save', 'You may place this card under one of your tamers.'],
  [
    'Scapegoat',
    'When this Digimon would be deleted other than by one of your effects, by deleting 1 of your other Digimon, prevent that deletion',
  ],
  ['Security', 'This Digimon checks X additional/fewer security card(s).'],
  [
    'Training',
    "In the main phase, by suspending this Digimon, place your deck's top card face down as this Digimon's bottom digivolution card. This effect can also activate in the breeding area.",
  ],
  [
    'Vortex',
    "At the end of your turn, this Digimon may attack an opponent's Digimon. With this effect it can attack the turn it was played.",
  ],
];

export const KEYWORD_SLUGS: readonly (readonly [prefix: string, slug: string])[] = [
  ['Alliance', 'Alliance'],
  ['Armor', 'Armor_Purge'],
  ['Barrier', 'Barrier'],
  ['Blast DNA', 'Blast_DNA_Digivolve'],
  ['Blast', 'Blast_Digivolve'],
  ['Blitz', 'Blitz'],
  ['Blocker', 'Blocker'],
  ['Collision', 'Collision'],
  ['De-Digivolve', 'De-Digivolve'],
  ['Decode', 'Decode'],
  ['Decoy', 'Decoy'],
  ['Delay', 'Delay'],
  ['Digi-Burst', 'Digi-Burst'],
  ['Digisorption', 'Digisorption'],
  ['Draw', 'Draw'],
  ['Evade', 'Evade'],
  ['Execute', 'Execute'],
  ['Fortitude', 'Fortitude'],
  ['Fragment', 'Fragment'],
  ['Ice', 'Ice_Armor'],
  ['Jamming', 'Jamming'],
  ['Link', 'Link'],
  ['Material', 'Material_Save'],
  ['Mind', 'Mind_Link'],
  ['Overclock', 'Overclock'],
  ['Partition', 'Partition'],
  ['Piercing', 'Piercing'],
  ['Progress', 'Progress'],
  ['Raid', 'Raid'],
  ['Reboot', 'Reboot'],
  ['Recovery', 'Recovery'],
  ['Retaliation', 'Retaliation'],
  ['Rush', 'Rush'],
  ['Save', 'Save'],
  ['Scapegoat', 'Scapegoat'],
  ['Security', 'Security_Attack'],
  ['Training', 'Training'],
  ['Vortex', 'Vortex'],
];

/** Tooltip text for a keyword (without the ＜＞), "" when none matches. */
export function explainKeyword(keyword: string): string {
  return KEYWORD_EXPLANATIONS.find(([prefix]) => keyword.startsWith(prefix))?.[1] ?? '';
}

/** Ruling page slug for a keyword (without the ＜＞), "" when none matches. */
export function keywordSlug(keyword: string): string {
  return KEYWORD_SLUGS.find(([prefix]) => keyword.startsWith(prefix))?.[1] ?? '';
}

/** Rulings link of a keyword tooltip; the empty slug yields `.../wiki/#Rulings` as in the old app. */
export const keywordRulingsUrl = (keyword: string) =>
  `https://digimoncardgame.fandom.com/wiki/${keywordSlug(keyword)}#Rulings`;
