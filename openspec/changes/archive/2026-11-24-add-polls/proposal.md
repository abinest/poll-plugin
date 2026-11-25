# Proposal

## Why

Room members want to ask a quick question and collect answers without a thread of "+1" messages. This repository was scaffolded from the plugin template and still contains only template samples. The core change `plugin-interactive-messages` (abinest core repository) adds the host primitives a poll needs: composer actions with a dialog that inserts into the draft, plugin embeds (`<plugin:{embedId}>` tokens in member messages, live data published to the room, embed renderers), `room` and `embed` route scopes, plugin error codes, plugin i18n and a host user chip.

## What Changes

- **Create a poll from the composer.** A toolbar action in `CHAT` and `GROUP` rooms opens a dialog where the member sets the question, 2 to 10 options, single or multiple choice (with a maximum), voter visibility (visible or anonymous), results visibility (always, after voting, after close), whether votes can be changed, and an optional automatic close time. Settings are locked once the poll is created.
- **Poll card in your message.** Creating a poll stores it and creates a host embed (`kind` `poll`, `ref` = poll id) for the room. The dialog inserts the poll as a chip into the member's draft, and the member sends it with their own text. No persona message is posted. The panel renders the token as an interactive poll card.
- **Vote on the card.** Members select options on the card. Each vote replaces the member's selection, bumps the poll revision and publishes small live data to the room, so every copy of the card shows new totals without a new message. Retracting a vote is allowed when changes are allowed.
- **Results and voters.** Counts appear according to the results visibility setting. For non-anonymous polls, members who may see results can open the list of voters per option, shown with the host user chip.
- **Close.** The creator can close the poll. A poll with a close time closes on its own the first time anyone interacts with it after that time.
- **Remove template samples.** The `/ping` route, the `poll-plugin` slash command, the room header button and the `entries` table are removed. The plugin registers no slash command; `/poll` is not provided.
- **Persisted data.** Three new tables (`polls`, `poll_options`, `poll_votes`) and one enum in schema `p_poll_plugin`; the template `entries` table is dropped. The delta specs enumerate every schema change.
- The manifest raises `engines.sdk` to `^0.2.0`, the SDK release that ships the core primitives, and the persona is named `Polls`. The persona does not post poll messages.

## Capabilities

### New Capabilities

- `poll-creation`: the composer action and dialog, create validation, poll storage, the host embed and the insert into the draft.
- `poll-voting`: casting, changing and retracting votes, the selection rules, closing by the creator and automatic close.
- `poll-results`: the published live data, per-viewer state, revision ordering, results visibility, the voter list, and how the poll card presents them.

### Modified Capabilities

None. This repository has no existing specs.

## Impact

- **Depends on** `plugin-interactive-messages` being released in `@abinest/plugin-sdk-server` and `@abinest/plugin-sdk-panel`; this change cannot start before those versions are available.
- **Database:** new Prisma models `Poll`, `PollOption`, `PollVote` and enum `PollResultsVisibility` in `p_poll_plugin`; `PollPluginEntry` removed; one new migration.
- **Server:** `src/plugin.ts` routes `POST /polls` (`room` scope) and `GET /state`, `POST /votes`, `POST /close`, `GET /voters` (`embed` scope); `embeds.create` on create and `embeds.publish` after each change; new pure modules for validation, vote rules and live data.
- **Panel:** `src/ui.ts` registrations (composer action, `poll` embed renderer, catalogs), a create form that emits `insert`, a poll card component, `en` and `tr` catalogs; `PollPluginButton.vue` removed.
- **Contract:** `src/contract.ts` holds the zod/mini schemas shared by server and panel.
- **Manifest and package:** `plugin.json` (`engines.sdk`, persona name), `package.json` (SDK versions, description).
