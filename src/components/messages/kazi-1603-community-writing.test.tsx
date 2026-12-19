/**
 * @vitest-environment jsdom
 *
 * KAZI-1603 (kazispace-ui `docs/patterns/messages.md`, Community in full), the writing part: Write a post
 * and who may, the post form with pictures and a recording, like and save, comments and replies, deleting,
 * reporting, and Saved posts.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMessagesSummary: vi.fn(),
  getCommunityReminders: vi.fn(),
  markCommunityRead: vi.fn(),
  getCommunityProfile: vi.fn(),
  putCommunityName: vi.fn(),
  getMyGroups: vi.fn(),
  getGroupRequests: vi.fn(),
  searchGroups: vi.fn(),
  getGroup: vi.fn(),
  joinGroup: vi.fn(),
  leaveGroup: vi.fn(),
  requestGroup: vi.fn(),
  getGroupPosts: vi.fn(),
  getPost: vi.fn(),
  createPost: vi.fn(),
  deletePost: vi.fn(),
  setPostMark: vi.fn(),
  getFavorites: vi.fn(),
  createComment: vi.fn(),
  deleteComment: vi.fn(),
  reportItem: vi.fn(),
  uploadScreenshot: vi.fn(),
  deleteScreenshot: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    values ? `${ns}.${key}(${Object.values(values).join(',')})` : `${ns}.${key}`,
}));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/en/messages' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; onClick?: (e: unknown) => void }) => (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        event.preventDefault();
        rest.onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/use-auth-ready', () => ({ useAuthReady: () => ({ ready: true, authenticated: true }) }));
vi.mock('@/lib/messages/api', async (orig) => ({ ...(await orig<typeof import('@/lib/messages/api')>()), ...api }));

import GroupHomePage from '@/app/[locale]/(workspace)/messages/community/groups/[id]/page';
import PostFormPage from '@/app/[locale]/(workspace)/messages/community/groups/[id]/new/page';
import PostPage from '@/app/[locale]/(workspace)/messages/community/posts/[id]/page';
import SavedPostsPage from '@/app/[locale]/(workspace)/messages/community/saved/page';
import { CommunityTab } from '@/components/messages/community-tab';
import { createRecorder, NO_RECORDING, type Recording } from '@/lib/messages/recording';
import { useCommunityStore } from '@/lib/messages/community-store';
import { useMessagesStore } from '@/lib/messages/store';
import { useUIStore } from '@/lib/store';
import { setVoiceSettings, VOICE_SETTINGS_KEY } from '@/lib/voice/settings';
import type {
  CommunityComment,
  CommunityGroup,
  CommunityPost,
  CommunityPostThread,
  CommunityProfile,
  MessagesSummary,
} from '@/types/messages';

const ok = <T,>(data: T, status = 200) => ({ success: true, data, status });
const fail = (status: number, errorCode?: string, errorDetail?: Record<string, unknown>) => ({ success: false, status, errorCode, errorDetail });
const summary = (community = 0, hot = false): MessagesSummary => ({
  system: { unread: 0 },
  feedback: { unread: 0 },
  community: { unread: community, hot_new: hot },
  total_unread: community,
});
const group = (id: number, over: Partial<CommunityGroup> = {}): CommunityGroup => ({
  id,
  kind: 'university',
  name: `group ${id}`,
  name_en: null,
  country: null,
  region: null,
  intro: `about ${id}`,
  announcement: '',
  join_mode: 'open',
  member_count: 12,
  membership: null,
  ...over,
});
const profile = (over: Partial<CommunityProfile> = {}): CommunityProfile => ({
  nickname: 'Aigerim',
  age_band: 'adult',
  post_kinds: ['question', 'share', 'checkin', 'buddy'],
  can_post: true,
  muted_until: null,
  ...over,
});
const post = (id: number, over: Partial<CommunityPost> = {}): CommunityPost => ({
  id,
  group_id: 7,
  kind: 'question',
  text: `post ${id}`,
  status: 'visible',
  author: { nickname: 'Dana', is_me: false, deleted: false },
  images: [],
  audio: null,
  like_count: 3,
  comment_count: 2,
  hot: false,
  liked: false,
  favorited: false,
  created_at: '2026-12-01T08:00:00Z',
  ...over,
});
const comment = (id: number, over: Partial<CommunityComment> = {}): CommunityComment => ({
  id,
  text: `comment ${id}`,
  status: 'visible',
  author: { nickname: 'Timur', is_me: false, deleted: false },
  reply_to: null,
  created_at: '2026-12-01T09:00:00Z',
  ...over,
});
const thread = (id: number, over: Partial<CommunityPostThread> = {}): CommunityPostThread => ({ ...post(id), comments: [], ...over });
const page = <T,>(items: T[], next: number | null = null) => ok({ items, next_before: next });

let container: HTMLDivElement;
let root: Root;
const q = (testId: string, within: ParentNode = container) => within.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const all = (testId: string, within: ParentNode = container) => Array.from(within.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
const settle = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
};
const render = async (node: React.ReactNode) => {
  act(() => root.render(node));
  await settle();
};
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy();
  act(() => void el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
  await settle();
};
const type = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
const submit = async (form: Element | null | undefined) => {
  expect(form).toBeTruthy();
  act(() => void form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await settle();
};
const body = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const bodyButton = (label: string) => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent === label);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  router.push.mockReset();
  router.replace.mockReset();
  api.getMessagesSummary.mockResolvedValue(ok(summary()));
  api.getCommunityReminders.mockResolvedValue(page([]));
  api.markCommunityRead.mockResolvedValue(ok({ updated: 0 }));
  api.getCommunityProfile.mockResolvedValue(ok(profile()));
  api.getMyGroups.mockResolvedValue(ok({ items: [] }));
  api.getGroupRequests.mockResolvedValue(ok({ items: [] }));
  api.searchGroups.mockResolvedValue(page([]));
  api.getGroupPosts.mockResolvedValue(page([]));
  api.getFavorites.mockResolvedValue(page([]));
  api.deleteScreenshot.mockResolvedValue({ success: true, status: 204 });
  let n = 0;
  api.uploadScreenshot.mockImplementation(async () => ok({ file_id: `file-${++n}` }));
  window.localStorage.clear();
  useMessagesStore.getState().reset();
  useCommunityStore.getState().reset();
  useUIStore.setState({ toast: null, isTelegramMiniApp: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const png = (name = 'a.png') => new File(['x'], name, { type: 'image/png' });
const pick = async (files: File[]) => {
  const input = q('screenshot-input') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  act(() => void input.dispatchEvent(new Event('change', { bubbles: true })));
  await settle();
};
const openGroup = async (g: CommunityGroup) => {
  api.getGroup.mockResolvedValue(ok(g));
  await render(<GroupHomePage params={{ locale: 'en', id: String(g.id) }} />);
};
const remount = () => {
  act(() => root.unmount());
  root = createRoot(container);
};

describe('Write a post, and who may', () => {
  it('a member sees Write a post; a muted member sees until when; one with no birth year and month is sent to Me', async () => {
    await openGroup(group(7, { membership: 'active' }));
    expect(q('group-write')?.getAttribute('href')).toBe('/en/messages/community/groups/7/new');
    expect(q('group-write')?.textContent).toBe('messages.community.post.write');
    remount();

    api.getCommunityProfile.mockResolvedValue(ok(profile({ muted_until: '2026-12-09T10:00:00Z', can_post: false })));
    await openGroup(group(7, { membership: 'active' }));
    expect(q('group-write')).toBeNull();
    expect(q('community-muted')?.textContent?.startsWith('messages.community.error.muted(')).toBe(true);
    remount();

    api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band: null, post_kinds: [], can_post: false })));
    await openGroup(group(7, { membership: 'active' }));
    expect(q('group-write')).toBeNull();
    expect(q('community-age-required')?.textContent).toContain('messages.community.error.ageRequired');
    expect(q('community-open-me')?.textContent).toBe('scenes.openMe');
    expect(q('community-open-me')?.getAttribute('href')).toBe('/en/mine');
  });

  it('a user who is not a member sees Join, not Write a post', async () => {
    await openGroup(group(7));
    expect(q('group-write')).toBeNull();
    expect(q('group-join')).toBeTruthy();
  });
});

describe('the post form', () => {
  const open = async () => {
    api.getGroup.mockResolvedValue(ok(group(7, { name: 'KBTU', membership: 'active' })));
    await render(<PostFormPage params={{ locale: 'en', id: '7' }} />);
  };
  const textBox = () => q('post-form-text') as HTMLTextAreaElement;
  const send = () => q('post-form-send') as HTMLButtonElement;

  it('the kinds are the user\'s own; Post needs a kind and text; the purpose line is above', async () => {
    await open();
    expect(q('post-form-purpose')?.textContent).toBe('messages.community.post.form.purpose');
    expect(['question', 'share', 'checkin', 'buddy'].map((k) => q(`post-form-kind-${k}`) != null)).toEqual([true, true, true, true]);
    expect(send().disabled).toBe(true);
    await type(textBox(), 'hello');
    expect(send().disabled).toBe(true);
    await click(q('post-form-kind-share'));
    expect(q('post-form-kind-share')?.getAttribute('aria-pressed')).toBe('true');
    expect(send().disabled).toBe(false);
    expect(q('post-form-counter')?.textContent).toBe('messages.feedback.form.counter(5,2000)');
  });

  it('with one kind only, it is chosen and shown, not asked', async () => {
    api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band: '14_17', post_kinds: ['question'] })));
    await open();
    expect(q('post-form-only-kind')?.textContent).toBe('messages.community.post.kind.question');
    expect(q('post-form-kind-question')).toBeNull();
    api.createPost.mockResolvedValue(ok(post(30, { status: 'pending' }), 201));
    await type(textBox(), ' my question ');
    await submit(container.querySelector('form'));
    expect(api.createPost).toHaveBeenCalledWith(7, { kind: 'question', text: 'my question' });
    expect(router.replace).toHaveBeenCalledWith('/en/messages/community/groups/7');
  });

  it('pictures are sent by id and not deleted; the recorder is off while there are pictures', async () => {
    vi.stubGlobal('MediaRecorder', Object.assign(function () {}, { isTypeSupported: (type: string) => type === 'audio/webm' }));
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
    try {
      await open();
      expect((q('post-form-record') as HTMLButtonElement).disabled).toBe(false);
      await pick([png(), png('b.png')]);
      expect(api.uploadScreenshot).toHaveBeenCalledTimes(2);
      expect((q('post-form-record') as HTMLButtonElement).disabled).toBe(true);
      expect(q('screenshot-remove')?.getAttribute('aria-label')).toBe('messages.community.post.form.removePicture');
      await click(q('post-form-kind-checkin'));
      await type(textBox(), 'day 3');
      api.createPost.mockResolvedValue(ok(post(31), 201));
      await submit(container.querySelector('form'));
      expect(api.createPost).toHaveBeenCalledWith(7, { kind: 'checkin', text: 'day 3', images: ['file-1', 'file-2'] });
      remount();
      expect(api.deleteScreenshot).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  it('a browser that cannot record in a type the server takes is offered no recorder', async () => {
    await open();
    expect(q('post-form-recording')).toBeNull();
    expect(q('screenshot-add')).toBeTruthy();
  });

  it('pictures that were never sent are deleted when the screen is left', async () => {
    await open();
    await pick([png()]);
    remount();
    expect(api.deleteScreenshot).toHaveBeenCalledWith('file-1');
  });

  it('leaving with nothing written goes straight back; with something written it asks first, with the post\'s own title', async () => {
    await open();
    await click(q('post-form-back'));
    expect(router.push).toHaveBeenCalledWith('/en/messages/community/groups/7');
    router.push.mockReset();
    await type(textBox(), 'draft');
    await click(q('post-form-back'));
    expect(router.push).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('messages.community.post.form.discardTitle');
    expect(document.body.textContent).toContain('messages.feedback.form.discardBody');
    await click(bodyButton('messages.feedback.form.discardNo'));
    expect(router.push).not.toHaveBeenCalled();
    await click(q('post-form-back'));
    await click(bodyButton('messages.feedback.form.discardYes'));
    expect(router.push).toHaveBeenCalledWith('/en/messages/community/groups/7');
  });

  it('the server\'s refusals, each with its own line above Post, and what was written kept', async () => {
    await open();
    await click(q('post-form-kind-question'));
    await type(textBox(), 'still here');
    const cases: Array<[number, string, Record<string, unknown> | undefined, string, string]> = [
      [403, 'mc_age_required', undefined, 'age', 'messages.community.error.ageRequired'],
      [403, 'mc_muted', { muted_until: '2026-12-09T10:00:00Z' }, 'muted', 'messages.community.error.muted('],
      [429, 'mc_rate_limited', undefined, 'rate', 'messages.community.error.rate'],
      [403, 'mc_not_member', undefined, 'notMember', 'messages.community.group.joinToTakePart'],
      [422, 'mc_attachment_invalid', undefined, 'picture', 'messages.feedback.error.attachment(5)'],
      [500, '', undefined, 'other', 'states.retry'],
    ];
    for (const [status, code, detail, kind, text] of cases) {
      api.createPost.mockResolvedValue(fail(status, code || undefined, detail));
      await submit(container.querySelector('form'));
      expect(q('community-refusal')?.dataset.refusal).toBe(kind);
      expect(q('community-refusal')?.textContent).toContain(text);
      expect(textBox().value).toBe('still here');
    }
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('no community name yet: the sheet, then the app sends again', async () => {
    await open();
    await click(q('post-form-kind-question'));
    await type(textBox(), 'hi');
    api.createPost.mockResolvedValueOnce(fail(409, 'mc_nickname_required')).mockResolvedValueOnce(ok(post(32), 201));
    await submit(container.querySelector('form'));
    api.putCommunityName.mockResolvedValue(ok(profile({ nickname: 'Dana' })));
    const input = body('community-name-input') as HTMLInputElement;
    await type(input, 'Dana');
    await submit(input.form);
    expect(api.createPost).toHaveBeenCalledTimes(2);
    expect(router.replace).toHaveBeenCalledWith('/en/messages/community/groups/7');
  });

  it('a kind this user may not write: the kinds are read again and the choice is dropped', async () => {
    await open();
    await click(q('post-form-kind-share'));
    await type(textBox(), 'hi');
    api.createPost.mockResolvedValue(fail(403, 'mc_minor_post_kind'));
    api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band: '14_17', post_kinds: ['question'] })));
    await submit(container.querySelector('form'));
    expect(q('post-form-only-kind')?.textContent).toBe('messages.community.post.kind.question');
    expect(q('post-form-kind-share')).toBeNull();
  });

  it('a user who is not a member gets Join in place of the form, before anything is written; joining brings the form', async () => {
    api.getGroup.mockResolvedValue(ok(group(7, { name: 'KBTU' })));
    await render(<PostFormPage params={{ locale: 'en', id: '7' }} />);
    expect(container.querySelector('form')).toBeNull();
    expect(q('community-join-to-take-part')?.textContent).toContain('messages.community.group.joinToTakePart');
    api.joinGroup.mockResolvedValue(ok(group(7, { name: 'KBTU', membership: 'active' })));
    await click(q('community-join'));
    expect(api.joinGroup).toHaveBeenCalledWith(7);
    expect(textBox()).toBeTruthy();
  });

  it('left or removed while writing: the refused Post reads the group again and the form gives way to Join', async () => {
    await open();
    await click(q('post-form-kind-question'));
    await type(textBox(), 'hi');
    api.createPost.mockResolvedValue(fail(403, 'mc_not_member'));
    api.getGroup.mockResolvedValue(ok(group(7, { name: 'KBTU' })));
    await submit(container.querySelector('form'));
    expect(container.querySelector('form')).toBeNull();
    expect(q('community-join')).toBeTruthy();
  });

  it('a group that cannot be read: the form is shown and the server decides', async () => {
    api.getGroup.mockResolvedValue(fail(500));
    await render(<PostFormPage params={{ locale: 'en', id: '7' }} />);
    expect(textBox()).toBeTruthy();
  });

  it('a muted user, or one with no birth year and month, gets the line and no form', async () => {
    api.getCommunityProfile.mockResolvedValue(ok(profile({ muted_until: '2026-12-09T10:00:00Z' })));
    await open();
    expect(q('community-muted')).toBeTruthy();
    expect(container.querySelector('form')).toBeNull();
    remount();
    api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band: null, post_kinds: [] })));
    await open();
    expect(q('community-age-required')).toBeTruthy();
    expect(container.querySelector('form')).toBeNull();
  });
});

describe('a recording', () => {
  class FakeRecorder {
    static isTypeSupported = (type: string) => type === 'audio/webm';
    static last: FakeRecorder | null = null;
    state: 'inactive' | 'recording' = 'inactive';
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(_stream: unknown, public options: { mimeType: string }) {
      FakeRecorder.last = this;
    }
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['sound'], { type: this.options.mimeType }) });
      this.onstop?.();
    }
  }
  const tracks = [{ stop: vi.fn() }];
  let state: Recording;
  const make = () => createRecorder(() => state, (next) => (state = next));

  beforeEach(() => {
    state = NO_RECORDING;
    tracks[0].stop.mockReset();
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => tracks })) },
      configurable: true,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  // KAZI-1715 (kazispace-ui mic-settings.md): Hold to record on, a press under half a second is not speech.
  it('Hold to record: a press too short to be speech keeps nothing and shows the hold hint', async () => {
    let now = 5_000_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    setVoiceSettings({ holdToRecord: true });
    try {
      api.getGroup.mockResolvedValue(ok(group(7, { name: 'KBTU', membership: 'active' })));
      await render(<PostFormPage params={{ locale: 'en', id: '7' }} />);
      const press = (id: string, type: string) =>
        act(async () => void q(id)!.dispatchEvent(new MouseEvent(type, { bubbles: true })));
      await press('post-form-record', 'pointerdown');
      await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
      expect(q('post-form-stop')).toBeTruthy();
      now += 200;
      await press('post-form-stop', 'pointerup');
      await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
      expect(q('post-form-record')).toBeTruthy();
      expect(q('post-form-playback')).toBeNull();
      expect(api.uploadScreenshot).not.toHaveBeenCalled();
      expect(useUIStore.getState().toast?.message).toBe('voice.holdHint');
    } finally {
      clock.mockRestore();
      window.localStorage.removeItem(VOICE_SETTINGS_KEY);
    }
  });

  it('is uploaded when it ends, in a type the server takes; removing it deletes the file', async () => {
    const recorder = make();
    await recorder.start();
    expect(state.state).toBe('recording');
    recorder.stop();
    await new Promise((r) => setTimeout(r, 0));
    expect(state.state).toBe('done');
    expect(state.fileId).toBe('file-1');
    const file = api.uploadScreenshot.mock.calls[0][0] as File;
    expect(file.type).toBe('audio/webm');
    expect(tracks[0].stop).toHaveBeenCalled();
    recorder.remove();
    expect(state).toEqual(NO_RECORDING);
    expect(api.deleteScreenshot).toHaveBeenCalledWith('file-1');
  });

  it('the app stops at 60 seconds', async () => {
    vi.useFakeTimers();
    const recorder = make();
    await recorder.start();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(state.state).toBe('recording');
    expect(state.seconds).toBe(59);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeRecorder.last?.state).toBe('inactive');
    expect(state.seconds).toBe(60);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.state).toBe('done');
  });

  it('sent: forgotten without deleting; a failed upload can be tried again; a refused microphone says so', async () => {
    const recorder = make();
    api.uploadScreenshot.mockResolvedValueOnce(fail(500));
    await recorder.start();
    recorder.stop();
    await new Promise((r) => setTimeout(r, 0));
    expect(state.state).toBe('failed');
    recorder.retry();
    await new Promise((r) => setTimeout(r, 0));
    expect(state.state).toBe('done');
    recorder.sent();
    expect(state).toEqual(NO_RECORDING);
    expect(api.deleteScreenshot).not.toHaveBeenCalled();

    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('denied'));
    await recorder.start();
    expect(state.refused).toBe(true);
    expect(state.state).toBe('idle');
  });

  it('removed while it uploads: the file is deleted when the upload answers', async () => {
    const recorder = make();
    let answer: (v: unknown) => void = () => {};
    api.uploadScreenshot.mockReturnValueOnce(new Promise((r) => (answer = r)));
    await recorder.start();
    recorder.stop();
    expect(state.state).toBe('uploading');
    recorder.remove();
    answer(ok({ file_id: 'late' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(api.deleteScreenshot).toHaveBeenCalledWith('late');
    expect(state).toEqual(NO_RECORDING);
  });
});

describe('like and save', () => {
  const openList = async (g: CommunityGroup, p: CommunityPost) => {
    api.getGroupPosts.mockResolvedValue(page([p]));
    await openGroup(g);
  };

  it('Like changes at once and then shows the count the server answers with', async () => {
    await openList(group(7, { membership: 'active' }), post(1));
    let answer: (v: unknown) => void = () => {};
    api.setPostMark.mockReturnValue(new Promise((r) => (answer = r)));
    await click(q('post-like'));
    expect(api.setPostMark).toHaveBeenCalledWith(1, 'like', true);
    expect(q('post-like')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('post-like-count')?.textContent).toBe('4');
    answer(ok({ like_count: 9, like: true }));
    await settle();
    expect(q('post-like-count')?.textContent).toBe('9');

    api.setPostMark.mockResolvedValue(ok({ like_count: 8, like: false }));
    await click(q('post-like'));
    expect(api.setPostMark).toHaveBeenLastCalledWith(1, 'like', false);
    expect(q('post-like')?.getAttribute('aria-pressed')).toBe('false');
    expect(q('post-like-count')?.textContent).toBe('8');
  });

  it('a refusal puts it back and says so', async () => {
    await openList(group(7, { membership: 'active' }), post(1));
    api.setPostMark.mockResolvedValue(fail(500));
    await click(q('post-like'));
    expect(q('post-like')?.getAttribute('aria-pressed')).toBe('false');
    expect(q('post-like-count')?.textContent).toBe('3');
    expect(useUIStore.getState().toast?.message).toBe('states.retry');
  });

  it('Like by a user who is not a member asks for nothing and offers Join there; Save works for anyone', async () => {
    await openList(group(7), post(1));
    await click(q('post-like'));
    expect(api.setPostMark).not.toHaveBeenCalled();
    const notice = q('community-join-to-take-part')!;
    expect(notice.textContent).toContain('messages.community.group.joinToTakePart');
    api.setPostMark.mockResolvedValue(ok({ like_count: 3, favorite: true }));
    await click(q('post-save'));
    expect(api.setPostMark).toHaveBeenCalledWith(1, 'favorite', true);
    expect(q('post-save')?.getAttribute('aria-pressed')).toBe('true');

    api.joinGroup.mockResolvedValue(ok(group(7, { membership: 'active' })));
    await click(q('community-join', notice));
    expect(api.joinGroup).toHaveBeenCalledWith(7);
    expect(q('community-join-to-take-part')).toBeNull();
    expect(q('group-write')).toBeTruthy();
  });

  it('the server saying "not a member" (left or removed meanwhile) puts the like back and offers Join', async () => {
    await openList(group(7, { membership: 'active' }), post(1));
    api.setPostMark.mockResolvedValue(fail(403, 'mc_not_member'));
    await click(q('post-like'));
    expect(q('post-like')?.getAttribute('aria-pressed')).toBe('false');
    expect(useUIStore.getState().toast).toBeNull();
  });

  it('two quick taps: only the answer to the latest tap is shown, whichever order they come back in', async () => {
    await openList(group(7, { membership: 'active' }), post(1));
    const answers: Array<(v: unknown) => void> = [];
    api.setPostMark.mockImplementation(() => new Promise((r) => answers.push(r)));
    await click(q('post-like'));
    await click(q('post-like'));
    expect(api.setPostMark.mock.calls.map((c) => c[2])).toEqual([true, false]);
    // The second answer first, then the first: the first is ignored.
    answers[1](ok({ like_count: 3, like: false }));
    await settle();
    answers[0](ok({ like_count: 4, like: true }));
    await settle();
    expect(q('post-like')?.getAttribute('aria-pressed')).toBe('false');
    expect(q('post-like-count')?.textContent).toBe('3');
  });

  it('the comment count in a list opens the post', async () => {
    await openList(group(7, { membership: 'active' }), post(1));
    expect(q('post-comments-link')?.getAttribute('href')).toBe('/en/messages/community/posts/1');
  });
});

describe('a post: comments', () => {
  const open = async (data: CommunityPostThread, g: CommunityGroup = group(7, { name: 'KBTU', membership: 'active' })) => {
    api.getPost.mockResolvedValue(ok(data));
    api.getGroup.mockResolvedValue(ok(g));
    await render(<PostPage params={{ locale: 'en', id: String(data.id) }} />);
  };
  const field = () => q('comment-text') as HTMLTextAreaElement;

  it('a member writes a comment; the post is read again for it', async () => {
    await open(thread(21));
    expect((q('comment-send') as HTMLButtonElement).disabled).toBe(true);
    await type(field(), ' nice ');
    api.createComment.mockResolvedValue(ok({ id: 5, status: 'visible' }, 201));
    api.getPost.mockResolvedValue(ok(thread(21, { comment_count: 3, comments: [comment(5, { text: 'nice' })] })));
    await submit(q('comment-form'));
    expect(api.createComment).toHaveBeenCalledWith(21, { text: 'nice' });
    expect(field().value).toBe('');
    expect(all('post-comment')).toHaveLength(1);
    expect(q('post-comment-count')?.textContent).toBe('3');
  });

  it('Reply shows whom it answers, sends the comment\'s id, and can be cancelled', async () => {
    await open(thread(21, { comments: [comment(1), comment(2, { author: { nickname: 'Aigerim', is_me: true, deleted: false } })] }));
    await click(all('post-comment-reply')[0]);
    expect(q('comment-replying')?.textContent).toContain('messages.community.comment.replyTo(Timur)');
    await click(q('comment-cancel-reply'));
    expect(q('comment-replying')).toBeNull();
    await click(all('post-comment-reply')[0]);
    await type(field(), 'agreed');
    api.createComment.mockResolvedValue(ok({ id: 6, status: 'pending' }, 201));
    await submit(q('comment-form'));
    expect(api.createComment).toHaveBeenCalledWith(21, { text: 'agreed', reply_to: 1 });
    expect(q('comment-replying')).toBeNull();
  });

  it('a comment others cannot see has no Reply and no Report', async () => {
    await open(thread(21, { comments: [comment(1, { status: 'pending', author: { nickname: 'Aigerim', is_me: true, deleted: false } })] }));
    expect(q('post-comment-reply')).toBeNull();
    await click(q('comment-more'));
    expect(q('comment-more-delete')).toBeTruthy();
    expect(q('comment-more-report')).toBeNull();
  });

  it('refusals keep what was written; no name yet opens the sheet and then sends again', async () => {
    await open(thread(21));
    await type(field(), 'hello');
    api.createComment.mockResolvedValue(fail(429, 'mc_rate_limited'));
    await submit(q('comment-form'));
    expect(q('community-refusal')?.textContent).toBe('messages.community.error.rate');
    expect(field().value).toBe('hello');

    api.createComment.mockResolvedValueOnce(fail(409, 'mc_nickname_required')).mockResolvedValueOnce(ok({ id: 7, status: 'visible' }, 201));
    await submit(q('comment-form'));
    api.putCommunityName.mockResolvedValue(ok(profile({ nickname: 'Dana' })));
    const input = body('community-name-input') as HTMLInputElement;
    await type(input, 'Dana');
    await submit(input.form);
    expect(api.createComment).toHaveBeenCalledTimes(3);
    expect(field().value).toBe('');
  });

  it('not a member: "Join this group to post, comment or like" with Join in place of the field; joining brings the field', async () => {
    await open(thread(21), group(7, { join_mode: 'review' }));
    expect(q('comment-form')).toBeNull();
    expect(q('post-comment-reply')).toBeNull();
    expect(q('community-join-to-take-part')?.textContent).toContain('messages.community.group.joinToTakePart');
    expect(q('community-join')?.textContent).toBe('messages.community.group.ask');
    api.joinGroup.mockResolvedValue(ok(group(7, { membership: 'pending' })));
    await click(q('community-join'));
    expect(q('community-join-to-take-part')?.textContent).toContain('messages.community.group.waiting');
    expect(q('community-join')).toBeNull();
    remount();

    await open(thread(21), group(7));
    api.joinGroup.mockResolvedValue(ok(group(7, { membership: 'active' })));
    await click(q('community-join'));
    expect(q('comment-form')).toBeTruthy();
  });

  it('a muted member, or one with no birth year and month, sees the line in place of the field', async () => {
    api.getCommunityProfile.mockResolvedValue(ok(profile({ muted_until: '2026-12-09T10:00:00Z' })));
    await open(thread(21, { comments: [comment(1)] }));
    expect(q('comment-form')).toBeNull();
    expect(q('community-muted')).toBeTruthy();
    expect(q('post-comment-reply')).toBeNull();
    remount();
    api.getCommunityProfile.mockResolvedValue(ok(profile({ age_band: null, post_kinds: [] })));
    await open(thread(21));
    expect(q('community-age-required')).toBeTruthy();
  });

  it('the user\'s own post that others cannot see: no actions and no comment field; Delete stays', async () => {
    await open(thread(21, { status: 'pending', author: { nickname: 'Aigerim', is_me: true, deleted: false } }));
    expect(q('post-actions')).toBeNull();
    expect(q('post-footer')).toBeNull();
    await click(q('post-more'));
    expect(q('post-more-delete')).toBeTruthy();
  });

  it('the group cannot be read: Like is sent and the comment field is shown, and the server answers', async () => {
    api.getPost.mockResolvedValue(ok(thread(21, { comments: [comment(1)] })));
    api.getGroup.mockResolvedValue(fail(500));
    await render(<PostPage params={{ locale: 'en', id: '21' }} />);
    expect(q('comment-form')).toBeTruthy();
    expect(q('post-comment-reply')).toBeTruthy();
    api.setPostMark.mockResolvedValue(ok({ like_count: 4, like: true }));
    await click(q('post-like'));
    expect(api.setPostMark).toHaveBeenCalledWith(21, 'like', true);
    expect(q('post-like')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('a like before the group has answered is sent, not dropped', async () => {
    api.getPost.mockResolvedValue(ok(thread(21)));
    api.getGroup.mockReturnValue(new Promise(() => {}));
    await render(<PostPage params={{ locale: 'en', id: '21' }} />);
    expect(q('post-footer')?.textContent).toBe('');
    api.setPostMark.mockResolvedValue(ok({ like_count: 4, like: true }));
    await click(q('post-like'));
    expect(api.setPostMark).toHaveBeenCalledWith(21, 'like', true);
  });

  it('a comment on a post deleted meanwhile: the post is read again and the screen says it is gone', async () => {
    await open(thread(21));
    await type(field(), 'hello');
    api.createComment.mockResolvedValue(fail(404));
    api.getPost.mockResolvedValue(fail(404));
    await submit(q('comment-form'));
    expect(q('comment-form')).toBeNull();
    expect(q('post-text')).toBeNull();
    expect(q('post-gone')).toBeTruthy();
  });

  it('Like on the post acts in place; the comment count there is not a link', async () => {
    await open(thread(21));
    api.setPostMark.mockResolvedValue(ok({ like_count: 4, like: true }));
    await click(q('post-like'));
    expect(q('post-like')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('post-comments-link')).toBeNull();
  });
});

describe('deleting and reporting', () => {
  const open = async (data: CommunityPostThread) => {
    api.getPost.mockResolvedValue(ok(data));
    api.getGroup.mockResolvedValue(ok(group(7, { membership: 'active' })));
    await render(<PostPage params={{ locale: 'en', id: String(data.id) }} />);
  };
  const mine = { nickname: 'Aigerim', is_me: true, deleted: false };

  it('the user\'s own post: Delete asks first, cannot be undone, and returns to the group', async () => {
    await open(thread(21, { author: mine }));
    await click(q('post-more'));
    expect(q('post-more-report')).toBeNull();
    await click(q('post-more-delete'));
    expect(document.body.textContent).toContain('messages.community.deleteTitle');
    expect(document.body.textContent).toContain('messages.community.deleteBody');
    await click(bodyButton('messages.community.deleteNo'));
    expect(api.deletePost).not.toHaveBeenCalled();

    api.deletePost.mockResolvedValue({ success: true, status: 204 });
    await click(q('post-more'));
    await click(q('post-more-delete'));
    await click(bodyButton('messages.community.deleteYes'));
    expect(api.deletePost).toHaveBeenCalledWith(21);
    expect(router.replace).toHaveBeenCalledWith('/en/messages/community/groups/7');
  });

  it('the user\'s own comment: Delete, then the post is read again; a failure says Try again', async () => {
    await open(thread(21, { comments: [comment(1, { author: mine }), comment(2)] }));
    api.deleteComment.mockResolvedValue(fail(500));
    await click(all('comment-more')[0]);
    await click(q('comment-more-delete'));
    await click(bodyButton('messages.community.deleteYes'));
    expect(useUIStore.getState().toast?.message).toBe('states.retry');
    expect(all('post-comment')).toHaveLength(2);

    api.deleteComment.mockResolvedValue({ success: true, status: 204 });
    api.getPost.mockResolvedValue(ok(thread(21, { comments: [comment(2)] })));
    await click(all('comment-more')[0]);
    await click(q('comment-more-delete'));
    await click(bodyButton('messages.community.deleteYes'));
    expect(api.deleteComment).toHaveBeenLastCalledWith(1);
    expect(all('post-comment')).toHaveLength(1);
  });

  it('someone else\'s post: Report needs a reason, takes an optional note, and closes with a toast', async () => {
    await open(thread(21));
    await click(q('post-more'));
    expect(q('post-more-delete')).toBeNull();
    await click(q('post-more-report'));
    expect(body('report')?.textContent).toContain('messages.community.report.title');
    const reasons = Array.from(document.body.querySelectorAll('[data-testid^="report-reason-"]'));
    expect(reasons).toHaveLength(6);
    expect((body('report-send') as HTMLButtonElement).disabled).toBe(true);
    await click(body('report-reason-ads'));
    await type(body('report-note') as HTMLTextAreaElement, ' spam link ');
    api.reportItem.mockResolvedValue(ok({ reported: true }));
    await submit(body('report')?.querySelector('form'));
    expect(api.reportItem).toHaveBeenCalledWith('post', 21, { reason: 'ads', note: 'spam link' });
    expect(body('report')).toBeNull();
    expect(useUIStore.getState().toast?.message).toBe('messages.community.report.done');
    // The app does not hide the item itself.
    expect(q('post-text')).toBeTruthy();
  });

  it('someone else\'s comment: Report goes to the comment; a failure keeps the sheet open', async () => {
    await open(thread(21, { comments: [comment(4)] }));
    await click(q('comment-more'));
    await click(q('comment-more-report'));
    await click(body('report-reason-harassment'));
    api.reportItem.mockResolvedValue(fail(500));
    await submit(body('report')?.querySelector('form'));
    expect(api.reportItem).toHaveBeenCalledWith('comment', 4, { reason: 'harassment' });
    expect(body('report')).toBeTruthy();
    expect(useUIStore.getState().toast?.message).toBe('states.retry');
  });
});

describe('Saved posts', () => {
  it('a row in the Groups section opens them', async () => {
    await render(<CommunityTab locale="en" />);
    expect(q('community-saved-row')?.getAttribute('href')).toBe('/en/messages/community/saved');
    expect(q('community-saved-row')?.textContent).toContain('messages.community.saved');
  });

  it('lists what the server answers, as in a group\'s list; none: the line', async () => {
    await render(<SavedPostsPage params={{ locale: 'en' }} />);
    expect(q('saved-none')?.textContent).toBe('messages.community.savedNone');
    expect(container.querySelector('h1')?.textContent).toBe('messages.community.saved');
    remount();
    api.getFavorites.mockResolvedValue(page([post(3, { favorited: true }), post(2, { favorited: true })]));
    await render(<SavedPostsPage params={{ locale: 'en' }} />);
    expect(api.getFavorites).toHaveBeenLastCalledWith(null);
    expect(all('post-card')).toHaveLength(2);
    expect(q('post-open')?.getAttribute('href')).toBe('/en/messages/community/posts/3');
  });

  it('Save tapped again takes it off on the server and keeps the row until the list is next read', async () => {
    api.getFavorites.mockResolvedValue(page([post(3, { favorited: true })]));
    await render(<SavedPostsPage params={{ locale: 'en' }} />);
    api.setPostMark.mockResolvedValue(ok({ like_count: 3, favorite: false }));
    await click(q('post-save'));
    expect(api.setPostMark).toHaveBeenCalledWith(3, 'favorite', false);
    expect(q('post-save')?.getAttribute('aria-pressed')).toBe('false');
    expect(all('post-card')).toHaveLength(1);
  });

  it('a like there by a user who is not a member of that group offers the group', async () => {
    api.getFavorites.mockResolvedValue(page([post(3, { favorited: true })]));
    await render(<SavedPostsPage params={{ locale: 'en' }} />);
    api.setPostMark.mockResolvedValue(fail(403, 'mc_not_member'));
    await click(q('post-like'));
    expect(q('saved-join')?.querySelector('a')?.getAttribute('href')).toBe('/en/messages/community/groups/7');
  });

  it('a failure: Try again', async () => {
    api.getFavorites.mockResolvedValue(fail(500));
    await render(<SavedPostsPage params={{ locale: 'en' }} />);
    api.getFavorites.mockResolvedValue(page([post(3)]));
    await click(q('saved-error'));
    expect(all('post-card')).toHaveLength(1);
  });
});

describe('copy', () => {
  it('every key the writing screens use is in every locale', async () => {
    const keys = [
      'community.post.write', 'community.post.form.title', 'community.post.form.send', 'community.post.form.purpose',
      'community.post.form.kind', 'community.post.form.text', 'community.post.form.pictures', 'community.post.form.removePicture',
      'community.post.form.record', 'community.post.form.stopRecording', 'community.post.form.removeRecording',
      'community.post.form.recordHint', 'community.post.form.discardTitle', 'community.post.like', 'community.post.save',
      'community.post.comments', 'community.comment.placeholder', 'community.comment.replyTo', 'community.comment.reply',
      'community.comment.cancelReply', 'community.saved', 'community.savedNone', 'community.deleteTitle', 'community.deleteBody',
      'community.deleteYes', 'community.deleteNo', 'community.report.title', 'community.report.reason.offTopic',
      'community.report.reason.politics', 'community.report.reason.ads', 'community.report.reason.dating',
      'community.report.reason.harassment', 'community.report.reason.other', 'community.report.note', 'community.report.send',
      'community.report.done', 'community.error.ageRequired', 'community.error.muted', 'community.error.rate',
      'community.error.audio', 'community.group.joinToTakePart', 'feedback.form.counter', 'feedback.form.screenshotHint',
      'feedback.form.discardBody', 'feedback.form.discardYes', 'feedback.form.discardNo', 'feedback.form.send',
      'feedback.error.attachment',
    ];
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const file = (await import(`@/lib/i18n/${locale}.json`)).default as Record<string, unknown>;
      const at = (from: unknown, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], from);
      for (const key of keys) expect(typeof at(file.messages, key), `${locale} messages.${key}`).toBe('string');
      expect(typeof at(file, 'scenes.openMe'), `${locale} scenes.openMe`).toBe('string');
    }
  });
});
