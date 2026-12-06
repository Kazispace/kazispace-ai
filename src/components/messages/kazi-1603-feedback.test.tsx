/**
 * @vitest-environment jsdom
 *
 * KAZI-1603 (kazispace-ui `docs/patterns/messages.md`, Feedback in full): the Feedback tab's two sections,
 * an answer, writing feedback with screenshots, and a conversation.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  getMessagesSummary: vi.fn(),
  getFaq: vi.fn(),
  getFeedbackList: vi.fn(),
  createFeedback: vi.fn(),
  getFeedback: vi.fn(),
  addFeedbackMessage: vi.fn(),
  closeFeedback: vi.fn(),
  uploadScreenshot: vi.fn(),
  deleteScreenshot: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next-intl', () => ({
  useTranslations: (ns: string) => (key: string, values?: Record<string, unknown>) =>
    values ? `${ns}.${key}(${Object.values(values).join(',')})` : `${ns}.${key}`,
}));
const search = vi.hoisted(() => ({ category: null as string | null }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/en/messages',
  useSearchParams: () => ({ get: (key: string) => (key === 'category' ? search.category : null) }),
}));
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

import FaqAnswerPage from '@/app/[locale]/(workspace)/messages/feedback/faq/[id]/page';
import FeedbackThreadPage from '@/app/[locale]/(workspace)/messages/feedback/[id]/page';
import FeedbackFormPage from '@/app/[locale]/(workspace)/messages/feedback/new/page';
import { FaqListScreen } from '@/components/messages/faq-screens';
import { FeedbackTab } from '@/components/messages/feedback-tab';
import { useFeedbackStore } from '@/lib/messages/feedback-store';
import { useMessagesStore } from '@/lib/messages/store';
import { isTopLevelScreen } from '@/lib/top-level-nav';
import { useUIStore } from '@/lib/store';
import type { FaqItem, FeedbackMessage, FeedbackThread, FeedbackTicket } from '@/types/messages';

const ok = <T,>(data: T, status = 200) => ({ success: true, data, status });
const fail = (status: number, errorCode?: string) => ({ success: false, status, errorCode });
const faq = (id: number, category = 'bug'): FaqItem => ({ id, category, question: `question ${id}`, answer: `answer ${id}\nsecond <b>line</b>` });
const ticket = (id: number, over: Partial<FeedbackTicket> = {}): FeedbackTicket => ({
  id,
  category: 'bug',
  status: 'open',
  subject: `subject ${id}`,
  unread: false,
  created_at: '2026-12-01T08:00:00Z',
  last_message_at: '2026-12-01T09:00:00Z',
  closed_at: null,
  ...over,
});
const message = (id: number, over: Partial<FeedbackMessage> = {}): FeedbackMessage => ({
  id,
  sender: 'user',
  text: `text ${id}`,
  attachments: [],
  created_at: '2026-12-01T08:00:00Z',
  ...over,
});
const thread = (id: number, over: Partial<FeedbackThread> = {}): FeedbackThread => ({
  ...ticket(id),
  messages: [message(1), message(2, { sender: 'staff' })],
  ...over,
});
const png = (name = 'a.png', size = 10, type = 'image/png') => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

let container: HTMLDivElement;
let root: Root;
const q = (testId: string, within: ParentNode = container) => within.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const all = (testId: string) => Array.from(container.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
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
const type = async (el: HTMLTextAreaElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
const pick = async (files: File[]) => {
  const input = q('screenshot-input') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  act(() => void input.dispatchEvent(new Event('change', { bubbles: true })));
  await settle();
};
const bodyButton = (label: string) => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent === label);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  search.category = null;
  router.push.mockReset();
  router.replace.mockReset();
  api.getMessagesSummary.mockResolvedValue(fail(500));
  api.getFaq.mockResolvedValue(ok({ items: [] }));
  api.getFeedbackList.mockResolvedValue(ok({ items: [], next_before: null }));
  api.deleteScreenshot.mockResolvedValue({ success: true, status: 204 });
  let n = 0;
  api.uploadScreenshot.mockImplementation(async () => ok({ file_id: `file-${++n}` }));
  useMessagesStore.getState().reset();
  useFeedbackStore.getState().reset();
  useUIStore.setState({ toast: null });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the Feedback tab', () => {
  it('the Send feedback form, then the two sections with their empty lines', async () => {
    await render(<FeedbackTab locale="en" />);
    expect(q('messages-feedback-new')?.textContent).toContain('messages.feedback.form.title');
    expect(q('feedback-composer')).toBeTruthy();
    expect(q('feedback-text')).toBeTruthy();
    expect(q('feedback-send')).toBeTruthy();
    expect(q('messages-feedback-faq')?.textContent).toContain('messages.feedback.faqEmpty');
    expect(q('messages-feedback-mine')?.textContent).toContain('messages.feedback.mineEmpty');
  });

  it('shows the first five questions in the server\'s order, and See all when there are more', async () => {
    api.getFaq.mockResolvedValue(ok({ items: [1, 2, 3, 4, 5, 6].map((n) => faq(n)) }));
    await render(<FeedbackTab locale="en" />);
    expect(all('feedback-faq-row').map((el) => el.textContent)).toEqual([1, 2, 3, 4, 5].map((n) => `question ${n}`));
    expect(all('feedback-faq-row')[0].getAttribute('href')).toBe('/en/messages/feedback/faq/1');
    expect(q('feedback-faq-all')?.textContent).toBe('common.seeAll');
    expect(q('feedback-faq-all')?.getAttribute('href')).toBe('/en/messages/feedback/faq');
  });

  it('five questions or fewer: no See all', async () => {
    api.getFaq.mockResolvedValue(ok({ items: [1, 2, 3, 4, 5].map((n) => faq(n)) }));
    await render(<FeedbackTab locale="en" />);
    expect(q('feedback-faq-all')).toBeNull();
  });

  it('a row of My feedback: first line, kind and time, status, and a dot with "Unread" while unread', async () => {
    api.getFeedbackList.mockResolvedValue(
      ok({ items: [ticket(7, { unread: true, status: 'replied', category: 'course_ai' }), ticket(6, { status: 'somewhere_new' })], next_before: null })
    );
    await render(<FeedbackTab locale="en" />);
    const [a, b] = all('feedback-mine-row');
    expect(a.getAttribute('href')).toBe('/en/messages/feedback/7');
    expect(a.textContent).toContain('subject 7');
    expect(a.textContent).toContain('messages.feedback.category.courseAi');
    expect(q('feedback-mine-row-dot', a)).toBeTruthy();
    expect(a.querySelector('.sr-only')?.textContent).toBe('messages.unread');
    expect(q('feedback-status', a)?.textContent).toBe('messages.feedback.status.replied');
    // Read: no dot. A status this app does not know is shown as its raw value.
    expect(q('feedback-mine-row-dot', b)).toBeNull();
    expect(q('feedback-status', b)?.textContent).toBe('somewhere_new');
    // A row cannot be deleted: its only control is the row itself.
    expect(b.querySelector('button')).toBeNull();
  });

  it('one section failing leaves the other working, with Try again there', async () => {
    api.getFaq.mockResolvedValueOnce(fail(500)).mockResolvedValueOnce(ok({ items: [faq(1)] }));
    api.getFeedbackList.mockResolvedValue(ok({ items: [ticket(1)], next_before: null }));
    await render(<FeedbackTab locale="en" />);
    expect(all('feedback-mine-row')).toHaveLength(1);
    await click(q('feedback-faq-error'));
    expect(all('feedback-faq-row')).toHaveLength(1);
  });

  it('the next 20 of My feedback; a page that fails shows Try again under the rows', async () => {
    api.getFeedbackList
      .mockResolvedValueOnce(ok({ items: [ticket(9)], next_before: 9 }))
      .mockResolvedValueOnce(fail(500))
      .mockResolvedValueOnce(ok({ items: [ticket(8)], next_before: null }));
    await render(<FeedbackTab locale="en" />);
    await act(async () => {
      await useFeedbackStore.getState().loadMoreMine();
    });
    await click(q('feedback-mine-more-retry'));
    expect(api.getFeedbackList).toHaveBeenLastCalledWith(9);
    expect(all('feedback-mine-row')).toHaveLength(2);
  });

  it('its screens are sub-screens of Messages', () => {
    for (const path of ['/en/messages/feedback/faq', '/en/messages/feedback/faq/3', '/en/messages/feedback/new', '/en/messages/feedback/12']) {
      expect(isTopLevelScreen(path, 'en'), path).toBe(false);
    }
  });
});

describe('an answer', () => {
  it('the question, the answer as plain text, and Send feedback with this answer\'s kind chosen', async () => {
    api.getFaq.mockResolvedValue(ok({ items: [faq(3, 'question')] }));
    await render(<FaqAnswerPage params={{ locale: 'en', id: '3' }} />);
    expect(container.querySelector('h2')?.textContent).toBe('question 3');
    const answer = container.querySelector('article p')!;
    expect(answer.textContent).toBe('answer 3\nsecond <b>line</b>');
    expect(answer.className).toContain('whitespace-pre-wrap');
    expect(answer.querySelector('b, a')).toBeNull();
    expect(container.textContent).toContain('messages.feedback.stillNeedHelp');
    expect(q('faq-answer-new')?.getAttribute('href')).toBe('/en/messages/feedback/new?category=question');
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/en/messages');
  });

  it('opened from the form: back returns to the form, and Send feedback does not change the kind chosen there', async () => {
    api.getFaq.mockResolvedValue(ok({ items: [faq(3, 'question')] }));
    await render(<FaqAnswerPage params={{ locale: 'en', id: '3' }} searchParams={{ from: 'form' }} />);
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/en/messages/feedback/new');
    expect(q('faq-answer-new')?.getAttribute('href')).toBe('/en/messages/feedback/new');
  });

  it('a question that is not there, or an address that names none: back to Messages', async () => {
    api.getFaq.mockResolvedValue(ok({ items: [faq(3)] }));
    await render(<FaqAnswerPage params={{ locale: 'en', id: '4' }} />);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
    router.replace.mockReset();
    await render(<FaqAnswerPage key="other" params={{ locale: 'en', id: 'abc' }} />);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
  });

  it('See all lists every question', async () => {
    api.getFaq.mockResolvedValue(ok({ items: [1, 2, 3, 4, 5, 6, 7].map((n) => faq(n)) }));
    await render(<FaqListScreen locale="en" />);
    expect(container.querySelector('h1')?.textContent).toBe('messages.feedback.faq');
    expect(all('feedback-faq-row')).toHaveLength(7);
  });
});

describe('writing feedback', () => {
  const text = () => q('feedback-text') as HTMLTextAreaElement;
  const send = () => q('feedback-send') as HTMLButtonElement;

  it('nothing is chosen at first; Send needs a kind and text', async () => {
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    expect(container.querySelector('input[type="radio"]:checked')).toBeNull();
    expect(Array.from(container.querySelectorAll('input[type="radio"]')).map((el) => (el as HTMLInputElement).value)).toEqual([
      'bug', 'suggestion', 'question', 'experience', 'course_ai', 'other',
    ]);
    expect(send().disabled).toBe(true);
    await type(text(), 'it broke');
    expect(send().disabled).toBe(true);
    await click(q('feedback-category-bug'));
    expect(send().disabled).toBe(false);
    await type(text(), '   ');
    expect(send().disabled).toBe(true);
  });

  it('opened from an answer, that answer\'s kind is chosen; up to three answers of the kind are offered', async () => {
    search.category = 'question';
    api.getFaq.mockResolvedValue(ok({ items: [faq(1, 'question'), faq(2, 'bug'), faq(3, 'question'), faq(4, 'question'), faq(5, 'question')] }));
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    expect((q('feedback-category-question') as HTMLInputElement).checked).toBe(true);
    const related = q('feedback-related')!;
    expect(related.querySelector('h2')?.textContent).toBe('messages.feedback.form.related');
    expect(Array.from(related.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual([1, 3, 4].map((n) => `/en/messages/feedback/faq/${n}?from=form`));
    // A kind with no questions: the part is left out.
    await click(q('feedback-category-other'));
    expect(q('feedback-related')).toBeNull();
  });

  it('a kind the app does not know in the address chooses nothing', async () => {
    search.category = 'nonsense';
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    expect(container.querySelector('input[type="radio"]:checked')).toBeNull();
  });

  it('the text takes at most 2,000 characters, with a counter announced near the limit', async () => {
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    expect(text().maxLength).toBe(2000);
    await type(text(), 'x'.repeat(2500));
    expect(useFeedbackStore.getState().form.text).toHaveLength(2000);
    expect(q('feedback-text-counter')?.textContent).toBe('messages.feedback.form.counter(2000,2000)');
    expect(q('feedback-text-counter')?.getAttribute('aria-live')).toBe('polite');
    await type(text(), 'short');
    expect(q('feedback-text-counter')?.getAttribute('aria-live')).toBe('off');
  });

  it('screenshots upload when picked; another type or over 5 MB is refused before uploading; at most four', async () => {
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    await pick([png('a.png'), png('b.gif', 10, 'image/gif'), png('big.png', 6 * 1024 * 1024)]);
    expect(api.uploadScreenshot).toHaveBeenCalledTimes(1);
    expect(all('screenshot').map((el) => el.dataset.state)).toEqual(['done']);
    expect(q('feedback-form-refusal')?.textContent).toBe('messages.feedback.error.attachment(5)');
    await pick([png('c.png'), png('d.png'), png('e.png'), png('f.png')]);
    expect(all('screenshot')).toHaveLength(4);
    expect(api.uploadScreenshot).toHaveBeenCalledTimes(4);
    // Four are there: no add button.
    expect(q('screenshot-add')).toBeNull();
  });

  it('Send waits for an upload; a failed one shows Try again on its thumbnail', async () => {
    search.category = 'bug';
    let answer: (v: unknown) => void = () => {};
    api.uploadScreenshot.mockReturnValueOnce(new Promise((r) => (answer = r))).mockResolvedValueOnce(fail(500)).mockResolvedValue(ok({ file_id: 'again' }));
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    await type(text(), 'it broke');
    await pick([png('a.png'), png('b.png')]);
    expect(all('screenshot').map((el) => el.dataset.state)).toEqual(['uploading', 'failed']);
    expect(send().disabled).toBe(true);
    answer(ok({ file_id: 'first' }));
    await settle();
    expect(send().disabled).toBe(false);
    await click(q('screenshot-retry'));
    expect(all('screenshot').map((el) => el.dataset.state)).toEqual(['done', 'done']);
  });

  it('removing a thumbnail deletes the file it uploaded', async () => {
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    await pick([png()]);
    const remove = q('screenshot-remove')!;
    expect(remove.getAttribute('aria-label')).toBe('messages.feedback.form.removeScreenshot');
    await click(remove);
    expect(all('screenshot')).toHaveLength(0);
    expect(api.deleteScreenshot).toHaveBeenCalledWith('file-1');
  });

  it('sending: the kind, the text and the uploaded ids; then the new conversation takes the form\'s place', async () => {
    search.category = 'suggestion';
    api.createFeedback.mockResolvedValue(ok(ticket(31), 201));
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    await type(text(), '  please add this  ');
    await pick([png()]);
    await click(send());
    expect(api.createFeedback).toHaveBeenCalledWith({ category: 'suggestion', text: 'please add this', attachments: ['file-1'] });
    expect(router.replace).toHaveBeenCalledWith('/en/messages/feedback/31');
    // A screenshot that was sent is never deleted, and the form is empty for next time.
    expect(api.deleteScreenshot).not.toHaveBeenCalled();
    expect(useFeedbackStore.getState().form).toEqual({ category: null, text: '', shots: [] });
  });

  it.each([
    ['mc_feedback_too_many_open', 'messages.feedback.error.tooManyOpen(5)'],
    ['mc_feedback_daily_limit', 'messages.feedback.error.dailyLimit'],
    ['mc_attachment_invalid', 'messages.feedback.error.attachment(5)'],
    ['something_else', 'states.retry'],
  ])('a refusal (%s) is said above Send, and what was written is kept', async (code, shown) => {
    search.category = 'bug';
    api.createFeedback.mockResolvedValue(fail(code === 'mc_attachment_invalid' ? 422 : 429, code));
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    await type(text(), 'it broke');
    await click(send());
    const refusal = q('feedback-form-refusal')!;
    expect(refusal.textContent).toBe(shown);
    expect(refusal.getAttribute('role')).toBe('alert');
    expect(text().value).toBe('it broke');
    expect(send().disabled).toBe(false);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('leaving with nothing written goes straight back; with something written it asks first', async () => {
    search.category = 'bug';
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    await click(q('feedback-form-back'));
    expect(router.push).toHaveBeenCalledWith('/en/messages');
    router.push.mockReset();

    await type(text(), 'half a thought');
    await pick([png()]);
    await click(q('feedback-form-back'));
    expect(router.push).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('messages.feedback.form.discardTitle');
    await click(bodyButton('messages.feedback.form.discardNo'));
    expect(text().value).toBe('half a thought');
    expect(api.deleteScreenshot).not.toHaveBeenCalled();

    await click(q('feedback-form-back'));
    await click(bodyButton('messages.feedback.form.discardYes'));
    expect(router.push).toHaveBeenCalledWith('/en/messages');
    // Discarded: the screenshot uploaded here and never sent is deleted, and nothing is kept as a draft.
    expect(api.deleteScreenshot).toHaveBeenCalledWith('file-1');
    expect(useFeedbackStore.getState().form).toEqual({ category: null, text: '', shots: [] });
  });

  it('a visit to an answer and back keeps everything', async () => {
    search.category = 'bug';
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    await type(text(), 'kept');
    await pick([png()]);
    act(() => root.unmount());
    root = createRoot(container);
    // Back from the answer, the address names no kind: the one chosen is kept.
    search.category = null;
    await render(<FeedbackFormPage params={{ locale: 'en' }} />);
    expect(text().value).toBe('kept');
    expect((q('feedback-category-bug') as HTMLInputElement).checked).toBe(true);
    expect(all('screenshot')).toHaveLength(1);
    expect(api.deleteScreenshot).not.toHaveBeenCalled();
  });
});

describe('a conversation', () => {
  const reply = () => q('feedback-reply-text') as HTMLTextAreaElement;
  const sendReply = () => q('feedback-reply-send') as HTMLButtonElement;
  const open = async (data: FeedbackThread, id = '12') => {
    api.getFeedback.mockResolvedValue(ok(data));
    await render(<FeedbackThreadPage params={{ locale: 'en', id }} />);
  };

  it('the kind as its title, the status, the messages oldest first, each naming who sent it', async () => {
    await open(thread(12, { category: 'question', status: 'in_progress' }));
    expect(api.getFeedback).toHaveBeenCalledWith(12);
    expect(container.querySelector('h1')?.textContent).toBe('messages.feedback.category.question');
    expect(q('feedback-status')?.textContent).toBe('messages.feedback.status.inProgress');
    const messages = all('feedback-message');
    expect(messages.map((el) => el.dataset.sender)).toEqual(['user', 'staff']);
    expect(messages[0].textContent?.startsWith('messages.feedback.thread.me')).toBe(true);
    expect(messages[1].textContent?.startsWith('messages.feedback.thread.staff')).toBe(true);
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/en/messages');
    expect(q('feedback-auto-close')).toBeNull();
  });

  it('opening it marks the row read and asks for the counts again', async () => {
    api.getFeedbackList.mockResolvedValue(ok({ items: [ticket(12, { unread: true })], next_before: null }));
    await act(async () => {
      await useFeedbackStore.getState().loadMine();
    });
    api.getMessagesSummary.mockClear();
    await open(thread(12));
    expect(useFeedbackStore.getState().mine.items[0].unread).toBe(false);
    expect(api.getMessagesSummary).toHaveBeenCalled();
  });

  it('a reply needs text, even with a screenshot attached; it appears at once and the status is the server\'s', async () => {
    await open(thread(12, { status: 'replied' }));
    expect(q('feedback-auto-close')?.textContent).toBe('messages.feedback.thread.autoClose(14)');
    expect(sendReply().disabled).toBe(true);
    await pick([png()]);
    expect(sendReply().disabled).toBe(true);
    await type(reply(), 'thanks, one more thing');

    let answer: (v: unknown) => void = () => {};
    api.addFeedbackMessage.mockReturnValue(new Promise((r) => (answer = r)));
    await click(sendReply());
    expect(api.addFeedbackMessage).toHaveBeenCalledWith(12, { text: 'thanks, one more thing', attachments: ['file-1'] });
    expect(q('feedback-message-pending')?.dataset.state).toBe('sending');
    expect(reply().value).toBe('');
    // It was sent: the screenshot is not deleted.
    expect(api.deleteScreenshot).not.toHaveBeenCalled();

    api.getFeedback.mockResolvedValue(ok(thread(12, { status: 'in_progress', messages: [message(1), message(2, { sender: 'staff' }), message(3)] })));
    answer(ok(ticket(12, { status: 'in_progress' }), 201));
    await settle();
    expect(q('feedback-message-pending')).toBeNull();
    expect(all('feedback-message')).toHaveLength(3);
    expect(q('feedback-status')?.textContent).toBe('messages.feedback.status.inProgress');
    expect(q('feedback-auto-close')).toBeNull();
  });

  it('a message that fails stays, marked not sent, with Try again on it', async () => {
    await open(thread(12));
    api.addFeedbackMessage.mockResolvedValueOnce(fail(500)).mockResolvedValueOnce(ok(ticket(12), 201));
    await type(reply(), 'hello');
    await click(sendReply());
    expect(q('feedback-message-pending')?.dataset.state).toBe('failed');
    expect(q('feedback-message-pending')?.textContent).toContain('states.notSent');
    await click(q('feedback-message-retry'));
    expect(api.addFeedbackMessage).toHaveBeenCalledTimes(2);
    expect(q('feedback-message-pending')).toBeNull();
  });

  it('a reply the server took stays on screen when the read after it fails, until a read succeeds', async () => {
    await open(thread(12));
    api.addFeedbackMessage.mockResolvedValue(ok(ticket(12), 201));
    api.getFeedback.mockResolvedValue(fail(500));
    await type(reply(), 'hello');
    await click(sendReply());
    const kept = q('feedback-message-pending')!;
    expect(kept.dataset.state).toBe('sent');
    expect(kept.textContent).toContain('hello');
    expect(q('feedback-message-retry')).toBeNull();

    api.getFeedback.mockResolvedValue(ok(thread(12, { messages: [message(1), message(2, { sender: 'staff' }), message(3, { text: 'hello' })] })));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await settle();
    expect(q('feedback-message-pending')).toBeNull();
    expect(all('feedback-message')).toHaveLength(3);
  });

  it('closed meanwhile: the app says so, shows it closed, and carries the unsent text to new feedback', async () => {
    await open(thread(12));
    api.addFeedbackMessage.mockResolvedValue(fail(409, 'mc_ticket_closed'));
    api.getFeedback.mockResolvedValue(ok(thread(12, { status: 'closed' })));
    await type(reply(), 'still broken');
    await click(sendReply());
    expect(q('feedback-thread-refusal')?.textContent).toBe('messages.feedback.error.closed');
    expect(q('feedback-reply')).toBeNull();
    expect(q('feedback-closed')?.textContent).toContain('messages.feedback.thread.closed');
    const again = q('feedback-closed-new')!;
    expect(again.getAttribute('href')).toBe('/en/messages/feedback/new?category=bug');
    await click(again);
    expect(useFeedbackStore.getState().form.text).toBe('still broken');
    expect(api.deleteScreenshot).not.toHaveBeenCalled();
  });

  it('closed meanwhile: the refused reply\'s screenshots are deleted, and its text goes after what the form held', async () => {
    useFeedbackStore.getState().setForm({ text: 'half written' });
    await open(thread(12));
    api.addFeedbackMessage.mockResolvedValue(fail(409, 'mc_ticket_closed'));
    api.getFeedback.mockResolvedValue(ok(thread(12, { status: 'closed' })));
    await pick([png()]);
    await type(reply(), 'still broken');
    await click(sendReply());
    expect(api.deleteScreenshot).toHaveBeenCalledTimes(1);
    expect(api.deleteScreenshot).toHaveBeenCalledWith('file-1');
    await click(q('feedback-closed-new'));
    expect(useFeedbackStore.getState().form.text).toBe('half written\n\nstill broken');
    // A second tap does not add it again.
    await click(q('feedback-closed-new'));
    expect(useFeedbackStore.getState().form.text).toBe('half written\n\nstill broken');
  });

  it('closed meanwhile: where the form\'s text and the reply do not fit together, the form keeps its own', async () => {
    const held = 'x'.repeat(1995);
    useFeedbackStore.getState().setForm({ text: held });
    await open(thread(12));
    api.addFeedbackMessage.mockResolvedValue(fail(409, 'mc_ticket_closed'));
    api.getFeedback.mockResolvedValue(ok(thread(12, { status: 'closed' })));
    await type(reply(), 'still broken');
    await click(sendReply());
    await click(q('feedback-closed-new'));
    expect(useFeedbackStore.getState().form.text).toBe(held);
  });

  it('Close feedback asks first; closed, there is no reply area and no Close', async () => {
    await open(thread(12));
    api.closeFeedback.mockResolvedValue(ok(ticket(12, { status: 'closed', closed_at: '2026-12-02T00:00:00Z' })));
    await click(q('feedback-close'));
    expect(api.closeFeedback).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('messages.feedback.thread.closeTitle');
    await click(bodyButton('messages.feedback.thread.closeYes'));
    expect(api.closeFeedback).toHaveBeenCalledWith(12);
    expect(q('feedback-status')?.textContent).toBe('messages.feedback.status.closed');
    expect(q('feedback-close')).toBeNull();
    expect(q('feedback-reply')).toBeNull();
    expect(q('feedback-closed')).toBeTruthy();
  });

  it('a status this app does not know: shown raw, and the conversation is read-only', async () => {
    await open(thread(12, { status: 'escalated' }));
    expect(q('feedback-status')?.textContent).toBe('escalated');
    expect(q('feedback-close')).toBeNull();
    expect(q('feedback-reply')).toBeNull();
    expect(q('feedback-closed')).toBeNull();
  });

  it('screenshots: a thumbnail opens the image; one the server no longer has says so', async () => {
    await open(
      thread(12, {
        messages: [
          message(1, {
            attachments: [
              { id: 'f1', mime_type: 'image/png', url: 'https://files.example/f1?sig=1' },
              { id: 'f2', mime_type: 'image/png', url: null },
            ],
          }),
        ],
      })
    );
    expect(q('feedback-image-gone')?.textContent).toBe('messages.feedback.thread.imageGone');
    const thumb = q('feedback-image')!;
    expect(thumb.getAttribute('aria-label')).toBe('messages.feedback.thread.openImage');
    await click(thumb);
    expect(q('feedback-image-viewer')?.querySelector('img')?.getAttribute('src')).toBe('https://files.example/f1?sig=1');
    await click(q('feedback-image-close'));
    expect(q('feedback-image-viewer')).toBeNull();
  });

  it('an image that fails to load makes the conversation load once more, and only once', async () => {
    await open(thread(12, { messages: [message(1, { attachments: [{ id: 'f1', mime_type: 'image/png', url: 'https://files.example/old' }] })] }));
    api.getFeedback.mockResolvedValue(ok(thread(12, { messages: [message(1, { attachments: [{ id: 'f1', mime_type: 'image/png', url: 'https://files.example/new' }] })] })));
    const fire = async () => {
      act(() => void q('feedback-image')!.querySelector('img')!.dispatchEvent(new Event('error')));
      await settle();
    };
    await fire();
    expect(api.getFeedback).toHaveBeenCalledTimes(2);
    expect(q('feedback-image')?.querySelector('img')?.getAttribute('src')).toBe('https://files.example/new');
    await fire();
    expect(api.getFeedback).toHaveBeenCalledTimes(2);
  });

  it('an image from a load older than the addresses last is loaded again before it is shown', async () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1_000_000);
    await open(thread(12, { messages: [message(1, { attachments: [{ id: 'f1', mime_type: 'image/png', url: 'https://files.example/old' }] })] }));
    api.getFeedback.mockResolvedValue(ok(thread(12, { messages: [message(1, { attachments: [{ id: 'f1', mime_type: 'image/png', url: 'https://files.example/new' }] })] })));
    now.mockReturnValue(1_000_000 + 15 * 60 * 1000);
    await click(q('feedback-image'));
    expect(q('feedback-image-viewer')?.querySelector('img')?.getAttribute('src')).toBe('https://files.example/new');
    now.mockRestore();
  });

  it('is loaded again when the app comes back to the foreground on this screen', async () => {
    await open(thread(12));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await settle();
    expect(api.getFeedback).toHaveBeenCalledTimes(2);
  });

  it('a screenshot picked for a reply and never sent is deleted when the screen is left', async () => {
    await open(thread(12));
    await pick([png()]);
    act(() => root.unmount());
    root = createRoot(container);
    expect(api.deleteScreenshot).toHaveBeenCalledWith('file-1');
  });

  it('no such conversation (not the user\'s, removed, or an address that names none): back to Messages', async () => {
    api.getFeedback.mockResolvedValue(fail(404));
    await render(<FeedbackThreadPage params={{ locale: 'en', id: '99' }} />);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
    router.replace.mockReset();
    api.getFeedback.mockClear();
    await render(<FeedbackThreadPage key="x" params={{ locale: 'en', id: 'abc' }} />);
    expect(router.replace).toHaveBeenCalledWith('/en/messages');
    expect(api.getFeedback).not.toHaveBeenCalled();
  });

  it('a conversation that cannot be read: Try again', async () => {
    api.getFeedback.mockResolvedValueOnce(fail(500)).mockResolvedValueOnce(ok(thread(12)));
    await render(<FeedbackThreadPage params={{ locale: 'en', id: '12' }} />);
    await click(q('feedback-thread-error'));
    expect(all('feedback-message')).toHaveLength(2);
  });
});

describe('copy', () => {
  it('every key these screens use is in every locale', async () => {
    const keys = [
      'new', 'stillNeedHelp', 'faq', 'faqEmpty', 'mine', 'mineEmpty',
      ...['bug', 'suggestion', 'question', 'experience', 'courseAi', 'other'].map((k) => `category.${k}`),
      ...['open', 'inProgress', 'replied', 'closed'].map((k) => `status.${k}`),
      ...['title', 'category', 'related', 'text', 'textPlaceholder', 'counter', 'screenshots', 'addScreenshot', 'removeScreenshot',
        'screenshotHint', 'send', 'discardTitle', 'discardBody', 'discardYes', 'discardNo'].map((k) => `form.${k}`),
      ...['me', 'staff', 'replyPlaceholder', 'close', 'closeTitle', 'closeBody', 'closeYes', 'closeNo', 'closed', 'autoClose',
        'openImage', 'imageGone'].map((k) => `thread.${k}`),
      ...['tooManyOpen', 'dailyLimit', 'attachment', 'closed'].map((k) => `error.${k}`),
    ];
    for (const locale of ['en', 'ru', 'kk', 'uz', 'zh']) {
      const messages = (await import(`@/lib/i18n/${locale}.json`)).default as Record<string, Record<string, unknown>>;
      for (const key of keys) {
        const value = key.split('.').reduce<unknown>((node, k) => (node as Record<string, unknown>)?.[k], messages.messages.feedback);
        expect(typeof value === 'string' && value.length > 0, `${locale} messages.feedback.${key}`).toBe(true);
      }
      expect(messages.common.seeAll, `${locale} common.seeAll`).toBeTruthy();
    }
  });
});
