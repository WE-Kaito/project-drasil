import { CUSTOM_CARD_ERROR_TEXT, type NsfwPrediction } from '@drasil/shared';
import { useEffect, useState } from 'react';
import {
  CustomCardRequestFailed,
  customCardErrorText,
  useMyCustomCards,
  useSaveCustomCard,
  useVerifyCustomCardImage,
  verifyImageErrorText,
} from '../../../data/customCards';
import { useMe } from '../../../data/useMe';
import { renderCardImage } from './cardImageRender';
import { overflowMessage } from './customCardModel';
import { savedArt, useCustomCardStore, withNumber } from './customCardStore';

/** Feedback after a Save press that did not end in the warning dialog. */
export type SaveNotice = { tone: 'ok' | 'error'; text: string; scores?: NsfwPrediction[] } | null;

const NOTICE_MS = 5000;
/** Longer when the scores are shown, so they can be read (tuning readout, human 2026-11-16). */
const SCORES_NOTICE_MS = 15000;

/** Shown while the Save button works. */
export type SavePhase = 'checking' | 'saving' | null;

/**
 * The save of the creator's draft (ADR-090 / ADR-091). With an art URL the server's art check
 * runs first: rejected → the warning dialog (the server has filed a SYSTEM report); a failed
 * check → its error text; accepted → the checked art comes back as a data URL. Then the card is
 * rendered to an image (`renderCardImage`) and saved: a new card is created (and, now that its
 * number is known, rendered with it and saved once more), an opened one replaced (which resets
 * its approval). The notice names the number; the NSFW score readout stays (tuning, human
 * 2026-11-16). A rejection of the rendered image by the server also opens the warning dialog.
 *
 * Used by the page, not the button: going back to the list while a save runs keeps its result.
 */
export function useCustomCardSave() {
  const verify = useVerifyCustomCardImage();
  const saveCard = useSaveCustomCard();
  const mine = useMyCustomCards();
  const me = useMe().data;
  const creator = me && !me.banned ? me.displayName : null;
  const [phase, setPhase] = useState<SavePhase>(null);
  const [rejected, setRejected] = useState(false);
  const [rejectedScores, setRejectedScores] = useState<NsfwPrediction[]>([]);
  const [notice, setNotice] = useState<SaveNotice>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.scores ? SCORES_NOTICE_MS : NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  async function save() {
    if (phase !== null) return;
    setNotice(null);
    // Stored text is tidy (trimmed, no empty lines) even when a field still has focus.
    useCustomCardStore.getState().tidy();
    // From here on the draft as it is now: edits made while the save runs belong to the next one.
    const { card, art, number, overflow, id, edits } = useCustomCardStore.getState();
    if (overflow.length > 0) {
      setNotice({ tone: 'error', text: overflowMessage(overflow[0]!) });
      return;
    }
    if (number === null && mine.data && mine.data.count >= mine.data.max) {
      setNotice({ tone: 'error', text: CUSTOM_CARD_ERROR_TEXT.card_limit });
      return;
    }
    if (card.name.trim() === '') {
      setNotice({ tone: 'error', text: 'Give the card a name first.' });
      return;
    }
    const url = card.imgUrl.trim();
    let artSrc = '';
    let scores: NsfwPrediction[] | undefined;
    if (url) {
      setPhase('checking');
      let result;
      try {
        result = await verify.mutateAsync(url);
      } catch (error) {
        setNotice({ tone: 'error', text: verifyImageErrorText(error) });
        setPhase(null);
        return;
      }
      if (!result.accepted) {
        setRejectedScores(result.predictions);
        setRejected(true);
        setPhase(null);
        return;
      }
      artSrc = result.artDataUrl ?? '';
      scores = result.predictions;
    }
    setPhase('saving');
    try {
      const body = async (draft: typeof card) => ({
        card: draft,
        art: savedArt(art),
        artUrl: url || null,
        image: await renderCardImage({ card: draft, art, artSrc, creator }),
      });
      let saved = await saveCard.mutateAsync({ number, body: await body(card) });
      if (number === null) {
        // The first image shows the placeholder number: render once more with the real one.
        useCustomCardStore.getState().setNumber(id, saved.number);
        saved = await saveCard.mutateAsync({
          number: saved.number,
          body: await body(withNumber(card, saved.number)),
        });
      }
      useCustomCardStore.getState().markSaved(id, edits);
      setNotice({
        tone: 'ok',
        text: `Saved as ${saved.number}. An admin has to approve it before it can be used.`,
        scores,
      });
    } catch (error) {
      if (error instanceof CustomCardRequestFailed && error.code === 'nsfw') {
        // The rendered card was rejected (its scores are the server's; the art passed).
        setRejectedScores([]);
        setRejected(true);
      } else {
        setNotice({ tone: 'error', text: customCardErrorText(error) });
      }
    } finally {
      setPhase(null);
    }
  }

  return {
    phase,
    notice,
    rejected,
    rejectedScores,
    save: () => void save(),
    dismissRejected: () => setRejected(false),
  };
}

export type CustomCardSave = ReturnType<typeof useCustomCardSave>;
