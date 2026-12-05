'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { MoreHorizontal } from 'lucide-react';

import { useDialogFocusTrap } from '@/hooks/use-dialog-focus-trap';
import { cn } from '@/lib/utils';
import type { CommunityAuthor } from '@/types/messages';

export const ACTION = 'inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline disabled:opacity-60';
export const ROW =
  'flex min-h-11 w-full items-center gap-3 rounded-lg py-3 text-left hover:bg-workspace-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';
export const EMPTY_LINE = 'text-sm text-workspace-secondary';
export const CHIP =
  'inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function chipClass(on: boolean): string {
  // The chosen chip differs by weight and by its border, not by colour alone.
  return cn(CHIP, on ? 'border-primary font-semibold text-workspace-text' : 'border-workspace-border font-medium text-workspace-secondary');
}

export function Skeleton({ testId }: { testId: string }) {
  return (
    <div aria-busy="true" data-testid={testId} className="space-y-3">
      <div className="h-11 animate-pulse rounded-lg bg-workspace-hover" />
      <div className="h-11 animate-pulse rounded-lg bg-workspace-hover" />
    </div>
  );
}

/** The kind of a group, in words. A kind this app does not know is shown raw. */
export function groupKindName(t: (key: string) => string, kind: string): string {
  return kind === 'university' || kind === 'city' ? t(`community.group.kind.${kind}`) : kind;
}

export const POST_KINDS: readonly string[] = ['question', 'share', 'checkin', 'buddy'];
/** The kind of a post, in words. A kind this app does not know is shown raw. */
export function postKindName(t: (key: string) => string, kind: string): string {
  return POST_KINDS.includes(kind) ? t(`community.post.kind.${kind}`) : kind;
}

/**
 * The colour of a name's avatar: a hue worked out from the name, so the same name has the same colour
 * wherever it shows. The spec asks for "a colour picked from the name" and gives no rule yet; this one is the
 * sum of the name's code points, modulo 360, as a pale background under the app's own text colour.
 */
export function avatarHue(name: string): number {
  let sum = 0;
  for (const ch of name) sum += ch.codePointAt(0) ?? 0;
  return sum % 360;
}

/** A circle with the name's first character. A deleted account has a neutral one. */
export function CommunityAvatar({ author }: { author: CommunityAuthor }) {
  const first = author.deleted ? '' : Array.from(author.nickname.trim())[0] ?? '';
  return (
    <span
      aria-hidden
      data-testid="community-avatar"
      style={first ? { backgroundColor: `hsl(${avatarHue(author.nickname)} 60% 88%)` } : undefined}
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-workspace-text',
        !first && 'bg-workspace-hover'
      )}
    >
      {first.toUpperCase()}
    </span>
  );
}

/** The community name an item is signed with; never the account's name. */
export function authorName(t: (key: string) => string, author: CommunityAuthor): string {
  return author.deleted || !author.nickname ? t('community.deletedAccount') : author.nickname;
}

/** Under the user's own item that others cannot see (The user's own waiting posts). */
export function ReviewLine({ status }: { status: string }) {
  const t = useTranslations('messages');
  if (status === 'visible') return null;
  // An item taken out of view for a reason this app does not know still waits, as far as its author can tell.
  const key = status === 'rejected' || status === 'hidden' ? status : 'pending';
  return (
    <p data-testid="community-review" data-status={status} className="mt-1 text-xs text-workspace-secondary">
      {t(`community.review.${key}`)}
    </p>
  );
}

/** Asks for the next page when the end of a list comes into view. After a failure the user asks again. */
export function useEndOfList(can: boolean, more: () => void, dep: unknown): RefObject<HTMLDivElement> {
  const sentinel = useRef<HTMLDivElement>(null);
  const moreRef = useRef(more);
  moreRef.current = more;
  useEffect(() => {
    const el = sentinel.current;
    if (!can || !el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) moreRef.current();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [can, dep]);
  return sentinel;
}

export interface MenuItem {
  key: string;
  label: string;
  onSelect: () => void;
}

/** A More button and its menu. Escape or a tap outside closes it. */
export function MoreMenu({ items, testId }: { items: MenuItem[]; testId: string }) {
  const t = useTranslations('messages');
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const onDown = (event: MouseEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length === 0) return null;
  return (
    <div ref={wrap} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-label={t('system.more')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        data-testid={testId}
        className="flex h-11 w-11 items-center justify-center rounded-lg text-workspace-muted hover:bg-workspace-hover hover:text-workspace-text focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-11 z-10 min-w-40 rounded-lg border border-workspace-border bg-workspace-panel py-1 shadow-lg">
          {items.map((item, index) => (
            <button
              key={item.key}
              ref={index === 0 ? first : undefined}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              data-testid={`${testId}-${item.key}`}
              className="flex min-h-11 w-full items-center whitespace-nowrap px-4 text-left text-sm text-workspace-text hover:bg-workspace-hover focus:outline-none focus-visible:bg-workspace-hover"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A dialog or sheet with a title and whatever it holds. Escape closes it; focus stays inside. */
export function Sheet({
  open,
  title,
  onClose,
  testId,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  testId: string;
  children: ReactNode;
}) {
  const tCommon = useTranslations('common');
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useDialogFocusTrap({ open, onClose, dialogRef, initialFocusRef: titleRef });
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-4 sm:items-center" role="presentation">
      <button type="button" className="absolute inset-0" aria-label={tCommon('close')} tabIndex={-1} onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${testId}-title`}
        data-testid={testId}
        className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
      >
        <h2 ref={titleRef} tabIndex={-1} id={`${testId}-title`} className="text-lg font-semibold text-workspace-text focus:outline-none">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body
  );
}
