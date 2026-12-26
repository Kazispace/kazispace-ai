'use client';

/**
 * A practice, dictation or quote page (KAZI-1737; kazispace-ui easy-listening.md, "Practice page",
 * "Quote page", "Dictation page", "AI label", "Screens and back").
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { BackLink } from '@/components/navigation/back-link';
import { ListeningAnswering } from '@/components/listening/listening-answering';
import {
  DICTATION_SPEEDS,
  DICTATION_START_SPEED,
  ListeningCaptions,
  ListeningPlayer,
  PRACTICE_SPEEDS,
} from '@/components/listening/listening-player';
import { LevelSwitch, LoadingBlocks, RegionError } from '@/components/listening/listening-screen';
import { ListeningWords } from '@/components/listening/listening-words';
import { useListeningAudio } from '@/components/listening/use-listening-audio';
import { useListeningHome } from '@/components/listening/use-listening-home';
import { PlayerShell } from '@/components/radio/player-parts';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { FL_CODE_ITEM_NOT_FOUND, funListeningPauseOf, getFunListeningItem } from '@/lib/fun-listening/api';
import { attributionText, isAdapted, itemTitle, releaseDateLabel } from '@/lib/fun-listening/format';
import { listeningTabHref, readListeningBand, writeListeningBand, type ListeningPracticeTab } from '@/lib/fun-listening/routes';
import { AIGC_MORSE_URL } from '@/lib/radio/aigc-morse';
import { useUIStore } from '@/lib/store';
import type { FunListeningBand, FunListeningItemDetail } from '@/types/fun-listening';

type Load =
  | { state: 'loading' }
  | { state: 'error' }
  /** `403 fl_rest_time` / `fl_daily_time_used` (ages 14 to 17): the answer's message, where the practice would be. */
  | { state: 'paused'; message: string | null }
  | { state: 'ready'; item: FunListeningItemDetail };

export function ListeningItemPage({
  locale,
  itemId,
  from,
  initialBand = null,
}: {
  locale: string;
  itemId: string;
  from: ListeningPracticeTab;
  /** The level the card that opened the page showed (All), so the page opens at the level the card said. */
  initialBand?: FunListeningBand | null;
}) {
  const t = useTranslations('listening');
  const router = useRouter();
  const showToast = useUIStore((s) => s.showToast);
  const { ready, authenticated } = useAuthReady();
  const home = useListeningHome(locale);
  const backHref = listeningTabHref(locale, from);
  // The level: the card's, else the one picked on this device, else the home's default; a dictation or a
  // quote has its own. Worked out before the first request, so the practice is asked for once.
  const [chosen, setChosen] = useState<FunListeningBand | null>(() => initialBand ?? readListeningBand());
  const band: FunListeningBand | null = chosen ?? home.home?.default_band ?? null;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // Held in a ref: the fetch below must not run again because a translator or router identity changed.
  const goneRef = useRef(() => {});
  goneRef.current = () => {
    showToast(t('itemGone'));
    router.replace(backHref);
  };
  const gone = useCallback(() => goneRef.current(), []);

  useEffect(() => {
    // Waits for `GET home`, which gives the level when none was picked on this device.
    if (!ready || !authenticated || home.access === null) return;
    let live = true;
    void getFunListeningItem(itemId, band).then((res) => {
      if (!live) return;
      if (res.success && res.data) setLoad({ state: 'ready', item: res.data });
      else if (res.errorCode === FL_CODE_ITEM_NOT_FOUND) gone();
      else if (funListeningPauseOf(res)) setLoad({ state: 'paused', message: res.error ?? null });
      else setLoad({ state: 'error' });
    });
    return () => {
      live = false;
    };
  }, [ready, authenticated, home.access, itemId, band, attempt, gone]);

  const back = <BackLink tone="radio" href={backHref} label={t('title')} />;
  if (load.state !== 'ready') {
    return (
      <PlayerShell back={back} title="">
        {load.state === 'loading' ? (
          <LoadingBlocks />
        ) : load.state === 'paused' ? (
          <p className="px-4 py-6 text-sm text-radio-secondary" role="status" data-testid="listening-item-paused">
            {load.message}
          </p>
        ) : (
          <RegionError testId="listening-item-error" onRetry={() => setAttempt((n) => n + 1)} />
        )}
      </PlayerShell>
    );
  }
  // `aigc_label` decides; when `GET home` failed, act as if it were true. A dictation is labelled when it is AI-read
  // (`ai_generated`; an older one cut from a recording is not).
  const labelled =
    (load.item.kind !== 'dictation' || load.item.ai_generated) && !(home.access === 'open' && home.home?.aigc_label === false);
  return (
    <ItemBody
      key={`${load.item.item_id}:${load.item.band_served}`}
      locale={locale}
      item={load.item}
      band={band}
      back={back}
      labelled={labelled}
      onBand={(b) => {
        writeListeningBand(b);
        setChosen(b);
        // The level asked for may already be `b` when the server served another (no version at `b` yet): the
        // request above would then not run again and the page would wait on its loading blocks. Ask again.
        setAttempt((n) => n + 1);
        setLoad({ state: 'loading' });
      }}
      onGone={gone}
      onReload={() => setAttempt((n) => n + 1)}
    />
  );
}

function ItemBody({
  locale,
  item,
  band,
  back,
  labelled,
  onBand,
  onGone,
  onReload,
}: {
  locale: string;
  item: FunListeningItemDetail;
  band: FunListeningBand | null;
  back: React.ReactNode;
  labelled: boolean;
  onBand: (band: FunListeningBand) => void;
  onGone: () => void;
  onReload: () => void;
}) {
  const t = useTranslations('listening');
  const [showChinese, setShowChinese] = useState(false);
  const quote = item.kind === 'daily_quote';
  const dictation = item.kind === 'dictation';
  // An expired audio link: the practice is asked for again for a fresh one, without reloading the page.
  const refresh = useCallback(async () => {
    const res = await getFunListeningItem(item.item_id, dictation ? null : item.band_served);
    return res.success ? res.data?.audio_url ?? null : null;
  }, [item.item_id, item.band_served, dictation]);
  const audio = useListeningAudio({
    src: item.audio_url ?? null,
    itemId: item.item_id,
    band: dictation ? null : item.band_served,
    preroll: labelled ? AIGC_MORSE_URL : null,
    durationHintMs: item.duration_ms,
    refresh,
    initialSpeed: dictation ? DICTATION_START_SPEED : 1,
  });
  const title = quote ? `${t('kind.quote')} · ${releaseDateLabel(item.release_date, locale)}` : itemTitle(item, locale);
  const levelButton =
    !quote && !dictation && item.band_served ? (
      <LevelSwitch band={item.band_served as FunListeningBand} onBand={onBand} />
    ) : null;
  const provenance = (item.provenance ?? {}) as { source?: string };
  const source = item.attribution ? attributionText(item.attribution) : '';

  return (
    <PlayerShell back={back} title={title} action={levelButton} aigcLabel={labelled ? t('player.aigcLabel') : null}>
      <div data-testid="listening-item" data-kind={item.kind}>
        {item.audio_url && !audio.failed ? (
          <ListeningPlayer audio={audio} speeds={dictation ? DICTATION_SPEEDS : PRACTICE_SPEEDS} largeBack={dictation} />
        ) : (
          <RegionError testId="listening-audio-error" onRetry={onReload} />
        )}
        {audio.refusal ? (
          <p className="py-2 text-sm text-radio-secondary" role="status" data-testid="listening-play-paused">
            {audio.refusal}
          </p>
        ) : null}
        {quote && item.quote ? (
          <section className="py-2" data-testid="listening-quote">
            {item.quote.en ? <p className="text-base font-medium text-radio-text">{item.quote.en}</p> : null}
            {showChinese && item.quote.zh ? <p className="mt-1 text-sm text-radio-secondary">{item.quote.zh}</p> : null}
          </section>
        ) : null}
        {dictation ? null : (
          <ListeningCaptions
            subtitles={item.subtitles}
            audio={audio}
            showChinese={showChinese}
            onShowChinese={setShowChinese}
            // The quote is read more than once (slowly, then at normal speed) and already shows above: list it once,
            // there (browser test 2026-12-24: the same sentence repeated down the page).
            hidden={quote && item.quote?.en ? (s) => sameLine(s.en, item.quote!.en!) : undefined}
          />
        )}
        {quote && source ? (
          <p className="py-2 text-xs text-radio-muted" data-testid="listening-quote-source">
            {isAdapted(item.attribution!) ? `${t('attribution.adapted')} ` : ''}
            {source}
          </p>
        ) : null}
        <ListeningWords itemId={item.item_id} words={item.vocab} />
        {quote ? null : (
          <ListeningAnswering
            locale={locale}
            item={item}
            band={dictation ? null : item.band_served}
            audio={audio}
            onGone={onGone}
            onReload={onReload}
          />
        )}
        {dictation && provenance.source ? (
          <p className="py-2 text-xs text-radio-muted" data-testid="listening-source">
            {t('source', { title: itemTitle(item, locale), source: provenance.source })}
          </p>
        ) : null}
        {item.ai_generated ? (
          <p className="py-3 text-xs text-radio-secondary" data-testid="listening-ai-content">
            {t('aiContent')}
          </p>
        ) : null}
      </div>
    </PlayerShell>
  );
}

/** Two lines read the same, ignoring case, spacing, curly quotes and the closing mark. */
export function sameLine(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, ' ')
      // Quotation marks at either end (#400 review: a model may repeat the quote in quotation marks).
      .replace(/^[\s"']+|[\s.!?;,"']+$/g, '')
      .trim();
  return norm(a) === norm(b);
}
