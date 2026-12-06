# UI interaction design

Keep common actions familiar and direct. A control should let someone perform the task without assembling its implementation details. Preserve Vesper's shared Bricolage Grotesque typography, ember tokens, focus treatment, spacing, and approved motion; simplicity is an interaction requirement as well as a visual one.

Source comments explain behavior, constraints and asset ownership. Do not embed
design-tool names, self-review scores or generation-session stamps in production
components or styles. Keep useful notes about motion, focus and trusted artwork;
removing tool metadata must not change styles, markup, events or animation.

## Selected identity

Use **Vesper** for the product name in UI copy, documentation, issue templates,
GitHub issue text and project display metadata. Do not substitute it for the
transcription verb, third-party model names, executable identifiers or recorded
historical names. See [product naming and compatibility](development.md#product-name-and-compatibility).

**Ember** is the current Vesper identity, finalized by the owner in
[issue #87](https://github.com/rahulsharmavishwakarma/vesper/issues/87).
The in-app lockup pairs the filled ember bird in
[its own SVG](../apps/desktop/src/assets/ember-bird.svg) with a Bricolage
Grotesque 800 wordmark, and every other application string uses the same
Bricolage Grotesque family — body and labels at 400/500, no monospace anywhere. The bird keeps two call dashes and an eye-lid highlight with an idle
chirp/blink motion and a hover tilt, all stilled by Reduce Motion. Native app
icons, the menu-bar template and the README banner still derive from the
Songbird source below until a follow-up requalifies that pipeline.

**A — Songbird** was the owner-selected Vesper identity, approved in
[issue #71](https://github.com/rahulsharmavishwakarma/vesper/issues/71),
until Ember superseded it for in-app UI. Its selection and qualification are
preserved here as history.
The original bird, two call strokes and six individually drawn letter paths live
in [the canonical SVG](../apps/desktop/src/assets/vesper.svg). No logo library,
external font or downloaded artwork supplies this mark. The earlier web
similarity screening was preliminary, not a claim of worldwide exclusivity or
trademark clearance. Selecting the artwork does not select a distribution
license or establish that the Vesper name is legally available.

The repository README uses the Songbird wordmark in a still ember
banner: the Songbird bird/calls recolored ember on near-black, light lettering,
and generous clear space. All six
letters remain visible. The tagline and development status sit outside
the artwork as accessible, reflowing text. Keep this opening brief and direct;
do not add decorative animation, borrowed product artwork, fabricated badges or
claims of a release/license that does not exist. The banner is a derivative,
not a second logo source; see [brand asset generation](development.md#brand-assets).

Keep the product branding platform-neutral: **“Voice to text, on your device.”**
The header describes local models and early development, not a Mac-only identity.
Put current platform requirements in Download, setup and permission guidance;
macOS on Apple silicon remains the supported target today. Platform-neutral
wording does not claim other devices are supported or promise a release date.

README validation on 26 September 2026 used GitHub's document-mode Markdown
renderer and a local browser preview with approximate host typography. The
banner and header fit at 320/375/414/768/1200 px in light and dark surroundings,
with no horizontal overflow or split navigation labels. The original nine
paths match exactly; measured banner contrast is 11.16:1 for the bird and
15.97:1 for the lettering. This is local rendering evidence, not verification
of an unpublished asset on the hosted repository or a screen-reader audit.
Those screenshots precede the platform-neutral wording refinement; the artwork
and layout are unchanged, but the longer tagline was not requalified in them.

`BrandLogo.svelte` renders the Ember lockup at 160 px in the sidebar, 120 px in
the narrow-window header and 224 px in About, scaled by container width and
bounded by the available width. The accent token colours the bird; ink colours
the wordmark, which remains real text. The sidebar's existing button
retains its accessible destination and keyboard behavior; About replays the idle
call motion on opening. The compact capture strip
keeps readable text. The macOS menu bar uses only the still Songbird bird and its two
call strokes, with no wordmark or tile. Its transparent template lets macOS
choose the monochrome tint; the tooltip retains the Vesper name and activity.
Clicking continues to open the same native menu. Native app icons use a still
bird on a near-black rounded tile, generated from the Songbird source
rather than redrawn.

Only About opening triggers a finite, staggered reveal of the two call strokes.
The sidebar, bird body and letters never animate. Motion changes only call
opacity and translation; no pulsing, scale, bouncing, looping or input delay is
introduced. Closing clears the activation, reopening replays it, and OS Reduce
Motion leaves the complete mark visible. See [motion design](motion-design.md#brand-motion)
and [icon generation](development.md#brand-assets) for the implementation contract.

Identity verification on 23 September 2026: 50 Chromium browser regressions and
117 Node helper/tool tests passed, including full-name geometry and compatibility
checks. The logo/About sheet fit at 320/375/414/768/1180/1440 px without horizontal
overflow. Pointer and actual Enter/Escape focus recovery, eight sampled motion
frames, reopen, initial/live Reduce Motion and no preference-toggle replay were
checked. Computed static contrast against sidebar/About surfaces measured
10.44:1 for the bird and 14.95:1 for the wordmark. Frontend lint, type check,
formatting and production build passed.
The macOS arm64 debug bundle built as `Vesper.app`; its plist retained
`com.transcribe.desktop`, and its icon matched the reproducibly generated ICNS
that macOS `iconutil` decoded successfully. These checks did not launch the app,
qualify native Dock appearance, exercise a screen reader, or validate microphone,
inference, release distribution or Windows/Linux behavior.

That identifier describes the 23 September build. The current application uses
`com.vesper.desktop`, with legacy data lookup documented in
[development](development.md#product-name-and-compatibility). The selected
artwork and motion are unchanged by the technical namespace migration.

The identity regression navigates to Settings and activates a visible About
entry, rather than assuming where that entry is rendered. Brand checks therefore
remain independent of sidebar/Settings presentation changes; native calls are
still mocked.

## Before changing a control

For a new or unfamiliar interaction, consult the relevant platform guidance and one or two established applications. Identify what users already know how to do, how many actions the flow needs, how it confirms success, and how it handles failure or cancellation. Record the sources and the chosen adaptation in the GitHub issue. A reference establishes a usable precedent, not this app's runtime capabilities. Use the existing component and service boundaries wherever possible.

Prefer a direct field or action over a builder, nested panel, extra confirmation, or advanced terminology. Add another step only when it helps the person make a necessary decision or recover from a real failure. Existing Save behavior should remain consistent across the screen; do not add a preliminary confirmation just to move a value into the same settings draft.

Main views start with their page heading. Do not add a workspace breadcrumb or a
Local workspace badge: the app has no workspace navigation for those labels to
describe. The existing sidebar selection provides navigation context; operation
feedback and the browser-preview notice retain their own meaningful states.

## Disclosure chevron convention

Every `<details>`/`<summary>` disclosure (recordings, export, learning, diagnostics, and the bordered rows inside `.preference-group`/`.settings-advanced` such as Vocabulary's "How does this work?", "Advanced storage and improvement", "Advanced writing instructions") shares one CSS-drawn chevron built from `details > summary::after` in `apps/desktop/src/app.css`. The bordered variant switches `summary` to a flex row (`display: flex; align-items: center; justify-content: space-between`) so the chevron is meant to be centered as a normal flex child; that rule must also set `position: static` on the chevron, or the `position: absolute` from the plain (unbordered) convention leaks in, pulls the chevron out of flow, and leaves it pinned near the top of the row instead of centered (issue #128). When adding a new disclosure, reuse this convention rather than a new chevron, and verify the chevron is vertically centered in a rendered screenshot, not just by reading the CSS.

When a report-style panel needs optional methodology or caveat prose that most users will not read (for example, how a comparison is computed), nest a second, un-classed `<details>`/`<summary>` inside the panel's own disclosure rather than inlining the prose as visible `<p class="note">` text or inventing a tooltip/popover. `details > summary::after` is a generic descendant selector, so the nested disclosure automatically gets the same chevron with no extra CSS. (The History tab's former "Learning on this device" report used this pattern; it was removed on 28 October 2026 because its numbers meant nothing to users. History now shows only user-facing figures: time saved, time recorded, words and recordings, then active days, speaking pace and words per recording.)

## Settings section navigation

The selected HTML Settings study is integrated into the application: an interior
navigation for **Dictation**, **Writing**, **Vocabulary**, **Projects**,
**Appearance**, **Privacy** and **About** (see [Settings grouping](#settings-grouping)). Selected sections have a tonal background and
no underline; the tint is one shared backing that glides between tabs
([motion](motion-design.md#shared-motion-added-december-2026)). The native application sidebar keeps its existing treatment.
Sections use extra-bold Bricolage headings with natural tracking, a 1.4 line height
and shared description spacing; the main page title stays visually distinct.
At narrow widths the interior navigation becomes a wrapping row of 44 px targets.
At 700 px and narrower the application navigation is a top bar that keeps its
labels on every screen, Settings included; only the 76 px side rail reduces it
to icons. Below 375 px the bar drops the icons and the labels remain.
In the desktop row the tabs are 44 px targets as well; hover shows a neutral
wash, a press a deeper one, and the selected section keeps its tint while
hovered (issue #377, asserted at 360, 414, 700 and 1280 px in both themes in
`settings-layout.spec.mjs`).

Keep the real settings controls and their data ownership. Section changes hide
panels without recreating the application draft or dirty personal preferences.
Dictation owns language, notifications, shortcuts, paste access and speech
hints. Writing owns the writing model, output style and formatting. Vocabulary
owns your words, the learning switches, words Vesper found and remembered
examples. Projects owns project selection, rules and workspaces. Privacy owns
storage and Restore defaults. Application edits
autosave their shared draft across sections about a second after each change;
a transient sidebar pill (Saving… sliding in, tick with save time, sliding
away) confirms each write, and explicit actions such as model downloads flush
pending edits first. In the 76 px Settings icon rail the pill keeps its words
as a small stacked badge (tick, **Saving…** or **Saved**, then the time without
seconds); the full time stays in its status text. Below 700 px, where the
compact header has no footer, the same pill shows as a small toast centred at
the bottom of the window (issue #381, `settings-layout.spec.mjs`). There is no Save or Discard action. Vocabulary saves
through the same mechanism. Restore
defaults is in Privacy's Reset group and still explicitly saves defaults.

Appearance offers Light, Dark and System using the shared semantic tokens.
Light uses white cards over a white canvas with a warm off-white sidebar,
near-black text and hairline control outlines. Reserve the ember accent for primary actions,
selections and status indicators; do not tint all backgrounds or secondary text
orange. Its appearance swatch uses the same canvas token value. Dark pairs a
near-black canvas with ember accents.
Keep primary text and supporting copy at least 4.5:1 against their surfaces,
and active control outlines and focus indicators at least 3:1. Palette revisions
must be inspected across Dictate, History, Models and Settings, including narrow
windows and hover, focus, pressed, selected, disabled and error states.
A press answers with a deeper wash while held on targets that must stay still
(sidebar nav, segmented options, history cards, listbox options); plain buttons
keep the small press scale. Icon-bearing labels stay flex so the glyph centers
with the text. Settings copy must never describe saving as a user action:
writes are automatic, confirmed only by the transient sidebar pill.
The 27 September 2026 light-palette check measured 14.68:1 for body text on
panels, 4.96:1 or higher for supporting text and primary-button labels, 3.07:1
or higher for control outlines on the canvas/panels, and 6.03:1 for focus on the
canvas. The production renderer build and five existing appearance/responsive
browser checks passed, including Settings at 320/360/375/414/768/1280 px. These
are local Chromium checks, not native display or screen-reader qualification.
The Ember v2 palette (October 2026) uses the finalized mock values exactly. It
measures 18.43:1 dark body and 18.87:1 light body text, 6.33:1 dark and
5.49:1 light supporting text, 6.88:1 dark and 3.81:1 light primary-button
labels, 3.32:1 dark and 3.58:1 light control outlines, and 7.00:1 dark and
3.57:1 light focus. Only light primary-button labels sit under the 4.5:1
bar; that matches the owner-finalized mock, so that pair is a known,
accepted limitation. Accent text stays on large, bold or non-text roles,
and focus/outline indicators clear 3:1. Small ember text (status such as
**Ready to listen**, counts, the selected range and filter chips, **Reviewed**,
model creator labels and inline links) uses `--color-accent-text` instead of
`--color-accent`: the accent itself in Dark (6.13:1 or better on every dark
surface) and the darker ember `#bc3e13` in Light (5.47:1 on white, 4.81:1 on
the ember tint), where the accent measures 3.81:1 (issue #376). Fills,
selection washes, icons and the chart keep `--color-accent`. History filter
counts render at full strength rather than at 80% opacity, which diluted them
below 4.5:1. `contrast.spec.mjs` sweeps Dictate, History, Models and every
Settings section in Light and fails on any small ember text under 4.5:1,
opacity included.
Selection applies immediately, defaults to the existing Dark appearance and is
stored under `vesper-appearance-v1` in the browser/webview's local storage,
separately from native inference settings. Other windows on the same origin sync
through storage events; System follows subsequent OS theme changes. A failed
storage write shows an error without changing the current choice. Clearing local
storage restores Dark. Reduce Motion follows the OS; this screen reports its
state rather than pretending to add a separate override. Floating capture options
remain normal application preferences and autosave like everything else.

About renders actual app metadata inline and shares its content and clipboard
recovery with the native About sheet. Neither surface exposes simulated updates.
The HTML study remains a review artifact for the other screens; their layouts
have not been integrated by this Settings change. `settings-layout.spec.mjs`
covers section drafts, separate saves, appearance persistence/system/error states
and all seven sections in both themes at desktop and narrow widths.

On Models, keep selected model names and file actions in their existing model
cards. Local engine shows resources, readiness and operation details without
repeating both selected models. Do not add a separate batch-verification card;
automatic integrity checks and each model's Download/Verify files action own that
flow. Keep these removals independent of changes to page width or card layout.

### Settings grouping

Settings has one tab per task, never a tab that mixes topics: **Dictation**
(language, notifications, shortcuts, after-dictation paste, speech hints),
**Writing** (writing model, output style, formatting),
**Vocabulary** (words, how Vesper learns them, words found, examples),
**Projects** (project selection, app rules, workspaces), **Appearance**,
**Privacy** (storage, reset) and **About**. This follows macOS System Settings:
each tab is a heading and one line of description, then groups; a group is a
small muted label above one rounded box (`.settings-group` > `h3` +
`.group-box`) whose rows are separated by hairlines. Do not nest another card
inside a group box, and do not put a section's controls in a big outer card.
Every row uses one pattern: label and its one-line help on the left, the
control on the right (switch, menu, shortcut field or text field, all 44 px and
13 px text); a label without help is centred on its control. Buttons inside a
box are compact 13 px text buttons whose last one ends on the same edge as the
switches; they keep the 44 px height of the other row controls, so the target
is never smaller than the text suggests. An inline text link inside a note
(such as **Adjust writing preferences** in Models) keeps its line height and
gets a transparent band above and below that makes its pointer target 44 px
(issue #382). A disclosure or status (such as paste access) inside a box is a plain
row with a small icon, never a box in a box. About is the one tab that keeps a
single card around its content. Settings does not repeat
the configured model names; Models owns them.
A control that reads or controls other apps belongs with the feature it serves
(Vocabulary → Learning), not with detection. In phone-sized windows the tab
description is hidden so the first controls stay in view.

### Option text

A setting's label says what it does; help text under it is at most one short
line, and is left out when the label is enough. Examples beat explanations
(`“two thousand dollars” → $2,000`). Opt-ins that read other apps keep one line
saying what is read and that nothing is saved. Details belong in the user
guide, not the screen. Short related fields share one row (Projects: project
selection and the project override). Lists of items, such as workspaces, are
compact rows: name and details on the left, quiet text actions on the right,
not one card per item. A destructive row action is in the danger colour, ends
in an ellipsis, sits apart from its neighbours and asks first in the row itself,
like Merge…: workspace **Remove…** shows "Remove _name_? It leaves this list and
is never detected again." with **Remove** and **Cancel**. Focus starts on Cancel
and Escape returns to the trigger (`Workspaces.svelte`, `projects.spec.mjs`). Do not ask people to pick folders for Vesper to read.

## Statistic tiles

A large statistic shows its number at full size and its unit small and muted,
with no space before the unit: **2h 50min**, **39s**, **4 of 7**. A full-size
unit such as "2 h 50 min" crowds the tile and makes the neighbouring tiles look
misaligned. Smaller readouts, such as the chart tooltip, keep plain text
("2 h 50 min saved").

## Small windows

The main window supports 360 × 480 logical pixels. At widths up to 700 px,
navigation becomes a compact header: reduce its surrounding space and wordmark
size while retaining 44 px button targets. Keep the same page order and cards.
Use tighter heading/card spacing and put the saved model labels beside their
full names on Dictate, History and Models. Names wrap within the available width;
do not hide either model or truncate it to make the window fit.

At the minimum window size, the first Settings control should be fully visible
without scrolling past a model summary. The rest of each page uses
normal vertical scrolling. About is reached from its Settings section. Resizing must preserve
unsaved values; open dropdowns close on resize and can reopen within the new
viewport. Dialogs remain height-constrained and scroll internally as needed.

Check short heights as well as narrow widths, including both sides of the
700 px sidebar breakpoint. `tests/responsive.spec.mjs` uses synthetic data to
exercise the minimum window, long model names, navigation, expanded History,
save reachability, dropdowns, dialog bounds and draft preservation on resize.

## Shortcut recording

Settings → Dictation has one shortcut field for each action. Click the field (or focus it and activate it with Enter/Space), press the desired combination; it autosaves. The field displays the captured combination with platform-appropriate modifier names. A valid capture changes only the draft. Escape restores the values present when editing began; Tab, clicking away, or switching windows stops recording keys and keeps a valid draft, which autosaves. Restore defaults remains the existing settings action.

The recorder provides a preparing state before native capture is ready, inline unsupported/duplicate feedback, visible keyboard focus, and disabled behavior during an operation. Modifier selection buttons, key dropdowns, the Customize panel, and the extra Use shortcut step are not part of this flow. A shortcut recorder must not start the action it is configuring: the existing native callback routes already-registered combinations to the active main-window editor, while browser key events capture other supported combinations. Editing is session-scoped and stops on blur/close; late callbacks cannot change another field. No additional global keyboard hook is introduced.

The field shows one line of supporting text. Normally it is the help sentence; while recording it is the prompt ("Press a key combination. Esc to cancel."), and on an unsupported or duplicate combination it is the reason, with a warning icon, at the 13.5 px note size. That line replaces the help sentence instead of stacking under it, so the reason sits beside the field on a desktop-width row and directly under it in a narrow window. The help stays in the DOM, hidden, so the field's `aria-describedby` (help, then status) is unchanged, and the status line is always present as the polite live region (`ShortcutSetting.svelte`, issue #380, asserted in `tests/recovery.mjs`).

The current binding contract is modifier + supported physical key, as described in [development.md](development.md#separate-hold-and-toggle-shortcuts). Other products' Fn, modifier-only, multi-step, or character-layout support does not imply those capabilities exist here. Native registration remains authoritative for errors it can detect; this UI does not claim to enumerate all other applications' shortcuts.

### Official interaction references

- [Apple: customise keyboard shortcuts](https://support.apple.com/en-gb/guide/mac-help/mchlp2262/mac) edits the existing shortcut by activating its field and pressing the replacement combination. Its guidance also covers conflicts and restoring defaults.
- [Raycast: Command Aliases & Hotkeys](https://manual.raycast.com/command-aliases-and-hotkeys) uses a shortcut recorder with immediate key display and conflict feedback. Vesper likewise saves automatically after capture, with the sidebar pill confirming each write.
- [VS Code: keyboard shortcuts](https://code.visualstudio.com/docs/configure/keybindings) documents pressing the intended combination to define a binding and inspecting conflicting assignments.

These are interaction precedents, not evidence that Vesper implements the products' native key-capture internals or their full key support.

## About and updates studies

Three layouts (A01 Quiet settings, A02 Split view and A03 About sheet) were
compared as local HTML studies. They live in the ignored `docs/design/` directory,
like the repository's other exploratory studies, and are not published.
Settings → About shows the logo, the installed version and one update pill in the
content panel (no tagline, platform, build type or copy button; this is a
macOS-only app, issue #181). Native About menu entries open the
**A03 About sheet**, reusing the same content. Both preserve shared controls and
error recovery. Metadata comes from `get_app_info` independently of model/settings
readiness. A release build is not labeled as a verified stable release channel.

Keep normal-state action wording out of the visible layout: the update state and
its next action live in one pill, not a headline plus a button.

Keep About outside the main application sidebar and editable forms. Its Settings
section preserves unsaved drafts; native About remains available when settings
cannot load and restores keyboard focus when closed. This follows
[Raycast's About placement within Settings](https://manual.raycast.com/settings)
and [VS Code's native About entry](https://code.visualstudio.com/docs/supporting/faq).

The samples use illustrative release data and simulated operations. The real
sheet reports that automatic updates are unavailable and provides no simulated
download controls. Update controls depend on qualified distribution. Installation must wait for
active work to finish, and dismissal must not imply native download cancellation.
Keep technical signing/feed details out of the ordinary user flow. The proposed
interaction and implementation limits are tracked in issues
[#66](https://github.com/rahulsharmavishwakarma/vesper/issues/66) and
[#65](https://github.com/rahulsharmavishwakarma/vesper/issues/65).

The update pill (`AboutSheet.svelte`, issue #181) is one control for status and
action, using only `Icon.svelte` glyphs and the app's motion tokens. Its states:
`refresh` turning while checking; `check` with a one-time ring flash when current,
swapping on hover to `refresh` and **Check now**; `download` on the accent
**Install x.y.z**; the new `downloading` glyph (the arrow drops into a fixed
tray) with a GPU-scaled progress fill, a soft leading edge and a fixed-width
percentage so the pill never changes size mid-download; `refresh` on the accent
**Restart to update**; `warning` on a danger-tinted **Couldn't check** (or
**Download/Install/Restart failed**) that swaps to **Retry** on hover; and a
static **Updates unavailable** when the build has no updater. A hover swap only
arms after the pointer leaves, so a result that lands under a resting pointer
stays readable instead of reverting to its action. Reduced motion removes the
spin, arrow loop, flash and fills but keeps every label and state.

The earlier manual-download link was removed: it was the only unstyled `<a>`
(raw browser blue and underline) and the in-app updater is the supported path.
Three switch rows sit under the version, each with its `Icon.svelte` glyph (`refresh`,
`download`, `spark`) and the switch on the right using the shared switch skin:
**Check for updates automatically** (default on), **Download and install
automatically** (default off, disabled and dimmed while checking is off) and
**Include beta and pre-release builds** (default off, with a one-line `.note`
beneath it saying that off shows only the latest stable release, on also offers
release candidates that may be less stable; issue #277). They are hidden when the
build has no updater, and the third is also hidden on nightly builds, which follow
their own feed. Installing automatically never restarts the app and reuses
`downloadAndInstall`'s signature check and wait for active work (issue #195).
With checking off, the idle pill becomes a manual **Check for updates** action.

While an update is offered (available, downloading or ready), **What's new in
x.y.z** sits between the update row and the switches, so the notes stay next to
the Install pill they describe. It lists the changelog section by kind: a 14 px
heading, 12 px muted kind labels (Added, Changed, Fixed) and 13 px muted bullets
with accent markers, capped at 68 characters a line. The notes sit in an inset
panel (background colour, hairline border, medium radius) of fixed height,
`clamp(160px, 34vh, 300px)`, that scrolls, so a long release never pushes the
switches down. The panel is a labelled region with `tabindex="0"`, so the
keyboard can focus and scroll it, and Markdown is never shown raw.
`releaseNotes.ts` turns the feed text into plain grouped items and drops GitHub's
generated credits, comments and compare link. The pattern follows
[Sparkle's release notes](https://sparkle-project.org/documentation/publishing/#release-notes)
(notes beside the install action, in a fixed scrolling view) and
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) (changes grouped by
kind, written for people rather than a commit list).

## First-run setup

The one-time setup (issue #270; design study in `docs/design/first-run/`) is
`FirstRun.svelte`, shown by `App.svelte` above the app while the profile's
first-run state is pending (`FIRST_RUN_ENABLED` in `lib/firstRun.ts`). Previews
and tests open it with `?first-run`.

- **Welcome** uses the whole window with one focal point: the bird, "Welcome
  to Vesper", one line and one Get started button. Its single signature motion
  is a thin voice line that speaks while the words come into focus beneath it,
  then gathers into the centre and becomes the bird, which chirps once.
  Afterwards only the blink remains. The words do not wait for the bird: the
  heading is readable by about 0.5 s and Get started by about 1 s (measured
  467 ms and 633 ms in Chromium), so the first window is never blank (issue
  #378, timed per frame in `first-run.spec.mjs`). Each word group comes in
  over 0.6 s from a 6 px blur, staggered 90 ms.
- **Leaving Welcome** places step 2 underneath at once and crossfades Welcome
  away above it, so there is no blank frame. The bird is the one shared
  element: it flies a sampled arc with one ease-in-out into the sidebar logo,
  measured where the logo rests rather than mid-slide. The rail slides in as
  one piece and the content fades in as one.
- **Steps** keep the setup rail (completed steps are buttons for going back;
  later steps are not interactive), **Back** from Voice onward and one
  Continue per step. Going back to Welcome, from Back or the rail, shows the
  composed Welcome screen again (a short fade, no replayed intro); there is no
  empty step 1. There is no Skip. Progress is saved after every step so a quit
  resumes where it stopped.
  In windows up to 760 px wide the rail becomes one row above the content (the
  logo, then the seven step dots); it and the content shrink to the 360 px
  minimum window, and the dots wrap rather than run past the edge, so no step
  is clipped (issue #375, asserted at 360, 375 and 414 px for every step in
  `first-run.spec.mjs`).
  While setup is open the app behind it is `inert` and clipped to the window,
  so Tab stays inside setup and the window has no page scroll; both end with
  **Start dictating**.
- **Voice** uses the app's shared controls: the language and microphone
  fields are the same `Select` as Dictate, and the meter is the recording
  waveform (`AudioIndicator`, full reed shape and pitch spacing). The language
  list is every explicit language at least one setup speech model declares in
  `models/languages.json`; automatic detection stays in Dictate and Settings.
  Choosing a language the current speech model cannot hear also selects the
  recommended model for it, so saved settings stay valid, and the hint names
  that model. The microphone prompt appears only from **Allow microphone**; a
  denial names the exact System Settings path and is noticed as soon as access
  is turned on. About 0.6 s of clear input confirms "Heard you", and Continue
  waits for it.
- **Models** shows this Mac as three tiles (chip, memory, free space with a
  bar for this download) that rise in once while the numbers count up. Below,
  the recommended speech model and, under **Tidy my text**, the writing model
  are the app's identity `Select`, the same picker as the Models page. Each
  opens filtered to the language chosen on Voice, best first. Under the
  speech model, accuracy, speed and memory crossfade when the choice changes,
  with one evidence line naming where each number comes from.
- **Picker results** (setup and the Models page, `recommendations.ts`): each
  speech row carries three ring gauges before its download icon: accuracy in
  the chosen language (target), time to write a recording (CPU) and memory
  against this Mac's RAM (amber above a quarter, red above half). Writer rows
  carry instruction following (shield) and a multilingual score (globe).
  Rings draw in when the list opens; a dashed empty ring means no figure
  exists. The row's description starts with a tag such as _Best for English_,
  _Passed Vesper's test_, _Not tested by Vesper · published result_,
  _Failed Vesper's test · 25 of 100 recordings failed_ or _Doesn't support
  Hindi_. Accuracy rings use Vesper's measurement when one exists. Setup locks rows that cannot run here; the Models
  page keeps them selectable so a language can be repaired after a switch.
  Free space must cover the download plus a quarter, and being offline blocks
  the download, each with its reason in the footer. **Download and set up**
  saves the choice, starts the download in the background and moves on; a chip
  at the bottom of the rail shows progress, then **Models ready**, or **Download
  stopped** with **Try again**.
- **Access** shows the microphone and Accessibility. **Open System Settings**
  asks macOS and opens the Accessibility pane, then notices the moment access
  is granted (a second request finishes event posting or clipboard access when
  only those are missing). Granting access turns on typing into apps. After
  eight seconds of waiting it offers **Restart Vesper** (setup resumes here) and
  **Keep text in Vesper**, an explicit outcome that keeps words in the app,
  ready to copy, so nobody is trapped.
- **Shortcut** reuses the Settings recorder for Hold to talk and Press to
  toggle: activate the field, press the keys, Escape cancels.
- **Your words** previews one sample sentence as said and as written. **As I
  said it** and **Polished** are the Formatting-only and fuller cleanup
  presets; with Tidy my text off they are disabled with the reason. Words added
  here are saved to Your vocabulary as words you added. Changing the style
  re-writes the sentence with a soft blur while the bird tilts and chirps;
  adding a word sends it as a chip into its place in the sentence, where the
  bird chirps. Automatic learning is explained, not switched (it is always on).
- **Try it** is locked behind live progress until the models are installed;
  after a restart it checks what is installed and resumes the download. It
  reuses the Dictate recorder's shared classes: the large status heading
  (Ready to try, Listening…, Writing it down…, It works), the **Record**
  button with its ember ring, and the timer above the centred recording
  waveform, with one short hint ("Click to start and stop, or hold to talk")
  that hides while recording; the shortcut is named once, under the card. A
  click starts recording and a second click (**Stop and
  transcribe**) finishes it; holding the button for more than 350 ms works as
  push-to-talk (**Release to finish**). Like Dictate, the step follows the
  recorder status and `transcription-partial` events, so live words stream
  into the practice box itself while speaking (confirmed words in ink, the
  unconfirmed tail in grey, a blinking caret) and become the editable final
  text on stop. Drafts are painted at most once per frame, newest first;
  words that stay the same keep their element (`liveWords.ts` keys them by
  position and text), so only new or revised words ease in and a grey word
  turning final fades to ink, and a capture started with the
  global shortcut shows the same states (its result lands in the box by paste
  or from the latest result). Recording goes through the normal pipeline, and
  **Finish** waits for words to appear.
- **Welcome's bird** calls like the app logo: its two beak dashes pulse every
  2.6 s, the second trailing by 0.35 s, the eye blinks every 4.2 s, and a chirp
  (on its own call, hover or click) plays a stronger burst on top. The flying
  bird keeps the same pulse on its way to the sidebar.
- **Welcome's background** is a fine dot field in the accent colour. Each call
  of the bird (about every five seconds, and on hover or click) sends a soft
  ripple out from its beak; dots near the pointer brighten and drift aside,
  easing after the cursor. Only the bird's body stays clear, so dots never show
  through its eye or wing; there is no glow behind the bird, and hovering it
  shows no button fill.
- **Reduced motion** shows Welcome at once and changes step without the flight.

## Busy and locked controls

The backend runs one operation at a time, so a model download holds the same slot
as recording and transcription, but it does not touch recordings, transcripts or
ordinary settings. The interface keeps the two apart. `TranscriptionPanel`
reports `working` (recording, transcription, removal) and `downloading`
separately: `App.svelte` disables the settings form and History only for
`working`. A download locks only its own model's choices (issue #313):
`asrChoicesLocked` and `writerChoicesLocked` follow the role of the running or
requested download (`downloads.installingKey`, `downloadRequestRole`), so the
writer picker stays usable while the speech model downloads, and the reverse.
The device, removal, Restore defaults and the download/verify buttons stay
locked for any download, and an unknown target (download-all, automatic audio
packages) locks both pickers. A locked control carries a visible reason (for
example, "The speech model and processing device unlock when this download
finishes").
Recording and transcription still wait for a download. The backend mirrors the
split: `save_settings` and `retry_global_shortcut` accept a running download, and
`save_settings` rejects only changes that `AppConfig::conflicts_with_download`
reports for the running download's model (`Runtime::downloading_model`): that
model's own choice (speech model or profile; writer, profile or resolved writer
precision), the processing device or the audio frontend. Running downloads
alongside recording is a separate proposal (#314). Do not gate a control on the combined busy flag unless it truly
conflicts with the running operation (issue #273).

## Status during checks, loading and running work

- **Model rows keep their status during a re-check.** `refreshResources()`
  re-reads the whole catalog after every download, verify or removal and at
  startup. While it runs, a row with a known catalog entry keeps its last
  status (stale while revalidating). Only a row with nothing known yet says
  **Checking files…**, and the row being installed shows its own progress
  (`ModelDownload.svelte`, `downloadOptionStatus`).
- **Brief loading states do not flash.** Start-up and refresh texts, such as
  "Loading your settings…", "Loading preferences…" and "Checking your
  microphone…", appear only after they have lasted 300 ms (`Settled` in
  `settled.svelte.ts`). Until then the normal layout stays in place, with
  its controls disabled as before.
- **The sidebar names running work from any page** (`sidebarActivity.ts`):
  - It shows a model download or verify with the model's name, percent and
    a thin bar, then recording, transcription, polishing or removal. A
    recording uses a red dot.
  - When nothing in the foreground runs, it shows the background
    language-pack download from the Neural Engine work as **Preparing other
    languages · N%**. It reads `RuntimeStatus.backgroundDownload` when that
    field exists.
  - It is a button that opens Models or Dictate.
  - In the Settings icon rail it is a dot over a 24 px bar; its full text is
    the accessible name and tooltip.
  - Reduced motion stops the pulse and the bar transition. (Issue #307.)

- **Saving and downloads never push the page around** (28 October 2026):
  - Settings autosave reports only in the sidebar status pill. The inline
    "Saving…" notes in the Settings form and the personal-preferences panel were removed, and the empty
    notice box no longer appears during a save; it shows only for errors,
    validation messages and action feedback.
  - A model download shows its progress, **Cancel download** and the lock
    note inside that model's card, and its result message there too. The
    shared area above the cards keeps progress only for downloads without a
    card, such as automatic audio setup.
  - Content below an expanding card still moves; content above it never does.
  - Autosave never disables controls or blinks them: Writing saves in the
    background, and an edit made while a save runs is kept and saved next
    instead of being replaced by the stored copy (the Settings form and the
    personal-preferences panel).
  - The sidebar shows saving only in its status pill; the accent dot on the
    Models and Settings icons was removed.
  - Tests: `settings-layout.spec.mjs` and `downloads.spec.mjs` assert the
    options do not move.

- **An empty result is said once.** When a History search, filter or day
  matches nothing, only the **No matching recordings** panel with **Clear
  filters** is visible. The result-count line stays in the page as the
  visually hidden live region, so a screen reader still hears "0 recordings
  found"; it shows again with the first result (`DatasetPanel.svelte`,
  issue #383, `responsive.spec.mjs`).

## Verification

Exercise the whole task with pointer and keyboard input: initial value, entering edit mode, valid and invalid input, cancellation, focus movement, saving, failure/retry, and reloading. Include slow asynchronous setup and navigation while work is pending. Check narrow and desktop layouts using the rendered component; do not rely solely on a screenshot or a synthetic event pass. Reduced motion must preserve the same state and feedback. Keep real OS shortcut and permission qualification separate from browser mocks.
