/**
 * @vitest-environment jsdom
 *
 * KAZI-1618 (kazispace-ui Messages 0.9 › Layout › Look, D63): Messages' tab row takes Exam's switch look in
 * Radio's colours: the page gradient row, a surface track, the selected tab on the accent gradient with white
 * text, the others in Radio's secondary text, the accent focus ring; the unread dot gets a white outline.
 * The title above the row keeps the usual look. The setup is kazi-1617-messages-look.test.tsx's.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getMessagesSummary: vi.fn(),
  getSystemMessages: vi.fn(),
  markSystemMessagesRead: vi.fn(),
  deleteSystemMessage: vi.fn(),
  clearSystemMessages: vi.fn(),
  getFaq: vi.fn(),
  getFeedbackList: vi.fn(),
  getCommunityReminders: vi.fn(),
  getMyGroups: vi.fn(),
  getGroupRequests: vi.fn(),
  getCommunityProfile: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const auth = vi.hoisted(() => ({ ready: true, authenticated: true }));

vi.mock("next-intl", () => ({
  useTranslations:
    (ns: string) => (key: string, values?: Record<string, unknown>) =>
      values
        ? `${ns}.${key}(${Object.values(values).join(",")})`
        : `${ns}.${key}`,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/en/messages",
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    prefetch: _prefetch,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    prefetch?: boolean;
  }) => (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        event.preventDefault();
        (rest as { onClick?: (e: unknown) => void }).onClick?.(event);
      }}
    >
      {children}
    </a>
  ),
}));
vi.mock("@/hooks/use-auth-ready", () => ({ useAuthReady: () => auth }));
vi.mock("@/lib/messages/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/messages/api")>()),
  ...api,
}));

import { MessagesPage } from "@/components/destinations/messages-page";
import { useCommunityStore } from "@/lib/messages/community-store";
import { useFeedbackStore } from "@/lib/messages/feedback-store";
import { useMessagesStore } from "@/lib/messages/store";
import { useUIStore } from "@/lib/store";
import { LIST_GROUP, SECTION_TITLE } from "@/components/messages/list-group";
import type { MessagesSummary, SystemMessage } from "@/types/messages";

const ok = <T,>(data: T) => ({ success: true, data, status: 200 });
const fail = (status: number, errorCode?: string) => ({
  success: false,
  status,
  errorCode,
});
const summary = (
  system = 0,
  feedback = 0,
  community = 0,
  hot = false,
): MessagesSummary => ({
  system: { unread: system },
  feedback: { unread: feedback },
  community: { unread: community, hot_new: hot },
  total_unread: system + feedback + community,
});
const msg = (id: number, over: Partial<SystemMessage> = {}): SystemMessage => ({
  id,
  category: "learning",
  title: `title ${id}`,
  body: `body ${id}`,
  link: null,
  read: false,
  deletable: true,
  created_at: "2026-12-01T08:00:00Z",
  ...over,
});
const page = (items: SystemMessage[], next: number | null = null) =>
  ok({ items, next_before: next });

let container: HTMLDivElement;
let root: Root;
const q = (testId: string) =>
  container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const all = (testId: string) =>
  Array.from(
    container.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
  );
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
  act(() =>
    el!.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    ),
  );
  await settle();
};

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  for (const fn of Object.values(api)) fn.mockReset();
  router.push.mockReset();
  router.replace.mockReset();
  auth.ready = true;
  auth.authenticated = true;
  api.getMessagesSummary.mockResolvedValue(ok(summary()));
  api.getSystemMessages.mockResolvedValue(page([]));
  api.getFaq.mockResolvedValue(ok({ items: [] }));
  api.getFeedbackList.mockResolvedValue(ok({ items: [], next_before: null }));
  api.markSystemMessagesRead.mockResolvedValue({ success: true, status: 204 });
  api.getCommunityReminders.mockResolvedValue(page([]));
  api.getMyGroups.mockResolvedValue(ok({ items: [] }));
  api.getGroupRequests.mockResolvedValue(ok({ items: [] }));
  api.getCommunityProfile.mockResolvedValue({ success: false, status: 500 });
  window.localStorage.clear();
  useMessagesStore.getState().reset();
  useFeedbackStore.getState().reset();
  useCommunityStore.getState().reset();
  useUIStore.setState({ toast: null, isTelegramMiniApp: false });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const classes = (el: Element | null | undefined) =>
  new Set((el?.getAttribute("class") ?? "").split(/\s+/));
const hasAll = (el: Element | null | undefined, wanted: string) => {
  const have = classes(el);
  return wanted.split(/\s+/).every((c) => have.has(c));
};

describe("Messages' tab row in Radio's colours (KAZI-1618)", () => {
  it("the row is the Radio page gradient with a surface track, and no divider below", async () => {
    await render(<MessagesPage locale="en" />);
    const row = q("messages-tab-row");
    expect(
      hasAll(row, "bg-gradient-to-r from-radio-bg-top to-radio-bg-bottom"),
    ).toBe(true);
    expect(
      hasAll(
        container.querySelector('[role="tablist"]'),
        "rounded-full bg-radio-surface p-1",
      ),
    ).toBe(true);
    const header = container.querySelector("header");
    expect(classes(header).has("border-b")).toBe(false);
    // The title keeps the usual look.
    expect(hasAll(header?.querySelector("h1"), "text-workspace-text")).toBe(
      true,
    );
  });

  it("the selected tab is on the accent gradient; the others are Radio secondary text; both 44px", async () => {
    await render(<MessagesPage locale="en" />);
    const system = q("messages-tab-system");
    const feedback = q("messages-tab-feedback");
    expect(system?.getAttribute("aria-selected")).toBe("true");
    expect(
      hasAll(
        system,
        "min-h-11 rounded-full bg-gradient-to-r from-radio-accent-start to-radio-accent-end text-radio-on-accent font-semibold",
      ),
    ).toBe(true);
    expect(
      hasAll(
        feedback,
        "min-h-11 rounded-full text-radio-secondary font-medium",
      ),
    ).toBe(true);
    expect(classes(feedback).has("from-radio-accent-start")).toBe(false);
    // ❌ Former (Messages 0.2 to 0.8): a line under the selected tab.
    expect(classes(system).has("border-b-2")).toBe(false);
    expect(
      hasAll(system, "focus-visible:ring-2 focus-visible:ring-radio-ring"),
    ).toBe(true);
  });

  it("choosing another tab moves the accent to it", async () => {
    await render(<MessagesPage locale="en" />);
    await click(q("messages-tab-community"));
    expect(
      classes(q("messages-tab-community")).has("from-radio-accent-start"),
    ).toBe(true);
    expect(
      classes(q("messages-tab-system")).has("from-radio-accent-start"),
    ).toBe(false);
  });

  it("the unread dot has a white outline, so it shows on the track and on the accent", async () => {
    api.getMessagesSummary.mockResolvedValue(ok(summary(2, 1, 0)));
    await render(<MessagesPage locale="en" />);
    for (const id of ["system", "feedback"]) {
      expect(
        hasAll(
          q(`messages-tab-dot-${id}`),
          "bg-feedback-error ring-2 ring-radio-on-accent",
        ),
      ).toBe(true);
    }
    expect(q("messages-tab-dot-community")).toBeNull();
  });
});
