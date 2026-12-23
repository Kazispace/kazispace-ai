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
import { DICTATION_SPEEDS, ListeningCaptions, ListeningPlayer, PRACTICE_SPEEDS } from '@/components/listening/listening-player';
import { LevelSwitch, LoadingBlocks, RegionError } from '@/components/listening/listening-screen';
import { ListeningWords } from '@/components/listening/listening-words';
import { useListeningAudio } from '@/components/listening/use-listening-audio';
import { useListeningHome } from '@/components/listening/use-listening-home';
import { PlayerShell } from '@/components/radio/player-parts';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { FL_CODE_ITEM_NOT_FOUND, getFunListeningItem } from '@/lib/fun-listening/api';
import { attributionText, isAdapted, itemTitle, releaseDateLabel } from '@/lib/fun-listening/format';
import { listeningTabHref, readListeningBand, writeListeningBand, type ListeningPracticeTab } from '@/lib/fun-listening/routes';
import { AIGC_MORSE_URL } from '@/lib/radio/aigc-morse';
import { useUIStore } from '@/lib/store';
import type { FunListeningBand, FunListeningItemDetail } from '@/types/fun-listening';

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; item: FunListeningItemDetail };

export function ListeningItemPage({ locale, itemId, from }: { locale: string; itemId: string; from: ListeningPracticeTab }) {
  const t = useTranslations('listening');
  const router = useRouter();
  const showToast = useUIStore((s) => s.showToast);
  const { ready, authenticated } = useAuthReady();
  const home = useListeningHome(locale);
  const backHref = listeningTabHref(locale, from);
  const [band, setBand] = useState<FunListeningBand | null>(null);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // The level: the one picked on this device, else the home's default; a dictation or a quote has its own.
  useEffect(() => {
    setBand(readListeningBand() ?? home.home?.default_band ?? null);
  }, [home.home?.default_band]);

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
        {load.state === 'loading' ? <LoadingBlocks /> : <RegionError testId="listening-item-error" onRetry={() => setAttempt((n) => n + 1)} />}
      </PlayerShell>
    );
  }
  // `aigc_label` decides; when `GET home` failed, act as if it were true. A dictation never has the label.
  const labelled = load.item.kind !== 'dictation' && !(home.access === 'open' && home.home?.aigc_label === false);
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
        setBand(b);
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
  const audio = useListeningAudio({
    src: item.audio_url ?? null,
    itemId: item.item_id,
    band: dictation ? null : item.band_served,
    preroll: labelled ? AIGC_MORSE_URL : null,
    durationHintMs: item.duration_ms,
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
        {item.audio_url ? (
          <ListeningPlayer audio={audio} speeds={dictation ? DICTATION_SPEEDS : PRACTICE_SPEEDS} largeBack={dictation} />
        ) : (
          <RegionError testId="listening-audio-error" onRetry={onReload} />
        )}
        {quote && item.quote ? (
          <section className="py-2" data-testid="listening-quote">
            {item.quote.en ? <p className="text-base font-medium text-radio-text">{item.quote.en}</p> : null}
            {showChinese && item.quote.zh ? <p className="mt-1 text-sm text-radio-secondary">{item.quote.zh}</p> : null}
          </section>
        ) : null}
        {dictation ? null : (
          <ListeningCaptions subtitles={item.subtitles} audio={audio} showChinese={showChinese} onShowChinese={setShowChinese} />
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
        {!dictation && item.ai_generated ? (
          <p className="py-3 text-xs text-radio-secondary" data-testid="listening-ai-content">
            {t('aiContent')}
          </p>
        ) : null}
      </div>
    </PlayerShell>
  );
}
