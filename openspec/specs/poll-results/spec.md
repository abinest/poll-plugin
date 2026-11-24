# poll-results Specification

## Purpose

Defines what poll state the plugin publishes to every viewer of the room, what each viewer fetches for themselves, when counts and voters are visible, and how the poll card presents them.

## Requirements

### Requirement: Published live data holds only shared state
The data the plugin publishes for a poll embed MUST be `{ v: 1, revision, closesAt, closedAt, voterCount, counts }`. `revision` MUST be the poll's `revision` after the change that caused the publish. `voterCount` MUST be the number of distinct members with at least one vote. `counts` MUST map every option id to its vote count when results are public, and MUST be null otherwise. The data MUST NOT contain user ids, the question or option labels. The plugin MUST publish only after the transaction that changed the poll commits.

#### Scenario: Data after a vote on an always-visible poll
- **WHEN** two members vote `o1` and one votes `o2` on a poll with results `ALWAYS`, and the last vote makes `revision` 3
- **THEN** the published data is `{ v: 1, revision: 3, closesAt: null, closedAt: null, voterCount: 3, counts: { o1: 2, o2: 1 } }`

#### Scenario: No user ids in the data
- **WHEN** any member inspects the realtime frame of a poll update
- **THEN** the data holds no user id

### Requirement: Results visibility decides when counts are public
Results are public when visibility is `ALWAYS`, or `AFTER_CLOSE` and the poll is closed. `AFTER_VOTE` results MUST never be public in the published data. A viewer MUST be able to see counts only when they are public, or when visibility is `AFTER_VOTE` and the viewer has a vote.

#### Scenario: After-vote poll hides counts from the room
- **WHEN** members vote on a poll with results `AFTER_VOTE`
- **THEN** the published `counts` stays null and only `voterCount` changes

#### Scenario: After-close poll reveals on close
- **WHEN** the creator closes a poll with results `AFTER_CLOSE`
- **THEN** the closed published data carries `counts` for every option

### Requirement: Viewer state route
`GET /state` MUST be an `embed`-scoped route that responds with the poll definition (question, ordered options with ids and labels, `multiple`, `maxChoices`, `anonymous`, `resultsVisibility`, `allowChange`, `closesAt`, `closedAt`), the poll `revision`, the caller's selected option ids, whether the caller may close, whether the caller may see results, `voterCount`, and `counts` when the caller may see results or null otherwise. It MUST NOT return the creator id or any voter id.

#### Scenario: Voter sees after-vote counts
- **WHEN** a member who voted requests the state of a poll with results `AFTER_VOTE`
- **THEN** the response holds `counts` and the member's selection

#### Scenario: Non-voter does not see after-vote counts
- **WHEN** a member who has not voted requests the same poll's state
- **THEN** `counts` is null

#### Scenario: Archived room is readable
- **WHEN** a member requests the state of a poll in an archived room they can see
- **THEN** the response is the poll state

### Requirement: Voter list for visible polls
`GET /voters` MUST be an `embed`-scoped route taking `optionId` and an optional `cursor`. It MUST respond with up to 50 voter user ids for that option, oldest vote first, and a next cursor or null. An anonymous poll MUST respond `403` with plugin code `VOTERS_HIDDEN`. A caller who may not see results MUST receive `403` with plugin code `RESULTS_HIDDEN`. An option of another poll MUST receive `422` with plugin code `OPTION_INVALID`.

#### Scenario: Visible voters page
- **WHEN** a member who may see results lists voters of an option with 60 votes on a visible poll
- **THEN** the response holds 50 user ids and a cursor that returns the remaining 10

#### Scenario: Anonymous poll hides voters from everyone
- **WHEN** the creator of an anonymous poll lists voters
- **THEN** the system responds with `403` and plugin code `VOTERS_HIDDEN`

### Requirement: Card renders from viewer state and live data
The poll card MUST fetch the viewer state once when mounted, show a loading state until it arrives, and then show the question, options, settings summary, voter count and close state. When the renderer `data` prop changes, the card MUST apply it only when its `revision` is higher than the revision the card shows, and MUST then take `voterCount`, close state and public `counts` from it. When counts are not public but the viewer may see results, the card MUST refetch the viewer state after each applied change. A viewer state response MUST be applied only when its `revision` is not lower than the revision the card shows.

#### Scenario: Live update without refetch
- **WHEN** a viewer has an always-visible poll on screen and another member votes
- **THEN** the card shows the new counts from `plugin.embed.updated` without requesting `GET /state`

#### Scenario: Late state response does not roll back
- **WHEN** the card shows revision 5 from live data and a `GET /state` response with revision 4 arrives
- **THEN** the card keeps the revision 5 counts

#### Scenario: After-vote voter refetches
- **WHEN** a viewer who voted on an `AFTER_VOTE` poll receives live data with a higher revision
- **THEN** the card requests `GET /state` once and shows the new counts

### Requirement: Card explains hidden results and lists voters
When the viewer may not see counts, the card MUST say whether results appear after voting or after close. When the viewer may see counts on a non-anonymous poll, each option count MUST open a list of that option's voters rendered with the host user chip for the poll's room, loading further pages on request.

#### Scenario: Hidden until close
- **WHEN** a member views an open poll with results `AFTER_CLOSE`
- **THEN** the card shows no counts and says results appear when the poll closes

#### Scenario: Voter list shows people
- **WHEN** a member opens the voters of an option on a visible poll
- **THEN** the list shows one host user chip per voter

### Requirement: Poll text is translated
All poll UI text MUST come from the plugin's `en` and `tr` catalogs, including each plugin error code, and MUST follow the panel locale. Dates MUST be formatted in the active locale.

#### Scenario: Turkish locale
- **WHEN** the panel locale is `tr`
- **THEN** the dialog, card and error texts show the Turkish catalog text
