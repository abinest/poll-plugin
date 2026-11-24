# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Team members in work chat and group rooms of an abinest workspace. They meet a poll as a card inside a message while scrolling a conversation and decide in a few seconds. The room creator also sets the poll up from the message composer and may close it.

## Product Purpose
A plugin for the abinest chat panel that lets a member ask a quick question and collect answers without a thread of "+1" messages. A member creates a poll from the composer, the poll lands in their own message as a card, and everyone votes on that card in place. Success is a decision reached with one tap per person and no extra messages.

## Positioning
The poll lives inside the member's own message and updates live for every viewer of the room, rather than being posted by a bot persona. Voter visibility (visible or anonymous), results timing (always, after voting, after close), vote changes and an automatic close time are set at creation and locked afterward.

## Operating Context
- The card is mounted by the host panel inside chat messages, possibly several copies of one poll in a room, each with its own state, all fed by the same live data.
- The create dialog is mounted by the plugin itself on top of the host panel; it uses the shared Vue and Naive UI and follows the panel locale (`en`, `tr`) and light/dark theme.
- Single choice votes on click; multiple choice votes with a vote button up to a maximum.

## Capabilities and Constraints
- Single and multiple choice (2 to 10 options, question up to 300 and options up to 100 characters), anonymous or visible voters, results always / after voting / after close, change or retract vote when allowed, creator-only close, optional close time.
- Hidden-results states must explain when results appear. Closed polls disable voting.
- Voter list per option for visible polls. The host user chip is not available in this iteration, so voters appear as plain user ids until it ships.
- Naive UI components only; no inline styles; all text comes from the `en` and `tr` catalogs.
- Undecided: the final voter presentation once the host user chip exists.

## Brand Commitments
The card inherits the host panel's Naive UI theme and light/dark mode. The plugin has no brand palette of its own.

## Evidence on Hand
Working implementation in `src/PollCard.vue`, `src/PollCreateForm.vue`, `src/PollCreateDialog.vue` and `src/PollVoters.vue`; catalogs in `src/locales`. No usage data, testimonials or analytics exist.

## Product Principles
1. A poll is answered with the least interaction the rules allow: one tap for single choice.
2. The card is a guest in a conversation: compact, calm, and never louder than the messages around it.
3. State is always legible: what is selected, what is hidden and until when, whether the poll is open, and what the viewer can still do.
4. The host owns the look: theme, locale and light/dark follow the panel.

## Accessibility & Inclusion
Poll state must not rely on colour alone. Controls need accessible names, and the English and Turkish catalogs must both fit the layout.
