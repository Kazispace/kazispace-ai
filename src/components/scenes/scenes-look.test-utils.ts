/**
 * Test-only helper (nothing in the app imports it) for KAZI-1538 (kazispace-ui Scenario English 0.2 — Look, D52): every Scenes screen in Radio's dark
 * look. Returns the class names under `root` that belong to the app's light look, or to red (nothing in Scenes is
 * red but the recording microphone), so a test can expect none.
 */
// #334 R1: also the shadcn variant classes the light look brings in (accent hover colours, the white ring offset),
// which a className passed to <Button> does not replace unless it names the same utility.
const LIGHT =
  /(^|\s)(bg-gray-bg|bg-white|bg-primary|text-primary|[a-z:-]*workspace-[a-z-]+|[a-z:-]*red-\d+|[a-z:-]*accent-foreground|[a-z:-]*bg-accent|[a-z:-]*ring-offset-background)(\s|$)/;

export function lightLookClasses(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .map((el) => el.getAttribute('class') ?? '')
    .filter((c) => LIGHT.test(c));
}
