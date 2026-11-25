# Design

## Context

See proposal.md for motivation. The repository is an unmodified scaffold of the plugin template: a `/ping` route, a `poll-plugin` slash command writing `PollPluginEntry` rows, and a room header button. Tests run with `node:test` against a fake Prisma client; there is no component test runner, so panel code is checked by `vue-tsc` and lint.

This change relies on the host primitives from the core change `plugin-interactive-messages`: `ctx.composer.registerAction` with the dialog `insert` emit, `ctx.embeds.registerRenderer`, `ctx.i18n.register`, `usePluginI18n`, `UserChip`, `PluginApiError.pluginCode` (panel SDK); route `scope` (`room` / `embed`) and `roomKinds`, `req.room`, `req.embed`, `embeds.create`, `embeds.publish`, `PluginHttpError` (server SDK). The host guarantees, before any handler runs, that the caller can see the room, the room kind is `CHAT` or `GROUP`, writes target a non-archived room, and an `embed` route's embed belongs to this plugin. The host stores only the embed link (plugin, kind, ref, room); it stores no poll data and does not keep published data. A member places the card by sending a message that holds `<plugin:{embedId}>`; the host rejects that token in any other room.

## Goals / Non-Goals

**Goals:**
- Keep every poll rule in pure functions that unit tests cover without a database.
- Never trust a poll id, room id or creator flag from the browser.
- Keep the published live data small and free of anything a viewer is not allowed to see.

**Non-Goals:**
- Editing a poll, adding options after creation, or deleting a poll.
- Polls in `PRIVATE` or `ANNOUNCEMENT` rooms or in threads.
- Unlinkable anonymous votes: user ids are stored to enforce one selection per member, and are never returned.
- A `/poll` slash command.
- Posting a persona message for a poll; the member's own message carries the card.
- Cleaning up polls whose draft was never sent.

## Decisions

### Module layout

| File | Role |
|---|---|
| `src/contract.ts` | zod/mini schemas shared by server and panel: create input, vote input, close input, state response, live data, voter page, plugin error codes |
| `src/poll-rules.ts` | pure rules: normalize and validate create input, `isClosed`, `resultsPublic`, `viewerSeesResults`, `decideVote` (noop / replace / error code), `buildLiveData` |
| `src/poll-store.ts` | Prisma queries and transactions for create, vote replace with revision bump, recount, close and voter pages |
| `src/plugin.ts` | route registration and request flow; no rule logic |
| `src/ui.ts` | composer action, `poll` embed renderer and catalog registration |
| `src/PollCreateForm.vue`, `src/PollCard.vue`, `src/PollVoters.vue` | dialog form (emits `insert`), embed card, voter list |
| `src/locales/en.ts`, `src/locales/tr.ts` | catalogs; `en` is the typed source for `usePluginI18n<typeof en>()` |

### Request flow

```mermaid
sequenceDiagram
  participant F as PollCreateForm
  participant CMP as Host composer
  participant C as PollCard (each copy, each viewer)
  participant H as Host gateway
  participant P as Poll plugin worker
  participant DB as p_poll_plugin
  F->>H: POST /polls {roomId, question, options, settings}
  H->>P: handle(req.room checked)
  P->>P: validateCreate (422 INVALID_POLL)
  P->>DB: tx: insert poll + options
  P->>H: embeds.create({roomId, kind: poll, ref: pollId})
  alt create fails
    P->>DB: delete poll (cascade options)
  else created
    H-->>P: {id: embedId}
  end
  P-->>F: {pollId, embedId}
  F->>CMP: emit insert(embedId)
  CMP->>CMP: close dialog, put chip into draft
  Note over CMP: member sends "text <plugin:embedId>"; host validates the token for this room
  H-->>C: message.created (embeds) mounts the poll card
  C->>H: GET /state?embedId
  H->>P: handle(req.embed checked)
  P->>P: applyAutoClose
  P-->>C: definition + revision + my selection + counts or null
  C->>H: POST /votes {embedId, optionIds}
  H->>P: handle(req.embed.ref = pollId)
  P->>P: per-poll queue: decideVote
  P->>DB: tx: replace caller votes, revision + 1, groupBy counts
  P->>H: embeds.publish(poll, pollId, live data)
  H-->>C: plugin.embed.updated to every room subscriber
```

### Published data carries live state only

The host caps published `data` at 4096 bytes and broadcasts it to every room subscriber. Ten 100-character labels plus a 300-character question can exceed that in multi-byte scripts, and labels belong to the definition anyway, so labels and the question stay out of it. The card fetches the definition once with `GET /state`, which it needs anyway for the viewer's own selection. The live data carries `revision`, `closesAt`, `closedAt`, `voterCount` and public `counts`, which is well under 1 KB for ten options.

Alternative: definition in the published data with tighter limits. That would cut the limits the user asked to configure, for a fetch the card makes regardless.

### Revision orders state and live data

The card has two sources: its own `GET /state` and the `data` prop the host fills from `plugin.embed.updated`. A state response can be computed before a vote and arrive after that vote's event, which would roll the counts back. `Poll.revision` is incremented inside every transaction that changes votes or closes the poll, and both sources carry it. The card applies live data only when its revision is higher than the one shown, and a state response only when its revision is not lower. Events missed while a viewer was offline are covered by the next `GET /state` on mount.

Alternative: timestamps. Two changes in the same millisecond, or clock skew between replicas later, would make ordering ambiguous; an integer bumped in the same transaction cannot.

### Votes are serialized per poll

Two votes on the same poll recount in separate transactions; without ordering, an older recount could be published after a newer one. The plugin runs in one worker, and the host already assumes a single API replica for plugin runtime, so the worker keeps an in-memory promise chain per poll id: decide, write, recount and `embeds.publish` run in order for one poll, while different polls proceed in parallel. Data is published after the vote transaction commits, so it never shows uncommitted votes. If `publish` fails, the votes stay, the failure is logged, and the next publish or a card's `GET /state` corrects the view. The revision makes any out-of-order delivery harmless on the card.

Alternative: a row lock on the poll (`SELECT ... FOR UPDATE`). It survives multiple replicas, but Prisma cannot express it, so it needs raw SQL. The in-memory queue is enough for the current single-replica host.

### Vote replace in one transaction

Inside an interactive Prisma transaction: read the caller's votes, call `decideVote`, `deleteMany` the caller's votes, `createMany` the new ones, increment `revision` with `update`, then `groupBy` option counts and `count` distinct voters. A no-op decision returns before any write, so it neither bumps the revision nor publishes. The unique `(pollId, optionId, userId)` backs up the rule against duplicates.

### Automatic close without a scheduler

`applyAutoClose` runs at the start of every poll route: `updateMany` where `id` matches, `closedAt` is null and `closesAt <= now`, setting `closedAt = closesAt` and incrementing `revision`. Only the request whose update count is 1 publishes the closed data, so concurrent requests close once. A rejected publish is logged and ignored.

### Authorization stays with the host

Every route is scoped. Poll identity comes from `req.embed.ref`, room identity from `req.room`. The create route is `room`-scoped and takes the room only from `req.room`, so a poll's room always matches its embed's room. The only plugin-side permission is close, decided by comparing `poll.creatorId` with `req.auth.user.userId`; the state response exposes `canClose`, never the creator id.

### Panel state without a query library

The plugin bundle does not share the host's TanStack Query. `PollCard` uses a small composable that loads `/state` on mount, keeps it in a `ref`, merges the `data` prop by revision as it changes, and refetches only when counts are not public but the viewer may see them. The same poll can appear in several messages; each copy is its own card instance, and all receive the same `data`. Mutations keep their control busy until they settle and show `errors.<pluginCode>` in the card.

### UI composition

Naive UI components only, no inline styles: `NForm`, `NInput`, `NButton` (add, remove, move up and down for options), `NRadioGroup`, `NSelect` (maximum), `NSwitch`, `NDatePicker` (datetime) in the form; `NRadio` / `NCheckbox`, `NProgress`, `NTag`, `NPopover`, `NSpin` and `NText` in the card. Voters use the SDK `UserChip` with the poll's `roomId`. The form validates with the same contract schema the server uses.

## Risks / Trade-offs

- [The per-poll queue does not survive several API replicas] → Matches the host's current single-replica plugin runtime. If replicas arrive, switch to a row lock.
- [`AFTER_VOTE` voters refetch on every live data change] → Only members who voted on hidden-results polls refetch, and only once per change.
- [Stored user ids on anonymous polls] → No route returns them, the creator included; documented as "anonymous to members".
- [Polls whose draft is never sent stay stored] → A member who creates a poll and discards the draft leaves an unseen poll; rows are small and cleanup is out of scope.
- [Depends on unreleased SDK APIs] → Development links the local core SDK packages until the release; the manifest declares `^0.2.0`.

## Migration Plan

1. Remove `PollPluginEntry`, add the new models and enum, and generate one migration with `prisma migrate dev --create-only`. It drops `entries`, so it applies cleanly on a database where the template migration already ran.
2. The host runs plugin migrations at start through `runPrismaMigration`.
3. Rollback: reinstall the previous plugin version with data dropped. Poll cards then fall back to the host's `[poll]` chip.

## Manual verification

- Create a poll with every setting combination from a `CHAT` and a `GROUP` room; the chip appears in the draft after any typed text, and sending shows the card inside the message without a page reload.
- Vote from two browsers; counts move live on both without new messages.
- `AFTER_VOTE` hides counts until you vote; `AFTER_CLOSE` reveals them when the creator closes or the close time passes.
- Anonymous polls show no voter list; visible polls list voters with avatars and names.
- Switch the panel locale to `tr`; dialog, card and error texts follow.
