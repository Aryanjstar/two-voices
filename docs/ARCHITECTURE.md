# Two Voices: system design

> This is the full design. Two parts are not in the running version yet: the separate Python worker (processing runs inside the web app) and merging the lossless on-device recording into the final files (downloads come from the server recording).

**Version:** 1.2 · **Date:** 29 December 2026

How the system runs. Requirements are in the [PRD](./PRD.md), tables in [DATABASE.md](./DATABASE.md), routes in [API.md](./API.md), sources in the [research report](./RESEARCH.md).

## 1. The main idea

Every call is recorded **twice, in two different places**.

| | On-device capture (primary) | Server recording (backup) |
|---|---|---|
| Where | Each speaker's browser | LiveKit Egress on its own VM |
| Quality | Lossless, before the network touches it | Compressed, and network loss is audible |
| Survives a closed tab | Only what was already saved | Yes |
| Used for | Final voice files, transcript | Video, alignment reference, fallback audio |

Either one can fail without losing the conversation.

## 2. Overview

```mermaid
flowchart LR
  A[Speaker A browser] <-- live call --> LK[LiveKit on call VM]
  B[Speaker B browser] <-- live call --> LK
  A -- lossless pieces --> BL[(Blob: capture)]
  B -- lossless pieces --> BL
  A & B <-- pages and API --> WEB[Next.js on Container Apps]
  LK -- signed webhooks --> WEB
  LK --> EG[Egress on recording VM] --> BR[(Blob: server recordings)]
  WEB <--> DB[(PostgreSQL)]
  WEB -- starts recording --> EG
  WEB --> Q[Storage Queue] --> W[Python worker job]
  BL --> W
  BR --> W
  W --> OUT[(Blob: results)]
  W <--> DB
  W --> STT[Speech-to-text]
  WEB & W & LK --> LOG[Application Insights]
```

## 3. Stack

| Concern | Choice | Why |
|---|---|---|
| Web and API | Next.js 16, TypeScript, Zod | One public backend; matches our other projects |
| Audio worker | Python 3.12, ffmpeg, NumPy, ONNX Runtime | Python has the best audio tools, and the hiring team builds in Python |
| Live call | LiveKit server, self-hosted | Apache-2.0, active, good browser SDK |
| Server recording | LiveKit Egress | Writes directly to Azure Blob |
| Call VM | Azure `DC4s_v3`, Central India | 4 physical cores, 32 GB, $0.404/hour. Runs only the live call. Used as an ordinary machine: it was the family with free capacity in India on 29 December 2026 |
| Recording VM | Azure `DC8s_v3`, Central India | 8 physical cores, 64 GB, $0.808/hour. Kept away from the live call. Both machines are off during the build and stay on for the whole review period |
| App hosting | Azure Container Apps and Jobs | Always-on web app, worker runs only when needed |
| Database | Azure PostgreSQL Flexible Server `Standard_D2ds_v5`, Drizzle | Related data, unique rules, transactions. B2s is not available in Central India |
| Files | Azure Blob, private | Two accounts, explained in section 9 |
| Sign-in | Better Auth | Google plus email and password, sessions in our database. The Google button hides itself if no client is configured |
| Email | Resend | Already used in our other projects |
| Speech-to-text | MAI-Transcribe-2 on Azure Central India; MAI-Transcribe-2.5 as fallback | About equal on words in our Hinglish test (11.1% and 11.7% error), but 2 keeps far more English words in English letters. Numbers are in PROJECT_STATUS.md |
| Speech detection | Silero VAD | MIT licence |
| Denoised copy | DeepFilterNet3 | Handles 48 kHz; confirm licence files before use |
| Logs | OpenTelemetry to Application Insights | 5 GB a month free |

## 4. Capture on the device

1. The lobby opens the microphone **once**. The same track feeds the call and the recorder, because running two differently processed streams from one mic is not reliably documented.
2. **Studio** mode turns echo cancellation, noise suppression and auto gain off. It needs headphones, or the other voice leaks in. **Standard** keeps echo cancellation on.
3. An `AudioWorklet` reads samples at 48 kHz and passes them to a Web Worker.
4. The worker writes 5-second pieces (24-bit PCM, about 720 KB) to the browser's private file storage, numbered by exact sample position. Pieces are filed under the signed-in user, so another person on the same computer cannot upload them.
5. An uploader sends each piece to Blob with a short-lived, write-only link. It slows down or pauses when call quality drops, and never deletes a local piece until the server confirms it. Confirmed pieces are removed from the device, and all pieces are removed if consent is withdrawn.
6. While muted, the recorder writes zeros. Time stays correct and nothing said is stored.
7. A reload or device change closes the take and starts a new one. If a second tab takes over the seat, the older tab closes its take first.
8. The screen is kept awake during a call, because a sleeping phone stops the microphone.
9. After a network loss the browser asks the server for the current state. If the call ended or consent was withdrawn meanwhile, it stops at once and drops anything captured after that moment. It also stops by itself after 5 minutes without contact.

The call's own audio is sent as high-quality mono speech with silence-skipping (DTX) off, so the server copy is as good as it can be.

Load: about 1.2 Mbps of upload per speaker, plus video. On weak networks pieces wait on the device and finish after the call.

### Server recording

Two recordings run per call, both started by the web app through LiveKit's `StartEgress`:

| Recording | Settings |
|---|---|
| Dual audio, started first | Audio only. Each participant's identity is pinned to a channel: seat A left, seat B right |
| Video | Both people side by side, 720p |

- **Do not use the "dual channel alternate" setting.** It gives channels out in the order tracks appear, so a reload would put a speaker on the wrong side.
- Egress 1.16 reserves 4 CPUs for each video and 0.5 for audio, and stops accepting work at 80% of the machine. By default that refused the third call's video. Measured peak is 1 CPU per video, so we set `room_composite_cpu_cost` to 1.5 and `audio_room_composite_cpu_cost` to 0.25, just above the measured peaks (1.44 and 0.11). Three calls then record together at about half load. The web app must still retry a refused start.
- Everything runs in Central India: live media, recordings, database and transcription. If the machines ever fall back to Singapore, the consent text must say so before anyone agrees.
- No GPU is needed: video is encoded on the CPU, and transcription runs on Azure's own hardware.
- If a recording is refused or dies, the web app starts a new one with a new file. The timeline joins the parts by their start times.

## 5. Recording states

```mermaid
stateDiagram-v2
  [*] --> none
  none --> starting: both connected, both agreed
  starting --> recording: a source confirms
  recording --> uploading: call ends
  starting --> failed: call ends, nothing captured
  uploading --> processing: all pieces in, or 30 min passed
  processing --> ready
  processing --> partial: audio ready, a later step failed
  processing --> failed: no usable audio
  partial --> processing: retry or late pieces
  ready --> processing: late pieces
  failed --> processing: retry
  starting --> discarded: consent withdrawn
  recording --> discarded: consent withdrawn
  uploading --> discarded: consent withdrawn
  processing --> discarded: consent withdrawn
```

- States only move forward, except on retry or when late pieces complete a track. A late or repeated event cannot move one back.
- `discarded` is final: capture stops, the files are queued for deletion, and recording cannot restart in that conversation. The call itself may continue.
- We do not use LiveKit's "record on room creation", because that would start before consent.
- **The web app starts recording itself**, straight after saving the state. It does not go through the queue, because a queued job can take 30 seconds or more to wake up.
- While nothing has confirmed, the state stays `starting`, the badge says "Not recording yet", and the web app retries every 30 seconds.
- The server tells both browsers to start and stop, so the badge has one source of truth. A person who rejoins is told again.
- **Late pieces:** after 30 minutes the server copy is used so nobody waits. If the missing pieces arrive within 24 hours, the track is rebuilt once from the device audio.
- Which sources are active is stored separately and shown on the badge.

## 6. Processing

The worker runs these steps in order. Each is safe to repeat and writes to a new path, then records the result.

| Step | Does | If it fails |
|---|---|---|
| `assemble` | Checks piece checksums, joins them per take, saves the untouched original | Uses the server channel for the **whole** track; never splices the two |
| `align` | Matches each device track to that speaker's server channel at several points, then corrects start offset and clock drift | Marks alignment unverified and caps the grade at Usable |
| `analyse` | Speech detection and quality measurements | Audio is still released |
| `publish_audio` | Saves aligned WAVs, the stereo file and a small `preview` (M4A) of each voice for the web player; the page can now offer downloads | Retry |
| `transcribe` | Sends each voice, cleans up, merges turns | Fallback engine, then a Retry button |
| `package` | Streams the ZIP straight to Blob, with checksums | Retry |

Denoising runs only on request, as a separate `denoise` step.

**Size matters.** One hour of one voice is about 520 MB as WAV, and a full pack for an hour with video is about 3.5 GB. So:

- The worker gets 2 vCPU and 4 GB of memory, which comes with 8 GB of temporary disk. It reads and writes audio in blocks, never a whole file in memory.
- The ZIP uses the ZIP64 format, stores files without recompressing, and is never written to local disk.
- The page plays `preview` files. WAVs are only for download.
- The job time limit is 60 minutes. A running step renews its lease every minute, so a crashed worker is noticed quickly and a slow one is not mistaken for dead.
- The queue check runs every 15 seconds.

**Why alignment is needed.** Two devices' clocks run at slightly different speeds. A 50 parts-per-million difference becomes 180 ms over an hour. The server heard both people on one clock, so it is the reference.

**Quality measures.** Noise, clipping, dropouts and bandwidth are computed directly. Bandwidth matters because a Bluetooth headset may deliver phone-quality sound inside a 48 kHz file. An optional SQUIM score estimates general quality, but works at 16 kHz, so it is supporting information only.

## 7. Transcription

- One request per speaker, so no speaker guessing is needed.
- **MAI:** Azure fast transcription endpoint, word timestamps on, verbatim style, no fixed language. The conversation's key words are sent as `phraseList`, which this model supports. Keep each file under 2 hours and 250 MB, so a 16 kHz mono FLAC copy is sent.
- **Order:** `mai-transcribe-2` first, `mai-transcribe-2.5` as fallback. Allow 180 seconds per request; our test saw up to 50.
- **English in English letters:** the engines sometimes write "मीटिंग" for "meeting". A clean-up step replaces a word only when it is in our reviewed list or the conversation's key words. It never guesses, and the engine's raw text is kept in `words`.
- **Checks:** drop words where no speech was detected; retry a stretch of speech over 3 seconds with no words; retry if Urdu script appears.
- **Merge:** build turns from words, start a new turn after 0.8 seconds of pause, sort by time, keep overlaps.
- Both engines sit behind one `Transcriber` interface. The language chosen for the conversation is a label, not an instruction to the engine.

**Known risk:** the MAI models are reported as previews and their price may be promotional. Neither always writes English words in English letters, so a clean-up step is needed for FR-4.4. Our test used lectures; real conversation is still untested.

## 8. Sign-in and access

- **Login uses a database session, not a JWT.** The cookie holds a random token (`HttpOnly`, `Secure`, `SameSite=Lax`), so signing out or blocking a user works at once.
- **JWTs are used where they fit:** a 5-minute LiveKit token that allows one person into one room.
- Google asks only for name, email and profile picture. We key on Google's user id, not the email.
- Automatic linking of accounts by email is off. This closes a published account-takeover route.
- Every request finds the conversation *through* the caller's participant row. No row means "not found".

## 9. Files

| Storage account | Holds | Access |
|---|---|---|
| `capture` | Device pieces, originals, results | Managed identity; browsers get short links |
| `egress` | Server recordings only | Account key, held only by the recording VM |

Two accounts exist because Egress needs a full account key, which opens everything in that account.

- Playback links last 10 minutes and download links 60 minutes, since a pack can be several GB. Each covers one file. The player asks for a new one when needed.
- Upload links can only **create** a new file, never read, replace or delete one. Uploading the same piece twice is refused by Blob, which the browser treats as "already there" and confirms.
- Blob allows browser requests (CORS) only from our own address, and allows range requests so seeking works.
- Share pages check the link on every request. A storage link is never the shared link.
- An expired or revoked share stops new storage links at once; one already issued keeps working until it runs out (10 or 60 minutes).

## 10. Reliability

- **Webhooks:** verify the signature on the raw body, store by event id, answer, then process.
- **Queue:** the state change and queue message are written in one transaction (`outbox`), then sent straight away.
- **Ticker:** every 30 seconds the web app resends unsent messages, retries recordings that have not started, ends calls past 60 minutes, and ends calls that have been empty for 2 minutes. Rows are locked, so two copies of the web app cannot both act. Browsers show the 55 and 59 minute warnings from the start time.
- **Reconciler:** every 5 minutes a job checks stuck calls against LiveKit and Blob. This is the safety net behind the webhooks.
- **Database:** daily backups kept 7 days, with a restore tried once before launch. The web app and worker use small connection pools, because small sizes allow few connections.
- **Retries:** timeouts, 429 and 5xx up to 5 times with growing delays. Bad input fails immediately.

| If this fails | Then |
|---|---|
| Call VM | New calls show "Calls are unavailable". Device audio already captured is kept. The VM is rebuilt from Bicep |
| Recording VM | Call continues with device audio; no video; alignment falls back to server timestamps |
| One device's capture | That track comes from the server copy |
| Blob | Pieces wait on the device |
| Database | App shows a maintenance message; a live call carries on and pieces wait on the device |
| Web app restarts in a call | The call and recordings carry on; missed webhooks are repaired by the reconciler |
| Main transcription engine | Fallback engine, then manual retry |
| Email | Google sign-in still works; the page offers "Send again" |

## 11. Logging

Every line has `ts, level, service, event, call_id, participant_id, trace_id`, plus `attempt`, `duration_ms` and `error_code` where relevant. The trace id travels in the queue message, so one search shows the browser, web app and worker together.

- **Events:** consent, join, leave, reconnect, device problem, recording state, pieces missing, each processing step, download, share, delete.
- **Every 15 seconds in a call:** round-trip time, packet loss, jitter, bitrate.
- **Never logged:** audio, transcript text, emails, tokens, passwords, storage or share links, raw webhook bodies, device names.

## 12. Security

- Files private by default; links short-lived; share tokens stored only as hashes.
- Rate limits on sign-in, reset, invite and share routes.
- Secrets in Key Vault. The browser never receives the LiveKit secret or a storage key.
- VMs: the recording VM has no public ports and reaches LiveKit and Redis over a private network. SSH closed by default, automatic security updates, LiveKit versions pinned and patched. Open ports on the call VM: 443, 80 (certificates), TCP 7881, UDP 3478 (relay) and 50000-60000. LiveKit's `caddyl4` shares port 443 by name: `rtc.aryanjaiswal.in` reaches signalling on 7880, and `turn.aryanjaiswal.in` reaches TURN on 5349 with TLS ended at Caddy.
- Next.js image optimisation off, since it is unused and had serious bugs in 2026.
- Content Security Policy that names only our own address, LiveKit and Blob. Titles, names and transcripts are always shown as plain text.
- Download names are cleaned: Hindi letters kept, slashes and control characters removed.
- Share pages: `noindex`, `no-referrer`, `no-store`.

## 13. Deployment

| Name (proposed) | Points to |
|---|---|
| `talk.aryanjaiswal.in` | Web app |
| `rtc.aryanjaiswal.in`, `turn.aryanjaiswal.in` | Call VM |

- New resource group `rg-ch-talk`, Central India, separate from every existing project.
- Infrastructure is written as Bicep, so it can be recreated or deleted in one step.
- Local work uses a local LiveKit server for calls. Recording is tested on the recording VM, since this Mac has 8 GB and no Docker.

## 14. Decisions

| # | Decision | Rejected | Why |
|---|---|---|---|
| 1 | Record on device and server | Server only | Network-compressed audio is weak training data |
| 2 | Self-hosted LiveKit on two Azure VMs | One shared VM, or LiveKit Cloud | All recordings stay in our Azure storage, and recording cannot slow the call |
| 3 | LiveKit | Azure Communication Services | Microsoft retires it as a standalone service on 30 Sep 2028; 16 kHz recordings |
| 4 | Our own thin app | Fork OpenVidu Meet or La Suite Meet | Neither captures lossless device audio, and both bring a stack we don't need |
| 5 | Next.js plus Python worker | Next.js only, or FastAPI for all | Shows real Python in the audio core without splitting sign-in across two services |
| 6 | PostgreSQL | MongoDB, as in past projects | Seats, consent and job states need unique rules and transactions |
| 7 | Transcript after the call | Live captions | Better accuracy and nothing extra in the live path |
| 8 | Keep originals, denoise a copy | Denoise everything | Noise removal can spoil training data |
| 9 | Google plus email sign-in | GitHub sign-in | Speakers are ordinary people who rarely have a GitHub account |
| 10 | Pin each speaker to a channel | Automatic channel order | Automatic order swaps speakers after a reload |

**Patent note.** Descript holds US patents 11,876,850 and 12,342,055 on uploading recordings in pieces and joining them on a server, listed as active until 2040. No Indian filing appeared on the pages read. This is fine to raise as a known risk for a demo, but needs a lawyer before any commercial use, especially in the US.
