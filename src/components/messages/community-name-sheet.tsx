'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import { Sheet } from '@/components/messages/community-parts';
import { Button } from '@/components/ui/button';
import { COMMUNITY_CODE_NAME_TAKEN, COMMUNITY_NAME_MAX, COMMUNITY_NAME_MIN, putCommunityName } from '@/lib/messages/api';
import { useCommunityStore } from '@/lib/messages/community-store';

/** The name as the server will hold it: runs of spaces become one, none at the ends. */
export function cleanCommunityName(value: string): string {
  return value.split(/\s+/).filter(Boolean).join(' ');
}

/**
 * The community name (KAZI-1603; messages.md, Community name): what posts, comments and requests are signed
 * with, not the account's name. Asked for the first time the user writes; changed later from the Groups
 * section. 2 to 24 characters, any script; names are unique.
 */
export function CommunityNameSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: () => void }) {
  const t = useTranslations('messages');
  const tCommon = useTranslations('common');
  const current = useCommunityStore((s) => s.profile?.nickname ?? '');
  const [value, setValue] = useState('');
  const [error, setError] = useState<'invalid' | 'taken' | 'other' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValue(current);
    setError(null);
    // Only when it opens: a name saved elsewhere meanwhile does not replace what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = async () => {
    const name = cleanCommunityName(value);
    const length = Array.from(name).length;
    if (length < COMMUNITY_NAME_MIN || length > COMMUNITY_NAME_MAX) {
      setError('invalid');
      return;
    }
    setSaving(true);
    const res = await putCommunityName(name);
    setSaving(false);
    if (res.success && res.data) {
      useCommunityStore.getState().setProfile(res.data);
      onClose();
      onSaved?.();
    } else if (res.errorCode === COMMUNITY_CODE_NAME_TAKEN) {
      setError('taken');
    } else if (res.status === 422) {
      setError('invalid');
    } else {
      setError('other');
    }
  };

  const tStates = useTranslations('states');
  return (
    <Sheet open={open} title={t('community.name.title')} onClose={onClose} testId="community-name">
      <form
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <input
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          aria-labelledby="community-name-title"
          aria-describedby="community-name-hint"
          aria-invalid={error === 'invalid' || error === 'taken'}
          autoComplete="off"
          data-testid="community-name-input"
          className="min-h-11 w-full rounded-lg border border-workspace-border bg-workspace-input px-3 text-base text-workspace-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <p id="community-name-hint" className="mt-2 text-xs text-workspace-secondary">
          {t('community.name.hint')}
        </p>
        {error ? (
          <p role="alert" data-testid="community-name-error" data-error={error} className="mt-2 text-sm text-feedback-error">
            {error === 'other' ? tStates('retry') : t(`community.name.${error}`)}
          </p>
        ) : null}
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" className="min-h-11" disabled={saving} data-testid="community-name-save">
            {t('community.name.save')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
