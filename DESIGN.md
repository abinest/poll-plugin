---
name: Poll Plugin
description: A poll card that guests in a chat message, drawn as a wall of dots in the host panel's own Naive UI tokens.
colors:
  accent: "var(--primary-color)"
  text-secondary: "var(--text-color-2)"
  text-tertiary: "var(--text-color-3)"
  divider: "var(--divider-color)"
typography:
  question:
    fontFamily: "inherit"
    fontSize: "var(--font-size-large, 16px)"
    fontWeight: 600
    lineHeight: 1.35
  meta:
    fontFamily: "inherit"
    fontSize: "var(--font-size-small, 13px)"
    fontWeight: 400
  count:
    fontFamily: "inherit"
    fontSize: "inherit"
    fontWeight: 400
    fontFeature: "tnum"
  dot-tail:
    fontFamily: "inherit"
    fontSize: "var(--font-size-mini, 12px)"
    fontWeight: 400
    lineHeight: "10px"
    fontFeature: "tnum"
rounded:
  card: "8px"
  dot: "50%"
spacing:
  dot-gap: "4px"
  card-stack: "8px"
  option-inner: "6px"
  option-y: "8px"
  row-gap: "12px"
  action-gap: "16px"
  card-x: "14px"
  card-y: "12px"
  dot-indent: "26px"
components:
  poll-card:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.card}"
    padding: "12px 14px"
    width: "100%"
  poll-dot:
    backgroundColor: "{colors.text-tertiary}"
    rounded: "{rounded.dot}"
    size: "10px"
  poll-dot-mine:
    backgroundColor: "{colors.accent}"
    rounded: "{rounded.dot}"
    size: "10px"
  poll-count-changed:
    textColor: "{colors.accent}"
    typography: "{typography.count}"
---

# Design System: Poll Plugin

## Overview

**Creative North Star: "The Dot Vote Wall"**

A poll is a wall everyone has just stuck dots on. Each vote is one round dot under its option, so the answer is read by looking rather than by calculating. The card refuses the progress-bar-per-option template and the result is a row of identical marks, not a percentage.

The system has no palette of its own. The card is a guest in a chat message and inherits the host panel's Naive UI theme, locale and light/dark mode through NElement CSS variables. Every colour is a host token; none is a hex. The accent appears only on the viewer's own dot, on a count that just moved, and on the primary Vote button, so a single glance shows what is yours and what is live.

The finish is flat and quiet: a hairline border, hairline dividers between options, one dot size, tabular numerals. No shadows, no gradients, no fills behind rows.

**Key Characteristics:**
- Host tokens only, resolved at runtime; light and dark come free.
- One mark: a 10px round dot, grey for others, accent for the viewer.
- Counts are tabular and right-aligned; the dots carry the shape of the result.
- Hidden or locked results draw a plain note and no dots, so nothing false is shown.
- One motion: a dot scales in, and a moved count holds the accent for 2.5 seconds.

## Colors

A host-inherited palette: neutral surface, one live accent, tonal greys for everything else.

### Primary
- **Host Accent** (`var(--primary-color)`): the viewer's own dot, a count that just changed (weight 600 while held), and the primary Vote button. Never used for other voters' dots or for decoration.

### Neutral
- **Host Secondary Text** (`var(--text-color-2)`): option labels when the control is disabled (closed or locked polls stay readable) and resting counts.
- **Host Tertiary Text** (`var(--text-color-3)`): other voters' dots and the "+n" tail.
- **Host Divider** (`var(--divider-color)`): the card border and the line between option rows.
- The card surface is transparent; the message column behind it supplies the background.

### Named Rules
**The Host Token Rule.** No colour value is written in the plugin. If a role needs a colour, it takes a host variable, so the card follows the panel into every theme.

**The Accent Means Mine Rule.** The accent marks the viewer's own vote or a live change. Other voters are always the tertiary grey.

## Typography

**Font:** inherited from the host panel (no family is set by the plugin).

**Character:** plain and compact, the voice of the surrounding chat. Weight and size do the ranking; numerals are tabular so counts do not jitter as they change.

### Hierarchy
- **Question** (600, `--font-size-large` / 16px, 1.35): the poll question, wraps anywhere.
- **Body** (400, host default): option labels beside their control.
- **Meta** (400, `--font-size-small` / 13px, tabular): the settings summary joined by " · ", hidden-results notes, voter count and close time.
- **Count** (400, inherited size, tabular, right-aligned in a 2ch minimum): per-option vote count; 600 and accent while it has just changed.
- **Dot tail** (400, `--font-size-mini` / 12px, tabular): the "+n" after a capped row of dots.

### Named Rules
**The Tabular Rule.** Every number the card shows, counts, voter total and dates, uses tabular numerals.

## Layout

A single column inside the message: 260px minimum, 420px maximum, full width between. Vertical stack with an 8px gap: head (question left, Closed tag right), meta line, option list, optional note, actions, footer.

Each option is a row with 8px vertical padding and a 6px gap between its control line and its dot row. The control line puts the radio or checkbox with label on the left (flex, can shrink) and the count on the right, 12px apart. The dot row sits beneath, indented 26px so dots align under the label text rather than the control. Rows are separated by a 1px divider, none above the first.

Dots wrap in a row with a 4px gap, capped at 20 per option with a "+n" tail. The viewer's dot always leads. Actions and the footer wrap with a 16px gap; Close is pushed to the far end of the actions line.

Padding is 12px vertical, 14px horizontal. No breakpoints: the card adapts by wrapping within its width.

## Elevation & Depth

Flat. Depth is conveyed by a 1px host-divider border and 1px dividers between rows, never by shadow. The card does not lift on hover; the only hover cue is the pointer cursor on an option row that can still be voted on.

## Shapes

The card has gently curved corners (8px). Dots are perfect circles (50%) at a single 10px size; there is no second dot size. Structure is hairlines, not filled shapes. The Closed tag is a small round host NTag.

## Components

### Poll Card
Transparent, 1px host-divider border, 8px radius, 12px by 14px padding. Holds the whole poll; it is the only container.

### Option Row
- **Control:** a host radio (single choice) or checkbox (multiple choice) with the label; disabled labels keep the secondary text colour so closed results stay readable.
- **Interaction:** the whole row, dots included, is the click target while the poll is open and unlocked; real controls and buttons handle their own clicks.
- **Count:** right-aligned tabular number. On visible polls with votes it becomes a text button with a dotted underline that opens the voter popover; otherwise it is plain secondary text.

### Vote Dot
- **Shape:** 10px circle.
- **Colour:** tertiary grey for others; host accent for the viewer's own, placed first.
- **Motion:** each new dot enters in 240ms with `cubic-bezier(0.16, 1, 0.3, 1)`, from opacity 0 and scale 0.4. Under `prefers-reduced-motion: reduce` the entry transition and the count colour transition are removed.
- **Aria:** the dot row is `aria-hidden`; the count and its accessible name carry the data.

### Count Change Hold
A count moved by live data turns accent at weight 600 and eases back over 400ms after a 2.5 second hold, so a change is noticed rather than missed.

### Actions
Small host buttons: primary Vote (multiple choice, enabled only when the draft differs), text Retract (single choice, when changes are allowed), text error Close (creator only, far end).

## Do's and Don'ts

### Do:
- **Do** take every colour from a host variable (`--primary-color`, `--text-color-2`, `--text-color-3`, `--divider-color`).
- **Do** show one dot per vote at 10px with a 4px gap, viewer's dot first in the accent, capped at 20 with a "+n" tail.
- **Do** draw a plain note and no dots when results are hidden, so nothing false is shown.
- **Do** use tabular numerals for every number and keep counts right-aligned.
- **Do** carry any motion with a `prefers-reduced-motion: reduce` fallback that removes the transition.
- **Do** keep state legible beyond colour: the radio or checkbox and the count carry what the accent dot shows.

### Don't:
- **Don't** write a hex, rgb or named colour in the plugin; the card has no palette of its own.
- **Don't** replace dots with a progress bar or percentage fill per option.
- **Don't** add shadows, gradients or filled row backgrounds; depth is hairlines only.
- **Don't** use the accent for other voters' dots or for decoration.
- **Don't** make the card louder than the messages around it: no second dot size, no extra animation beyond dot entry and the count hold.
