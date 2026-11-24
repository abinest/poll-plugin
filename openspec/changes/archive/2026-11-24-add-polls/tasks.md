# Tasks

## 1. Setup

- [x] 1.1 Point `@abinest/plugin-sdk-server`, `@abinest/plugin-sdk-panel` and `@abinest/cli` at the SDK release (`0.2.0`) that ships `plugin-interactive-messages` (released versions, or local links until the release) and verify `pnpm install` and `pnpm typecheck` resolve the new exports such as `PluginHttpError`, `embeds.create` / `embeds.publish`, `ctx.embeds.registerRenderer` and `usePluginI18n`
- [x] 1.2 Update `plugin.json` (`engines.sdk` to `^0.2.0`, persona name `Polls`) and the `package.json` description; verify `pnpm build` passes the bundler SDK check

## 2. Data model

- [x] 2.1 Replace `PollPluginEntry` with enum `PollResultsVisibility` and models `Poll`, `PollOption`, `PollVote` in `prisma/schema.prisma` exactly as the `poll-creation` spec lists (fields including `revision Int @default(0)` and no message id, unique `(pollId, position)`, unique `(pollId, optionId, userId)`, indexes, cascades, `@@map` and `@@schema("p_poll_plugin")`); verify with `pnpm db:generate`
- [x] 2.2 Generate one migration with `prisma migrate dev --create-only --config prisma.config.ts` and verify it drops `entries`, creates the enum and three tables with their constraints, and contains no data SQL

## 3. Contract and pure rules

- [x] 3.1 Write the zod/mini schemas in `src/contract.ts` for create input, vote input, close input, state response (with `revision`), live data (with `revision`), voter page and the plugin error code list; remove the ping schema; verify with `src/contract.spec.ts` covering the question, option count, option length, case-insensitive duplicate and `maxChoices` rules
- [x] 3.2 Implement `src/poll-rules.ts` (`validateCreate`, `isClosed`, `resultsPublic`, `viewerSeesResults`, `decideVote`, `buildLiveData`); verify with `src/poll-rules.spec.ts` covering past `closesAt`, single and multiple limits, `OPTION_INVALID`, `TOO_MANY_CHOICES`, `VOTE_LOCKED`, retract, same-selection no-op, closed polls, every results visibility for public counts and viewer visibility, and live data with no user ids

## 4. Server routes

- [x] 4.1 Implement `src/poll-store.ts` with Prisma Client queries for create (poll + options in one transaction), delete on embed create failure, vote replace with a `revision` increment and `groupBy` recount in an interactive transaction, conditional auto-close with `updateMany` that also increments `revision`, close with a `revision` increment, and keyset voter pages of 50; verify with `src/poll-store.spec.ts` against a fake client asserting the query arguments
- [x] 4.2 Replace the template routes and command in `src/plugin.ts` with `POST /polls` (`room`, `CHAT`/`GROUP`), `GET /state`, `POST /votes`, `POST /close` and `GET /voters` (`embed`, `CHAT`/`GROUP`), resolving the poll only from `req.embed.ref` and throwing `PluginHttpError` with the spec codes; verify with `src/plugin.spec.ts` that no command is registered, the five routes have the right scopes, create calls `embeds.create` with `req.room.id`, kind `poll` and the poll id and responds with `{ pollId, embedId }` without sending a message, a rejected embed create deletes the poll, and non-creator close gets `403 NOT_CREATOR`
- [x] 4.3 Add the per-poll promise queue around vote and close handling and call `embeds.publish("poll", pollId, liveData)` after commit, publishing nothing for no-op votes and logging host rejections; verify with a plugin test that two overlapping votes on one poll publish in revision order and the last published data matches the final counts
- [x] 4.4 Apply auto-close at the start of each poll route; verify with a plugin test that two concurrent state requests after `closesAt` close the poll once, bump `revision` once and publish one closed data, and that a rejected publish still returns the state
- [ ] 4.5 Run `pnpm lint`, `pnpm typecheck` and `pnpm test`

## 5. Panel

- [x] 5.1 Add `src/locales/en.ts` and `src/locales/tr.ts` with action, dialog, form, card, settings summary and `errors.<code>` texts for every plugin code plus a generic error; verify `pnpm typecheck` accepts `usePluginI18n<typeof en>()` keys used by the components
- [ ] 5.2 Replace the header slot in `src/ui.ts` with the `create-poll` composer action, the `poll` embed renderer (`ctx.embeds.registerRenderer`) and the catalogs, and delete `PollPluginButton.vue`; verify with `pnpm typecheck` and `pnpm build`
- [x] 5.3 Build `PollCreateForm.vue` with the defaults, controls and shared validation from the `poll-creation` spec, a busy submit, `insert` with the returned embed id on success (no success message), and translated errors on failure; verify with `pnpm lint` and `pnpm typecheck`
- [x] 5.4 Build `PollCard.vue` and its state composable: load `/state` on mount, apply the `data` prop only when its `revision` is higher and a state response only when its `revision` is not lower, refetch only for hidden-but-visible counts, single-choice vote on click, multiple-choice vote control, change and retract when allowed, creator-only close, hidden-results notes and closed state; verify with `pnpm lint` and `pnpm typecheck`
- [ ] 5.5 Build `PollVoters.vue` opened from an option count on visible polls, paging `GET /voters` and rendering `UserChip` with the poll's `roomId`; verify with `pnpm lint` and `pnpm typecheck`

## 6. Integration and release

- [ ] 6.1 Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm exec abinest pack --out artifacts`, and verify the archive contains `dist/index.js`, `dist/ui.js`, `plugin.json` and the migrations
- [ ] 6.2 Update `README.md` to describe the poll plugin, its minimum host version, and a link to the abinest docs, and add a changeset for the first poll release
