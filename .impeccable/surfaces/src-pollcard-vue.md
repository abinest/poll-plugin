---
version: 1
slug: "src-pollcard-vue"
primary_target: "src/PollCard.vue"
related_targets: ["src/PollVoters.vue","src/PollCreateForm.vue","src/PollCreateDialog.vue"]
---

# Poll card surface

Mode: Operate. Surface: `src/PollCard.vue` with the voter popover and the create dialog/form (whole poll UI).

Audience and job: team members voting in a few seconds on a card inside a chat message. The creator also sets up and closes polls.
Constraints: host Naive UI theme and light/dark are binding (no palette of its own), compact in-message width, `en` and `tr` catalogs, no inline styles, all current behavior kept.
Memorable moment: a vote lands as a new dot on its option, in the host accent, and the count holds that accent briefly.
Unresolved: the voter presentation once the host user chip ships.

## Direction contract

THESIS: A poll is a wall everyone has just stuck dots on. Each vote is one dot on its option row, so the answer is read by looking, not by calculating. It refuses the progress-bar-per-option template.

OWN-WORLD: Workshop dot voting, drawn in the host's Naive UI tokens only: neutral surface, the host primary for live and selected state, tonal host greys for the other dots. Flat round dots in one size, a quiet divider between rows, tabular numerals for counts, no shadows, no gradients.

STORY: The member sees the question and which options are open, taps one, and sees their own accent-filled dot join the row. Hidden or locked results show a plain note and no dots, so nothing false is drawn.

FIRST VIEWPORT: Inside the message column, 260 to 420 px wide. Question and a quiet Closed tag top; a one-line settings summary; then option rows, each with its control and label on the left and a tabular count on the right, and under the label a wrapping row of dots, one per vote, capped with a +n tail; the viewer's dot filled in the host primary. Vote, retract and close actions sit below, the voter count and close time last.

FORM: Dot Vote Wall, position 1 on my grounded list (the pick card), seed:24697a79bc309d30.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
