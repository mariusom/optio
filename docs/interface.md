# Interface conventions

Use [app primitives](../src/components/app) for navigation, grouped lists,
feedback and sheets. They compose project-owned [registry components](../src/components/ui)
built from Effect UI element chains (`h.div.class(...).children(...)`) and,
where it has a stateless view function, [`@effect/ui-kit`](https://ui.effect.website)
(button, input, switch, separator; features use its `Toggle` directly for
pressed buttons). The class strings and anatomy follow shadcn/ui; review local
customizations before changing a registry item. Where they came from is recorded
in [third-party notices](../licenses/copied-source-and-runtime-notices.txt).

- Use semantic colors and Tailwind spacing. Primary controls keep 44px touch
  targets (`h-11`); large buttons use `h-12`. Pages control layout, while shared
  primitives own control padding, radii, typography and sizing.
- Keep the phone-first layout: bottom tabs below 768px, a sidebar above that,
  and a labeled sidebar from 1280px. The phone tab bar is a floating capsule
  inset from the screen edges (iOS 26 placement, without glass refraction);
  the current tab sits in its own inner capsule. The runner's action bar
  floats the same way, with a capsule Record button over a soft fade.
- Live sessions hide phone tabs. Their task list is a right-hand panel: a side
  sheet on phones, a collapsible docked column from 768px. The runner nav bar
  spans the window, and from 1280px the form keeps a matching left gutter
  while the panel is open, so the session stays centred.
- History and Templates are tables built with `dataGrid` (app primitives) on
  the registry `table` builders and TanStack Table core: search, sortable
  column headers (`aria-sort`), optional column filters and a match count.
  The Model owns each grid's state (`historyGrid`, `templatesGrid`); the view
  sends the next state in one `ChangedGrid` Message. Columns marked `from`
  hide on narrow screens, so the first column repeats their summary there;
  its button opens the row and names it by visible text.
- Spacing: pages stack sections with `gap-6`; the first section sits `pt-6`
  below any page header, nav bar or notices (one rule in `index.css`); groups
  use `gap-3`/`gap-4` inside. Tab roots and their headers share
  `contentWidth`: tables use the wide column, forms the readable one.
- Use bottom sheets on phones and centered cards on larger screens, built with
  [sheet.ts](../src/components/app/sheet.ts) (app pages use the
  [web/sheets.ts](../src/web/sheets.ts) wrappers). Each is a keyed native
  `<dialog>` rendered with `.modal(true)` and open while rendered: Effect UI
  shows it with `showModal()` (top layer, inert page), Escape arrives as
  `cancel`, a close the browser forces anyway arrives as `close` (both
  dismiss), and its `ShowSheet` Mount adds focus entry (`[autofocus]`, else
  the first control), Tab wrapping and scroll lock (the delegated `main` scroller
  stops too); unmounting releases them and returns focus to whatever opened
  the first of consecutive sheets. Give each sheet a unique
  `id`; render it once, outside responsive copies. Action sheets list every
  action, destructive ones included, as `sheetAction` rows aligned with the
  title, with Cancel in the footer. Destructive actions require confirmation.
- Keep emphasis quiet: one filled (`default`) button per screen. Alternatives,
  including destructive ones beside it, use `outline` (with `text-destructive`
  when destructive), and a disabled primary turns neutral (`index.css`).
  “Required” is a neutral `statusPill`; colour tones mean a state such as
  recording, editing or default, never a field’s ordinary requirement.
- Label fields, explain disabled primary actions, and use plain terms such as
  “question”, “choices” and “must be answered”. Show short errors; send technical
  details to the console.
- Keep 16px mobile inputs, safe-area padding, delegated scrolling and the
  dynamic-height shell in [index.css](../src/index.css). Preserve visible keyboard
  focus, reduced-motion support and hidden decorative icons.
- Responsive copies need distinct field IDs and radio names. Focus and scroll
  targets must resolve to the visible copy; test both sidebar states. Run DOM
  effects after `Render.afterCommit` (or `afterPaint`), never timers; scripted
  smooth scrolling must fall back to instant under reduced motion. Headings
  focused programmatically hide their outline; they are not in the tab order.
- Pages showing saved data render a `skeletonPage` outline of their content
  until the data is read (`whenLoaded` in `app/view.ts`), never an empty state.
  It appears only after 400 ms (`loading-reveal`), so quick reads show no
  placeholder; its blocks are hidden from screen readers behind one status.
- Charts are plain HTML/CSS. Their marks are decorative (`aria-hidden`); a
  visible list beside them names every value, so meaning never rests on colour.
  Data colours are the only non-semantic colours: the fixed categorical slots
  in `history/timeBreakdownView.ts`, with their own dark-mode steps, assigned
  in order and never cycled (fold extra categories into “Other”). Missing data
  uses a muted neutral. Re-validate any slot change in light and dark mode.
- A template's “Time report” (its action sheet) sums the session-detail
  breakdown over every finished session recorded with it. It is a sheet, open
  while `templateReportFor` is set, fed by the `templateReport` subscription.
- Durations in lists use `formatDurationShort` (seconds under a minute, then
  hours and minutes); detail screens use `formatDurationHms`.
- The runner's primary action has one desktop shortcut, Ctrl/⌘+Enter: Record,
  or Save while editing (`runnerShortcuts` subscription, off while a sheet is
  open or ending). The buttons declare `aria-keyshortcuts`; the visible `kbd`
  hint shows only with a fine pointer from 768px.
- Key rows in lists that insert or reorder items (`row({ key })` or
  `h.keyed`), so focus stays with the same item. Reorder with explicit up/down
  buttons (`reorderButtons` in the template feature): 44px targets, muted so item
  names dominate, disabled at the ends.
- Name tappable rows by their visible text; do not override it with an
  `aria-label` (WCAG 2.5.3), so voice control can say what it sees. Icon-only
  controls beside a row keep their own labels (“Actions for …”, “Move … up”).
- Only one session can be live. Controls that start a session offer to resume
  the live one instead: the Session tab shows “Resume session”, and the template
  action sheet replaces “Start session” with “Resume live session” and says why.

Looks (Classic, Studio, Swiss, Shopfloor, Blueprint) restyle colours,
surfaces and headings through `html[data-look]` in [looks.css](../src/looks.css),
with a light and a dark palette each and system fonts only; layout, sizes and
data stay the same. Swiss is the default look (`defaultLook` in `web/theme.ts`; a saved choice
wins); Classic uses the base tokens in `index.css`.
The static `theme-color` tags in `index.html` and the PWA manifest colours match Swiss. A non-default
accent still replaces a look's primary colour, except in the dark navigation of
Shopfloor and Blueprint. `src/web/looks.test.ts` checks every palette's contrast, including status text on
its own tint (`bg-destructive/10`, `/20` in dark, `bg-primary/12`),
and that each look's primary stays at least 40° of hue away from
`--destructive`: red means danger, never an everyday action. Add new looks there. Browser chrome uses each look's `lookThemeColors` entry.
“Larger controls” (`html[data-control-size="large"]`) scales text to 112.5%,
gives answer choices and primary actions 56px and stacks choices on phones.
Settings uses native-radio segmented controls (`segmentedControl` in app
primitives) for short single choices such as appearance and icon style.

Component style presets are separate from appearance and preserve app-owned
layout and touch sizing. Default/Nova keeps local defaults; other styles use
upstream radii. Their classes live in `src/web/stylePresets.ts`, keyed by
class constant or variant; edit them there and check every preset.
