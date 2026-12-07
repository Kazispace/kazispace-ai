/**
 * The look Messages shares with Me and the rest of the app (kazispace-ui List row and Section header). Rows sit
 * in a group: a surface with radius `radius.lg`, a 1px border and 1px lines between rows; a section's title is
 * text style `label` in `color.text.secondary`, as on Me.
 *
 * ❌ Former (Messages 0.2 to 0.7 on web): rows were drawn straight on the page background with only lines between
 * them, and section titles were in the primary text colour, so Messages looked unlike Me and the rest of the app.
 */

/** A group of rows: put on the `<ul>` (or the element holding the rows). */
export const LIST_GROUP = 'divide-y divide-workspace-border rounded-lg border border-workspace-border bg-workspace-panel shadow-sm';

/**
 * The first and last row follow the group's rounded corners, so the hover colour does not show square corners.
 * The group is not `overflow-hidden`: a row's menu (System's More) opens below its row and must not be cut off.
 */
export const ROW_EDGES = '[li:first-child>&]:rounded-t-lg [li:last-child>&]:rounded-b-lg';

/** A tappable row in a group: at least 56px, 16px either side, 12px between parts. */
export const LIST_ROW = `flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-workspace-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${ROW_EDGES}`;

/** A row that is not tappable (a waiting request, a setting with its own switch). */
export const STATIC_ROW = 'flex min-h-14 items-center gap-3 px-4 py-3';

/** A section's title, as on Me. */
export const SECTION_TITLE = 'text-sm font-semibold uppercase tracking-wide text-workspace-secondary';
