# Two Voices: API design

**Version:** 1.3 · **Date:** 29 December 2026

A private API for our own pages. Base path `/api`. Names are `camelCase` in JSON and map directly to the `snake_case` columns in [DATABASE.md](./DATABASE.md).

## 1. Rules

1. Order in every handler: parse, authenticate, validate (Zod), service, respond.
2. The caller comes from the session, never from the body.
3. A conversation the caller isn't in returns `404`, the same as one that doesn't exist.
4. Changes require a same-origin request.
5. JSON bodies up to 64 KB. Audio never passes through the API.
6. Times are ISO 8601 UTC; durations are milliseconds.
7. Actions such as start, end and delete are safe to repeat.

**Error shape**

```json
{ "error": { "code": "CONFLICT", "reason": "CALL_FULL", "message": "This conversation is full." } }
```

| Code | HTTP | Example reasons |
|---|---|---|
| `VALIDATION` | 400 | `INVALID_FIELD`, `WEAK_PASSWORD`, `PASSWORD_COMPROMISED` |
| `UNAUTHENTICATED` | 401 | |
| `FORBIDDEN` | 403 | `HOST_ONLY`, `EMAIL_NOT_VERIFIED` |
| `NOT_FOUND` | 404 | |
| `CONFLICT` | 409 | `CALL_FULL`, `CALL_ENDED`, `CONSENT_MISSING`, `NOT_READY`, `UPLOAD_CLOSED` |
| `GONE` | 410 | `INVITE_EXPIRED` |
| `RATE_LIMITED` | 429 | |
| `UNAVAILABLE` | 503 | `AT_CAPACITY`, `CALLS_DOWN` |

## 2. Routes

| Method and path | Who | Does | Slice |
|---|---|---|---|
| `* /auth/*` | Anyone | Better Auth: Google, email, verify, reset, sign out, link Google | 1 |
| `GET /calls?cursor=` | User | Conversations I hosted or joined, 20 per page, newest first | 1 |
| `POST /calls` | User | Create | 1 |
| `GET /calls/:id` | Participant | Everything the lobby and result page need | 1 |
| `POST /calls/:id/invite-email` | Host | Email the invite to one address. 5 a day to an address, 10 a day from a host. The address is not saved | 1 |
| `POST /calls/:id/cancel` | Host | Cancel before it starts | 1 |
| `GET /invites/:code` | Anyone with the link | Title, host's first name, language, expiry, whether the seat is free. Nothing else. Rate limited | 1 |
| `POST /invites/:code/accept` | User | Take seat B. Calling again as host or partner returns the same call, not an error | 1 |
| `POST /calls/:id/presence` | Participant | The lobby sends this every 5 seconds; returns whether the other person is there | 2 |
| `POST /calls/:id/token` | Participant | 5-minute room token and server address | 2 |
| `POST /calls/:id/end` | Host | End for both | 2 |
| `POST /webhooks/livekit` | LiveKit, signed | Joins, leaves, recording results | 2 |
| `POST /calls/:id/client-events` | Participant | Device problems and network quality, in batches | 2 |
| `POST /calls/:id/consents` | Participant | Save decisions, including withdrawal | 3 |
| `POST /calls/:id/takes` | Participant | Open a take | 3 |
| `POST /takes/:id/upload-urls` | Take owner | Write-only links for up to 20 pieces | 3 |
| `POST /takes/:id/chunks` | Take owner | Confirm uploaded pieces | 3 |
| `POST /takes/:id/close` | Take owner | Final piece and sample counts | 3 |
| `GET /calls/:id/progress` | Participant | Upload and processing steps | 4 |
| `GET /calls/:id/transcript?cursor=` | Participant | Turns, 200 per page | 4 |
| `POST /calls/:id/retry` | Participant | Restart failed steps | 4 |
| `POST /calls/:id/denoise` | Participant | Make denoised copies | 4 |
| `POST /files/:id/url` | Participant | One-file link: `play` lasts 10 minutes (slice 4), `download` 60 (slice 5) | 4, 5 |
| `GET /calls/:id/shares` | Participant | Active links, without the token | 5 |
| `POST /calls/:id/shares` | Host | Create; the full link is returned once | 5 |
| `DELETE /shares/:id` | Host | Revoke | 5 |
| `GET /s/:token` | Anyone with the link | Shared result | 5 |
| `GET /s/:token/transcript?cursor=` | Anyone with the link | Turns, if included | 5 |
| `POST /s/:token/files/:id/url` | Anyone with the link | File link, if allowed | 5 |
| `DELETE /calls/:id` | Host | Delete | 6 |
| `GET /health` | Anyone | `{ "ok": true }` | 1 |

Either person starts the recording with `POST /calls/:id/recording`. The server refuses unless both have agreed (`CONSENT_MISSING`) and both are connected now (`PARTNER_ABSENT`).

## 3. Key examples

**Create**, `POST /calls`

```json
{ "title": "Food in Delhi", "kind": "sample", "language": "hinglish", "topic": "Street food", "keyWords": ["Chandni Chowk"] }
```
`201`
```json
{ "call": { "id": "0194…", "status": "open", "recordingStatus": "none" }, "inviteUrl": "https://talk.example/j/Qm9…" }
```

**Consent**, `POST /calls/:id/consents`

```json
{ "noticeVersion": "2027-01", "noticeLocale": "hi", "adultConfirmed": true,
  "decisions": [ { "purpose": "recording", "decision": "granted" }, { "purpose": "ai_training", "decision": "declined" } ] }
```
`200` returns the current answer for each purpose. Withdrawing `recording` during a call stops capture and discards the files; the call may continue. After the call it hides the conversation and queues deletion. Withdrawing `ai_training` relabels the sample and rebuilds the pack.

**Room token**, `POST /calls/:id/token`

```json
{ "captureMode": "studio", "clientInfo": { "browser": "chrome", "os": "macos", "sampleRate": 48000, "bluetoothSuspected": false } }
```
`200`
```json
{ "serverUrl": "wss://rtc.example", "token": "<short-lived JWT>", "expiresInMs": 300000 }
```
Errors (from slice 3): `CONSENT_MISSING` until the person has answered the recording question (a "no" is an answer), `CALL_ENDED`, `AT_CAPACITY`.

**Confirm pieces**, `POST /takes/:id/chunks`

```json
{ "chunks": [ { "seq": 0, "firstFrame": 0, "frameCount": 240000, "bytes": 720000, "sha256": "…" } ] }
```
`200` `{ "confirmed": [0], "missing": [] }`. The server checks that the file exists at that size. Repeating a piece with the same checksum succeeds; a different checksum returns `409`. Pieces are accepted until 24 hours after the call; later ones, and any after a withdrawal, get `UPLOAD_CLOSED`.

**Progress**, `GET /calls/:id/progress`

```json
{ "recordingStatus": "processing",
  "uploads": [ { "seat": "a", "confirmed": 240, "expected": 240 }, { "seat": "b", "confirmed": 236, "expected": 240 } ],
  "steps": [ { "step": "assemble", "status": "done" }, { "step": "transcribe", "status": "running" } ] }
```
The page asks every 3 seconds while processing and stops when finished.

## 4. Messages to the browser during a call

Sent by the server over LiveKit. Browsers ignore any that claim to come from another participant. Messages can be lost, so a browser also reads `GET /calls/:id` when it joins, when it reconnects and every 15 seconds in a call; that answer wins.

| Message | Meaning |
|---|---|
| `recording.start` | Open a take and begin |
| `recording.state` | Badge text and which sources are active |
| `recording.stop` | Close the take |
| `call.ending` | Time warning or host ended |

## 5. Limits

| Scope | Limit |
|---|---|
| Sign-in and reset | 5 per 15 minutes, per account and per address |
| Create a conversation | 20 a day per user |
| Invite lookup | 30 a minute per address |
| Shared link | 60 a minute per address |
| Transcript retry | 3 per conversation per day |
| Everything else | 120 a minute per user |

## 6. Tests

Every route's checks are in [TEST_PLAN.md](./TEST_PLAN.md).
