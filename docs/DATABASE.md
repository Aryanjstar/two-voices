# Two Voices: database design

**Version:** 1.3 · **Date:** 29 December 2026
**Engine:** PostgreSQL on Azure Flexible Server `Standard_D2ds_v5`, Central India. Drizzle owns all migrations. B2s was refused in this region.

Expected size: about 50 conversations a month. One 60-minute call adds roughly 1,440 piece rows and under 2,000 transcript turns, so ordinary indexes are enough.

## 1. Conventions

| Topic | Rule |
|---|---|
| Names | `snake_case`, plural tables |
| Ids | UUID v7, made by the app. Better Auth tables keep its own ids |
| Times | `timestamptz`, UTC. Media positions are integer milliseconds or samples |
| Status fields | `text` with a `CHECK`, easier to change than a Postgres enum |
| Tokens | 32 random bytes. Share tokens stored as SHA-256; invite codes stored as is, because the host copies them again |
| Files | Only the path, size and checksum are here. Bytes live in Blob |
| Access | Every private query joins `call_participants` on the caller's user id |

## 2. Relationships

```mermaid
erDiagram
  users ||--o{ call_participants : takes_seat
  calls ||--|{ call_participants : has
  call_participants ||--o{ consents : decides
  call_participants ||--o{ capture_takes : records
  capture_takes ||--o{ capture_chunks : contains
  calls ||--o{ server_recordings : backed_up_by
  calls ||--o{ media_files : produces
  calls ||--o{ jobs : processed_by
  call_participants ||--o| quality_reports : graded_by
  calls ||--o{ transcripts : has
  transcripts ||--o{ transcript_turns : contains
  calls ||--o{ share_links : shared_by
  calls ||--o{ call_events : logs
```

## 3. Tables

### Accounts (slice 1, created by Better Auth)

`users` (id, name, email unique, email_verified, image), `accounts` (unique provider + provider user id; password hash for email accounts), `sessions` (token, user, expiry), `verifications`, `rate_limits`. We do not store Google access tokens.

### `calls` (slice 1)

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| host_user_id | FK users | |
| title | text | 1-120 characters |
| kind | text | `sample`, `interview` |
| language | text | `hi`, `hinglish`, `en`. A label |
| topic | text null | up to 300 characters |
| key_words | text[] | up to 50, each up to 64 characters; passed as `phraseList` |
| invite_code | text unique | after seat B is taken, works only for the two participants and takes them back to the call |
| invite_expires_at | timestamptz | created + 7 days. A call still `open` then becomes `expired`, whether or not seat B is taken |
| room_name | text unique | random; never shown |
| status | text | `open`, `live`, `ended`, `cancelled`, `expired` |
| recording_status | text | `none`, `starting`, `recording`, `uploading`, `processing`, `ready`, `partial`, `failed`, `discarded` |
| started_at, ended_at | timestamptz null | |
| end_reason | text null | `host_ended`, `both_left`, `time_limit`, `error` |
| purge_after | timestamptz null | when files are removed: 90 days after the call; 7 days after delete or withdrawal; at once if `discarded` |
| deleted_at, purged_at | timestamptz null | hidden at once, files removed later |
| created_at, updated_at | timestamptz | |

Indexes: `(host_user_id, created_at desc)`, `(recording_status, updated_at)` for the reconciler, `(purge_after)` where not purged.

### `call_participants` (slice 1)

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | also the LiveKit identity |
| call_id, user_id | FK | **unique together** |
| seat | text | `a`, `b`; **unique (call_id, seat)** |
| display_name | text | copied at join time |
| capture_mode | text null | `studio`, `standard` |
| client_info | jsonb | browser family, OS family, sample rate, Bluetooth suspected. No device names |
| first_joined_at, last_left_at | timestamptz null | |
| last_seen_at | timestamptz null | set by the lobby every 5 seconds; "in the lobby" means within the last 15 seconds |

The two unique rules make a third person impossible, even if two people open the link at the same instant.
Index: `(user_id, call_id)`.

### `consents` (slice 3, append-only)

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| participant_id | FK | |
| purpose | text | `recording`, `ai_training` |
| decision | text | `granted`, `declined`, `withdrawn` |
| notice_version, notice_locale | text | the exact text shown |
| adult_confirmed | boolean | |
| decided_at | timestamptz | |

The newest row per participant and purpose is the current answer. Index: `(participant_id, purpose, decided_at desc)`.

### `capture_takes` (slice 3)

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| participant_id | FK | |
| take_no | int | unique with participant |
| sample_rate, sample_format | int, text | `48000`, `s24le` |
| started_at | timestamptz | server time estimate; alignment refines it |
| final_chunk_count, final_frame_count | null | sent when the take closes |
| status | text | `open`, `closed`, `complete`, `incomplete` |

### `capture_chunks` (slice 3)

Primary key `(take_id, seq)`. Columns: `first_frame` bigint, `frame_count` int, `bytes` int, `sha256` text, `blob_path` text, `confirmed_at` timestamptz null. A take is complete when every `seq` from 0 to the final count is confirmed and positions have no gap.

### `server_recordings` (slice 3)

`id`, `call_id`, `kind` (`video`, `dual_audio`), `egress_id` unique, `status` (`starting`, `active`, `complete`, `failed`), `blob_path` unique, `started_at`, `ended_at`, `error_code`. A new attempt is a new row with a new path, so a repeat cannot overwrite a good file.

### `media_files` (slice 4)

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| call_id | FK | |
| participant_id | FK null | null for shared files |
| kind | text | `original`, `track`, `preview`, `denoised`, `stereo`, `video`, `transcript_txt`, `transcript_srt`, `transcript_json`, `pack` |
| source | text null | `device`, `server` for voice files |
| blob_path | text unique | |
| bytes, duration_ms, sample_rate, bit_depth | | |
| sha256 | text | |
| is_current | boolean | |

Partial unique index on `(call_id, participant_id, kind)` `NULLS NOT DISTINCT` where `is_current`, except `original`, which has one row per take.

### `jobs` (slice 4)

`id`, `call_id`, `step` (`assemble`, `align`, `analyse`, `publish_audio`, `transcribe`, `package`, `denoise`), `status` (`queued`, `running`, `done`, `failed`), `run_no`, `attempts`, `run_after`, `lease_until`, `error_code`, `trace_id`, `started_at`, `finished_at`. **Unique (call_id, step).** A worker claims a row by setting `lease_until`; an expired lease can be claimed again. The worker renews it every minute. Running a step again resets its row and increases `run_no`.

### `quality_reports` (slice 4)

`participant_id` PK, `grade` (`ready`, `usable`, `re_record`), `reasons` text[], `speech_ms`, `snr_db`, `clipped_ratio`, `loudness_lufs`, `bandwidth_hz`, `dropout_ms`, `bleed_db`, `align_error_ms`, `squim` jsonb null, `analyser_version`, `created_at`. Call-level overlap and turn count come from the transcript and speech segments.

### `transcripts` and `transcript_turns` (slice 4)

`transcripts`: `id`, `call_id`, `version`, `engine`, `model`, `status` (`running`, `ready`, `failed`), `is_current`, `error_code`, `created_at`. Unique `(call_id, version)`, and one current per call.

`transcript_turns`: primary key `(transcript_id, idx)`; `participant_id`, `start_ms`, `end_ms`, `text`, `words` jsonb (word, start, end), `overlaps` boolean. Index `(transcript_id, start_ms)`.

### `share_links` (slice 5)

`id`, `call_id`, `created_by`, `token_hash` unique, `include_video`, `include_audio`, `include_transcript`, `allow_download`, `expires_at`, `revoked_at`, `view_count`, `last_viewed_at`, `created_at`.

### Internal

| Table | Slice | Purpose |
|---|---|---|
| `webhook_events` | 2 | Primary key `(provider, event_id)`, type, received and processed times, reduced payload |
| `outbox` | 3 | Queue messages waiting to be sent; `sent_at` null means pending |
| `call_events` | 1 | Append-only history: `call_id`, `actor_participant_id`, `type`, `occurred_at`, `trace_id`, small `data` jsonb with no content |

## 4. Main reads

| Screen | Query | Index |
|---|---|---|
| Home | my participant rows, then calls, newest first | `call_participants (user_id, call_id)` |
| Invite | call by `invite_code` | unique |
| Result | participant check, then files, quality, transcript | foreign keys |
| Transcript | turns by transcript, in order | primary key |
| Share page | link by `token_hash` | unique |
| Reconciler | old rows in an active state | `calls (recording_status, updated_at)` |

## 5. Transactions

1. **Create:** call + host seat + event.
2. **Take seat B:** lock the call, check code and expiry, insert the participant.
3. **Start recording:** lock the call, re-check both consents, move to `starting`, insert the `server_recordings` rows. The web app then calls LiveKit after the commit; the ticker retries if that fails.
4. **Webhook:** insert the event, apply the state change, add outbox message.
5. **Finish a step:** save outputs, mark the job done, queue the next.
6. **Withdraw after the call, or delete:** add the decision, set `deleted_at` and `purge_after`, revoke share links.
7. **Withdraw during the call:** add the decision, set `discarded` and `purge_after`, tell both browsers to stop. `deleted_at` stays empty, because the call goes on.

## 6. Keeping and deleting

| Data | Kept | Removed by |
|---|---|---|
| Device pieces | 7 days after `ready` | Worker; storage rule as backstop |
| Originals, results, video, transcript | 90 days by default | Purge job |
| Deleted or withdrawn conversation | Hidden at once, purged after 7 days | Purge job |
| Declined-recording calls | Row only, no media | Purge at 90 days |
| Consents and deletion record | Kept, no audio or text | Period to be set with a lawyer |
| Webhook events, sent outbox rows | 30 days | Cleanup job |

Purge order: files first, then the rows for takes, pieces, files, quality and transcript. The call and participant rows stay as an empty shell: title, topic, key words and display names are cleared and `purged_at` is set. That keeps consents and the deletion record valid. If a file delete fails, nothing is cleared and it is retried.

Database backups can hold deleted transcript text for up to 7 more days. The privacy page says so. Blob soft-delete stays off for voice files.

## 7. Decisions

| Decision | Why |
|---|---|
| Turns are rows, words are JSON inside | Turns are searched and paged; words are only read with their turn |
| Consent is append-only | We can always show what was agreed and when |
| The worker writes to the database directly | Simpler than an internal API. It uses its own login, limited to the processing tables and call state |
| A new server, not `raya-pg-da26` | Voice data should not share a database with another project |
