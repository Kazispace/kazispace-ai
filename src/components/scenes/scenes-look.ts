/**
 * Test helper for KAZI-1538 (kazispace-ui Scenario English 0.2 — Look, D52): every Scenes screen in Radio's dark
 * look. Returns the class names under `root` that belong to the app's light look, or to red (nothing in Scenes is
 * red but the recording microphone), so a test can expect none.
 */
const LIGHT = /(^|\s)(bg-gray-bg|bg-white|bg-primary|text-primary|[a-z:-]*workspace-[a-z-]+|[a-z:-]*red-\d+)(\s|$)/;

export function lightLookClasses(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .map((el) => el.getAttribute('class') ?? '')
    .filter((c) => LIGHT.test(c));
}
