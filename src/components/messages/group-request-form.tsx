'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { CommunityNameSheet } from '@/components/messages/community-name-sheet';
import { EMPTY_LINE, Skeleton, chipClass } from '@/components/messages/community-parts';
import { BackLink } from '@/components/navigation/back-link';
import { Button } from '@/components/ui/button';
import { useAuthReady } from '@/hooks/use-auth-ready';
import {
  COMMUNITY_CODE_ADULT_ONLY,
  COMMUNITY_CODE_BAD_REQUEST,
  COMMUNITY_CODE_GROUP_LIMIT,
  COMMUNITY_CODE_MUTED,
  COMMUNITY_CODE_NAME_REQUIRED,
  COMMUNITY_CODE_REQUEST_OPEN,
  GROUP_INTRO_MAX,
  GROUP_NAME_EN_MAX,
  GROUP_NAME_MAX,
  GROUP_REGION_MAX,
  requestGroup,
} from '@/lib/messages/api';
import { myGroupOfKind, useCommunityStore } from '@/lib/messages/community-store';
import { formatFullTime } from '@/lib/messages/format';
import { groupFindHref, messagesHref, writeMessagesTab } from '@/lib/messages/routes';
import type { GroupKind } from '@/types/messages';

const KINDS: readonly GroupKind[] = ['university', 'city'];
const FIELD =
  'min-h-11 w-full rounded-lg border border-workspace-border bg-workspace-input px-3 text-base text-workspace-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const LABEL = 'mb-1 block text-sm font-medium text-workspace-text';

type Refusal =
  | { kind: 'oneAtATime' | 'exists' | 'adultOnly' | 'other' }
  | { kind: 'limit'; group: string | null }
  | { kind: 'muted'; until: string | null };

/**
 * Asking for a new group (KAZI-1603; messages.md, Groups: Asking for a new group). For adults only. KaziSpace's
 * staff review it; until then the group exists for nobody. After sending, the request is listed in the Groups
 * section as waiting.
 *
 * Asking needs a community name and a user who is not muted, as writing does: without a name the app asks
 * for one and then sends again.
 */
export function GroupRequestForm({ locale }: { locale: string }) {
  const t = useTranslations('messages');
  const tStates = useTranslations('states');
  const router = useRouter();
  const { ready, authenticated } = useAuthReady();
  const profile = useCommunityStore((s) => s.profile);
  const [kind, setKind] = useState<GroupKind | null>(null);
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [region, setRegion] = useState('');
  const [intro, setIntro] = useState('');
  const [sending, setSending] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [naming, setNaming] = useState(false);

  const enabled = ready && authenticated;
  useEffect(() => {
    if (enabled) void useCommunityStore.getState().loadProfile();
  }, [enabled]);

  const canSend = kind != null && name.trim().length > 0 && !sending;
  const send = async () => {
    if (kind == null || !name.trim() || sending) return;
    setSending(true);
    setRefusal(null);
    const res = await requestGroup({
      kind,
      name: name.trim(),
      ...(nameEn.trim() ? { name_en: nameEn.trim() } : {}),
      ...(region.trim() ? { region: region.trim() } : {}),
      ...(intro.trim() ? { intro: intro.trim() } : {}),
    });
    setSending(false);
    if (res.success) {
      // Back to the Community tab, where the request is listed as waiting.
      void useCommunityStore.getState().loadGroups();
      writeMessagesTab('community');
      router.replace(messagesHref(locale));
      return;
    }
    switch (res.errorCode) {
      case COMMUNITY_CODE_NAME_REQUIRED:
        setNaming(true);
        return;
      case COMMUNITY_CODE_REQUEST_OPEN:
        setRefusal({ kind: 'oneAtATime' });
        return;
      case COMMUNITY_CODE_ADULT_ONLY:
        setRefusal({ kind: 'adultOnly' });
        return;
      case COMMUNITY_CODE_GROUP_LIMIT: {
        // The server never names the other group here: it is taken from the user's own groups.
        await useCommunityStore.getState().loadGroups();
        setRefusal({ kind: 'limit', group: myGroupOfKind(useCommunityStore.getState().groups.items, kind)?.name ?? null });
        return;
      }
      case COMMUNITY_CODE_MUTED: {
        const fresh = await useCommunityStore.getState().loadProfile();
        setRefusal({ kind: 'muted', until: fresh?.muted_until ?? null });
        return;
      }
      default:
        setRefusal({ kind: res.status === 409 && res.errorCode === COMMUNITY_CODE_BAD_REQUEST ? 'exists' : 'other' });
    }
  };

  const refusalText = (r: Refusal): string => {
    switch (r.kind) {
      case 'oneAtATime':
        return t('community.request.oneAtATime');
      case 'exists':
        return t('community.request.exists');
      case 'adultOnly':
        return t('community.request.adultOnly');
      case 'limit':
        return r.group ? t('community.group.limit', { group: r.group }) : t('community.group.limitUnnamed');
      case 'muted':
        return r.until ? t('community.error.muted', { time: formatFullTime(r.until, locale) }) : tStates('retry');
      default:
        return tStates('retry');
    }
  };

  return (
    <div className="flex h-full flex-col bg-workspace-bg" data-testid="group-request">
      <header className="shrink-0 border-b border-workspace-border">
        <div className="mx-auto w-full max-w-content px-4">
          <BackLink href={groupFindHref(locale)} label={t('community.group.find')} />
          <h1 className="pb-3 text-xl font-semibold text-workspace-text">{t('community.request.title')}</h1>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-content px-4 py-4">
          {profile == null ? (
            <Skeleton testId="group-request-loading" />
          ) : profile.age_band !== 'adult' ? (
            <p className={EMPTY_LINE} data-testid="group-request-adult-only">
              {t('community.request.adultOnly')}
            </p>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <fieldset>
                <legend className={LABEL}>{t('community.request.kind')}</legend>
                <div className="flex gap-2">
                  {KINDS.map((k) => (
                    <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`group-request-kind-${k}`} className={chipClass(kind === k)}>
                      {t(`community.group.kind.${k}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className={LABEL}>{t('community.request.name')}</span>
                <input value={name} onChange={(e) => setName(e.target.value.slice(0, GROUP_NAME_MAX))} maxLength={GROUP_NAME_MAX} required data-testid="group-request-name" className={FIELD} />
              </label>
              <label className="block">
                <span className={LABEL}>{t('community.request.nameEn')}</span>
                <input value={nameEn} onChange={(e) => setNameEn(e.target.value.slice(0, GROUP_NAME_EN_MAX))} maxLength={GROUP_NAME_EN_MAX} data-testid="group-request-name-en" className={FIELD} />
              </label>
              <label className="block">
                <span className={LABEL}>{t('community.request.region')}</span>
                <input value={region} onChange={(e) => setRegion(e.target.value.slice(0, GROUP_REGION_MAX))} maxLength={GROUP_REGION_MAX} data-testid="group-request-region" className={FIELD} />
              </label>
              <label className="block">
                <span className={LABEL}>{t('community.request.intro')}</span>
                <textarea
                  value={intro}
                  onChange={(e) => setIntro(e.target.value.slice(0, GROUP_INTRO_MAX))}
                  maxLength={GROUP_INTRO_MAX}
                  rows={4}
                  data-testid="group-request-intro"
                  className={`${FIELD} py-2`}
                />
              </label>
              {refusal ? (
                <p role="alert" data-testid="group-request-refusal" data-refusal={refusal.kind} className="text-sm text-feedback-error">
                  {refusalText(refusal)}
                </p>
              ) : null}
              <Button type="submit" disabled={!canSend} className="min-h-11 w-full sm:w-auto" data-testid="group-request-send">
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
                {t('community.request.send')}
              </Button>
            </form>
          )}
        </div>
      </div>
      {/* No community name yet: the sheet, then the app sends again. */}
      <CommunityNameSheet open={naming} onClose={() => setNaming(false)} onSaved={() => void send()} />
    </div>
  );
}
