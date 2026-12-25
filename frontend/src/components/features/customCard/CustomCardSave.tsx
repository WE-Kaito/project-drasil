import { faFloppyDisk, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  CUSTOM_CARD_ERROR_TEXT,
  NSFW_CLASSES,
  NSFW_REJECT_THRESHOLD,
  PROHIBITED_NSFW_CLASSES,
  type NsfwPrediction,
} from '@drasil/shared';
import { useEffect, useId, useState } from 'react';
import {
  CustomCardRequestFailed,
  customCardErrorText,
  useMyCustomCards,
  useSaveCustomCard,
  useVerifyCustomCardImage,
  verifyImageErrorText,
} from '../../../data/customCards';
import { useMe } from '../../../data/useMe';
import { GlassButton } from '../../atoms/GlassButton';
import { GlassDialog } from '../../atoms/GlassDialog';
import { GlassPanel } from '../../atoms/GlassPanel';
import { renderCardImage } from './cardImageRender';
import { overflowMessage } from './customCardModel';
import { useCustomCardStore } from './customCardStore';

/** Feedback after a Save press that did not end in the warning dialog. */
type Notice = { tone: 'ok' | 'error'; text: string; scores?: NsfwPrediction[] } | null;

const NOTICE_MS = 5000;
/** Longer when the scores are shown, so they can be read (tuning readout, human 2026-11-16). */
const SCORES_NOTICE_MS = 15000;

const percent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * Tuning readout (human 2026-11-16): every NSFWJS class with its probability, then the
 * Porn + Hentai sum against the limit. Temporary, while the threshold is tuned.
 */
function NsfwScores({ scores }: { scores: readonly NsfwPrediction[] }) {
  const of = (name: string) => scores.find((p) => p.className === name)?.probability ?? 0;
  const prohibited = PROHIBITED_NSFW_CLASSES.reduce((sum, name) => sum + of(name), 0);
  return (
    <p data-testid="custom-card-nsfw-scores" className="font-mono text-xs text-white/70">
      {NSFW_CLASSES.map((name) => `${name} ${percent(of(name))}`).join(' · ')}
      <br />
      Porn + Hentai {percent(prohibited)} (limit {percent(NSFW_REJECT_THRESHOLD)})
      <br />
      {/* NSFWJS has no ecchi class; "Sexy" is its suggestive-but-allowed class (human 2026-11-16) */}
      Sexy / ecchi {percent(of('Sexy'))} (allowed)
    </p>
  );
}

/** Shown while the Save button works. */
type Phase = 'checking' | 'saving' | null;

/**
 * "Save" in the /custom-card page bar (ADR-090 / ADR-091). With an art URL the server's art check
 * runs first: rejected → the warning dialog (the server has filed a SYSTEM report); a failed
 * check → its error text; accepted → the checked art comes back as a data URL. Then the card is
 * rendered to an image (`renderCardImage`) and saved: a new card is created (and, now that its
 * number is known, rendered with it and saved once more), an opened one replaced (which resets
 * its approval). The notice names the number; the NSFW score readout stays (tuning, human
 * 2026-11-16). A rejection of the rendered image by the server also opens the warning dialog.
 */
export function CustomCardSaveButton() {
  const verify = useVerifyCustomCardImage();
  const saveCard = useSaveCustomCard();
  const mine = useMyCustomCards();
  const me = useMe().data;
  const creator = me && !me.banned ? me.displayName : null;
  const [phase, setPhase] = useState<Phase>(null);
  const [rejected, setRejected] = useState(false);
  const [rejectedScores, setRejectedScores] = useState<NsfwPrediction[]>([]);
  const [notice, setNotice] = useState<Notice>(null);
  const titleId = useId();
  // A text that does not fit the card blocks saving (ADR-092); the hint sits at its field.
  const tooLong = useCustomCardStore((s) => s.overflow[0] ?? null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.scores ? SCORES_NOTICE_MS : NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  async function save() {
    if (phase !== null) return;
    setNotice(null);
    // Stored text is tidy (trimmed, no empty lines) even when a field still has focus.
    useCustomCardStore.getState().tidyTexts();
    const { card, art, number, overflow } = useCustomCardStore.getState();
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
        art,
        artUrl: url || null,
        image: await renderCardImage({ card: draft, art, artSrc, creator }),
      });
      let saved = await saveCard.mutateAsync({ number, body: await body(card) });
      if (number === null) {
        // The first image shows the placeholder number: render once more with the real one.
        useCustomCardStore.getState().setNumber(saved.number);
        const numbered = useCustomCardStore.getState().card;
        saved = await saveCard.mutateAsync({ number: saved.number, body: await body(numbered) });
      }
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

  return (
    <>
      <GlassButton
        blur={false}
        size="sm"
        data-testid="custom-card-save"
        aria-busy={phase !== null}
        disabled={phase !== null || tooLong !== null}
        title={tooLong ? overflowMessage(tooLong) : undefined}
        icon={
          <FontAwesomeIcon
            icon={faFloppyDisk}
            className={phase !== null ? 'animate-pulse' : undefined}
          />
        }
        onClick={() => void save()}
        className="h-9 shrink-0 max-sm:min-h-9"
      >
        {phase === 'checking' ? 'Checking…' : phase === 'saving' ? 'Saving…' : 'Save'}
      </GlassButton>
      {notice && (
        // Bottom-centred like the update toast: dark glass without blur (one glass layer).
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex justify-center px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <GlassPanel
            blur={false}
            tone="dark"
            role={notice.tone === 'error' ? 'alert' : 'status'}
            data-testid="custom-card-save-notice"
            data-tone={notice.tone}
            className="pointer-events-auto w-auto max-w-full rounded-2xl text-sm"
          >
            <div className="flex flex-col gap-1 px-4 py-2">
              <p className={notice.tone === 'error' ? 'text-rose-200' : 'text-neutral-100'}>
                {notice.text}
              </p>
              {notice.scores && <NsfwScores scores={notice.scores} />}
            </div>
          </GlassPanel>
        </div>
      )}
      <GlassDialog
        open={rejected}
        onClose={() => setRejected(false)}
        labelledBy={titleId}
        header={
          <h2 id={titleId} className="flex items-center gap-2 pl-2 text-base font-semibold">
            <FontAwesomeIcon icon={faTriangleExclamation} className="text-amber-300" />
            Image not allowed
          </h2>
        }
      >
        {rejected && (
          <div data-testid="custom-card-nsfw-warning" className="flex max-w-96 flex-col gap-4 p-2">
            <p className="text-sm text-white/85">
              The card image was classified as pornographic or hentai content, which is not allowed
              on custom cards. The card was not saved.
            </p>
            <p className="text-sm text-white/85">
              This upload attempt has been reported to the moderators automatically. Repeated
              attempts can lead to a ban.
            </p>
            {rejectedScores.length > 0 && <NsfwScores scores={rejectedScores} />}
            <div className="flex justify-center">
              <GlassButton blur={false} size="sm" onClick={() => setRejected(false)}>
                Understood
              </GlassButton>
            </div>
          </div>
        )}
      </GlassDialog>
    </>
  );
}
