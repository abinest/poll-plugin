# poll-voting Specification

## Purpose

Defines how members vote on a poll card, change or retract their vote, and how a poll closes manually or automatically.

## Requirements

### Requirement: A vote replaces the caller's selection
`POST /votes` MUST be an `embed`-scoped route for `CHAT` and `GROUP` taking `optionIds`. It MUST resolve the poll from `req.embed.ref` and MUST NOT accept a poll id from the request. A valid request MUST make the caller's stored votes on that poll exactly `optionIds`, increment the poll `revision` in the same transaction, publish the live data, and respond with the caller's poll state.

#### Scenario: First vote
- **WHEN** a member who has not voted sends `optionIds` `["o1"]` for a single-choice poll
- **THEN** one vote row for `o1` exists for that member and the response shows `o1` selected

#### Scenario: Selection is replaced
- **WHEN** a member with a vote for `o1` on a poll that allows changes sends `["o2"]`
- **THEN** the member's only vote is `o2`

### Requirement: Votes follow the poll's choice rules
Every id in `optionIds` MUST be an option of that poll and appear once, otherwise `422` with plugin code `OPTION_INVALID`. More ids than `maxChoices` MUST be rejected with `422` and plugin code `TOO_MANY_CHOICES`. A rejected vote MUST NOT change stored votes.

#### Scenario: Two options on single choice
- **WHEN** a member sends two option ids for a single-choice poll
- **THEN** the system responds with `422` and plugin code `TOO_MANY_CHOICES`

#### Scenario: Option from another poll
- **WHEN** a member sends an option id that belongs to a different poll
- **THEN** the system responds with `422` and plugin code `OPTION_INVALID`

### Requirement: Locked votes cannot change
When the poll does not allow changes and the caller already has a vote, any request that would change the caller's selection, including an empty `optionIds`, MUST be rejected with `409` and plugin code `VOTE_LOCKED`.

#### Scenario: Second vote on a locked poll
- **WHEN** a member who voted `o1` on a poll without changes sends `["o2"]`
- **THEN** the system responds with `409` and plugin code `VOTE_LOCKED` and the vote stays `o1`

### Requirement: Retracting and repeating are allowed without side effects
An empty `optionIds` MUST delete the caller's votes when the poll allows changes. A request whose `optionIds` equals the caller's current selection, including an empty request with no current votes, MUST change nothing, MUST NOT increment `revision` and MUST NOT publish.

#### Scenario: Retract
- **WHEN** a member with a vote on a poll that allows changes sends `[]`
- **THEN** the member has no vote and the published voter count drops by one

#### Scenario: Same selection again
- **WHEN** a member with vote `o1` sends `["o1"]`
- **THEN** no row changes and nothing is published

### Requirement: Closed polls reject votes
A poll is closed when `closedAt` is set or `closesAt` has passed. A vote on a closed poll MUST be rejected with `409` and plugin code `POLL_CLOSED`.

#### Scenario: Vote after close time
- **WHEN** a member votes on a poll whose `closesAt` is in the past
- **THEN** the system responds with `409` and plugin code `POLL_CLOSED`

### Requirement: Creator closes the poll
`POST /close` MUST be an `embed`-scoped route for `CHAT` and `GROUP`. Only the poll creator MUST be able to close; others MUST receive `403` and plugin code `NOT_CREATOR`. Closing an already closed poll MUST respond `409` with plugin code `POLL_CLOSED`. A successful close MUST set `closedAt` to the current time, increment `revision` and publish the live data.

#### Scenario: Creator closes
- **WHEN** the creator closes an open poll
- **THEN** `closedAt` is set, viewers receive the closed live data and later votes get `POLL_CLOSED`

#### Scenario: Other member cannot close
- **WHEN** a member who did not create the poll calls close
- **THEN** the system responds with `403` and plugin code `NOT_CREATOR`

### Requirement: Automatic close is applied on first interaction
When any poll route handles a poll whose `closesAt` has passed and whose `closedAt` is null, the plugin MUST set `closedAt` to `closesAt` and increment `revision` once, and publish the live data before answering. Concurrent requests MUST set it only once. When the publish is rejected, the error MUST be logged, the request MUST still succeed and the poll MUST be treated as closed.

#### Scenario: First viewer after the close time
- **WHEN** a member loads the state of a poll whose `closesAt` passed a minute ago and `closedAt` is null
- **THEN** `closedAt` equals `closesAt` and viewers receive the closed live data

### Requirement: The card votes in place
The poll card MUST let a member select options and vote without posting a message, wherever the card appears in the room: single choice votes on selection, multiple choice votes with a vote control after selecting up to `maxChoices`. When changes are allowed, a member who voted MUST be able to change or retract. A closed poll MUST disable selection. Vote errors MUST show the translated message for the plugin code in the card.

#### Scenario: Single choice votes on click
- **WHEN** a member clicks an option on an open single-choice poll
- **THEN** the vote is sent and no chat message is posted

#### Scenario: Close control only for creator
- **WHEN** the creator and another member view the same open poll
- **THEN** only the creator sees the close control
