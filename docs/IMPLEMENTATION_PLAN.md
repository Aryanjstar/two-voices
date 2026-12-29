# Two Voices: build plan

**Goal:** build the platform in the [PRD](./PRD.md) and run it live on Azure for a 7 to 10 day review.
**Approach:** Next.js app, Python audio worker, self-hosted LiveKit. Every call is recorded losslessly on each device and again on the server.
**Status:** this is the original plan. The README says what is built today.

## 1. Rules for the whole build

1. Do the tasks in order. One task, one branch, one commit or a few. Never start a task while an earlier one has a failing test.
2. For each task: write its tests, watch them fail, build, watch them pass, then run everything again.
3. Test ids such as `1.8` refer to [TEST_PLAN.md](./TEST_PLAN.md). Put the id in the test's name, so `npm test -- -t "1.8"` finds it.
4. If something can't be tested, write that down. Never mark it passed.
5. Stop for a person's decision where a task says **ASK**.
6. When a document and the code disagree, fix one of them in the same commit. Don't leave both.

## 2. Layout and names

```text
web/                 Next.js 16, TypeScript strict, App Router
  src/app/           pages and api routes, thin
  src/server/        auth.ts, db/, calls/, recording/, storage/, livekit/, jobs/, log.ts
  src/capture/       browser recorder: worklet.ts, writer.worker.ts, store.ts, uploader.ts, recorder.ts
  src/ui/            components built from design/tokens.css
  tests/             unit and database tests (Vitest)
  e2e/               Playwright
worker/              Python 3.12: talk_worker/{main,assemble,align,analyse,publish,transcribe,package,denoise,purge}.py, tests/
infra/               media.bicep (exists), app.bicep, deploy-media.sh, media-power.sh, deploy-app.sh
design/              reference screens; don't edit
proof/               working examples of the hard calls; copy from these, don't import them
```

| Setting | Where it comes from |
|---|---|
| `DATABASE_URL`, `WORKER_DATABASE_URL` | Key Vault `database-url`, `worker-database-url` |
| `BETTER_AUTH_SECRET` | Key Vault `auth-secret`, new random value |
| `BETTER_AUTH_URL`, `APP_URL` | `https://talk.aryanjaiswal.in`; locally `http://localhost:3000` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Key Vault `google-client-id`, `google-client-secret` (**exist**) |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | `wss://` + call host; `chtalk`; Key Vault `livekit-secret` (**exists**) |
| `CAPTURE_ACCOUNT`, `EGRESS_ACCOUNT` | Storage account names. The app uses its managed identity, never a key |
| `SPEECH_ENDPOINT` | Endpoint of `ch-talk-speech`, managed identity |
| `RESEND_API_KEY`, `EMAIL_FROM` | Key Vault `resend-api-key`. **ASK** |

Read all settings through one Zod-checked file, `web/src/server/env.ts`. The app must refuse to start if a required one is missing.

**Versions, the same on this Mac, in CI and on Azure:** Node 22 (`.nvmrc`; run `nvm use` in every new terminal, because the default here is Node 23, which Vitest and ESLint don't support), PostgreSQL 17, Python 3.12 through `uv`. Install what is missing when a task first needs it: `postgresql@17` (task 1), `livekit` (task 6), Python 3.12 (task 12). Leave the existing PostgreSQL 14 alone; other projects may use it.

**This Mac has 8 GB of memory and no Docker.** Use Homebrew PostgreSQL and `livekit-server --dev` for local work, one dev server at a time, and stop what you start. Build container images with `az acr build`.

## 3. Tasks

### Slice 1: sign in and invite

#### [x] Task 1. App skeleton, database, health, logging
- **Create:** `web/`, the landing page from `design/landing.html`, shared parts from `design/components.css`, `env.ts`, `server/db/schema.ts` (all slice 1 tables in [DATABASE.md](./DATABASE.md)), first migration, `server/log.ts`, `GET /api/health`, `.github/workflows/ci.yml` (lint, types, unit, database tests against a PostgreSQL service).
- **Provides:** `db`; `log(event: string, fields: LogFields): void`; `apiError(code: ErrorCode, reason?: string): Response`.
- `log` accepts only known field names. Test: passing `email`, `token`, `url` or `text` throws in tests and is dropped in production.
- Set security headers and the Content Security Policy here ([ARCHITECTURE.md](./ARCHITECTURE.md) section 12), and `images: { unoptimized: true }`.
- **Done when:** CI is green, and `/api/health` returns `{"ok":true}`.

#### [x] Task 2. Sign-in
- **Create:** `server/auth.ts`, `/api/auth/[...all]`, `/sign-in`, account menu, `/privacy`.
- **Provides:** `requireUser(req): Promise<User>`, `requireVerifiedUser(req): Promise<User>`.
- Better Auth settings that matter: database sessions; `account.accountLinking.disableImplicitLinking: true`; `emailAndPassword.requireEmailVerification: true`; `minPasswordLength: 12`, `maxPasswordLength: 128`; `revokeSessionsOnPasswordReset: true`; Google scopes `openid email profile` only. Adding a scope or a logo would trigger Google's review.
- **Provides:** `passwordProblems(password: string): PasswordProblem[]` in `server/password.ts`, shared by the form and the server. `PasswordProblem` is `too_short | too_long | no_lower | no_upper | no_number | no_symbol`. Better Auth checks length only, so run this in a `hooks.before` for `/sign-up/email`, `/reset-password` and `/change-password`, returning `WEAK_PASSWORD`.
- Add Better Auth's `haveIBeenPwned()` plugin. It is free and sends only the first 5 characters of a hash, never the password. If that service is down, show "We couldn't check this password. Try again." Use a stub in tests. Keep Better Auth's built-in `scrypt` hashing.
- Rate limits: `rateLimit.storage: "database"`, because two app copies don't share memory; sign-in 10 per minute per address. Set the client address header for Container Apps, or every visitor looks like one address.
- **Build from** `design/`: `sign-in`, `sign-up`, `check-email`, `reset`, `account`, `privacy`. The two-seat picture on the right is decoration; hide it on phones.
- Do not store Google access tokens. Google's redirect addresses are already registered for localhost and the live site.
- **ASK** for the Resend key and which verified sending domain to use. Until then print the email link to the local terminal, in development only.
- **Tests:** 1.1 to 1.6, 1.12, 1.13, 1.18, 6.10.

#### [x] Task 3. Create, invite, home
- **Create:** `server/calls/service.ts`, the slice 1 routes in [API.md](./API.md), `/home`, `/new`, `/j/[code]`, a lobby placeholder.
- **Provides:** `createCall(userId, input)`, `acceptInvite(userId, code)`, `getCallFor(userId, callId): Promise<CallView | null>`. **Every later route reads a call through `getCallFor`.**
- **Build from** `design/`: `home`, `home-empty`, `new`, `invite-ready`, `invite`, `link-problem`. The "is in the lobby" banner on `home` waits for task 7.
- `acceptInvite` returns the same call when a participant opens the link again. A call still `open` after 7 days becomes `expired`: check it on read now, and let the task 6 ticker update the row.
- `acceptInvite` locks the call row, then inserts the seat. The unique rules decide a race, not an earlier read.
- **Tests:** 1.7 to 1.11, 1.14 to 1.17, 1.19.

#### [x] Task 4. Put it online
- **Create:** `infra/app.bicep`, `infra/deploy-app.sh`: container registry, Container Apps environment, web app (0.5 vCPU, 1 GB, minimum 2 copies), PostgreSQL `Standard_D2ds_v5`, `capture` storage account, queue, Application Insights, managed identities. Region Central India, group `rg-ch-talk`. B2s was the first choice; Azure refused it in Central India (`SkuNotAvailable`, Burstable unavailable).
- PostgreSQL needs TLS and accepts connections only from Azure services and the developer's address.
- **ASK** before adding DNS. Records: `talk` (CNAME to the web app, plus its `asuid` TXT record) and `rtc`, `turn` (A records to the call machine's IP). Name servers are `nsone.net`, which usually means the zone is managed in Netlify; check there.
- **Done when:** 1.1 and 1.4 pass on the live address with a second account.

### Slice 2: the call

#### [x] Task 5. Media machines ready
- Run `APP_URL=https://talk.aryanjaiswal.in ./infra/deploy-media.sh`. Startup settings apply only to new machines, so delete the two VMs first.
- Add the relay over TLS for networks that allow only port 443: replace the `caddy` container with LiveKit's `livekit/caddyl4`, routing by name. `turn.` goes to LiveKit's TURN port 5349 with `external_tls: true`; `rtc.` goes to 7880.
- **Tests:** 2.13. The simple two-browser proof is `proof/call.mjs`.

#### [x] Task 6. Room token, webhooks, ticker
- **Create:** `POST /calls/:id/token`, `POST /calls/:id/end`, `POST /calls/:id/client-events`, `POST /webhooks/livekit`, `server/livekit/client.ts`, `server/jobs/ticker.ts`.
- **Provides:** `applyCallEvent(callId, event): Promise<void>`, the only function that changes `calls.status`.
- Token: identity is the **participant id**, one room, 5 minutes, `canPublishData: false`. Verify a webhook against the raw body, store its id, then act.
- The ticker runs every 30 seconds in the web app and takes rows with `FOR UPDATE SKIP LOCKED`.
- **Tests:** 2.5, 2.8, 2.10, 2.11.

#### [ ] Task 7. Lobby and call screens
- **Build** `/c/[id]/lobby` and `/c/[id]/call` from `design/`: `lobby`, `lobby-partner`, `lobby-mic-blocked`, `call`, `call-partner`, `call-waiting`, `call-reconnecting`, `call-not-recording`, `call-end`. Add `POST /calls/:id/presence` and the lobby banner on `/home`. Consent stays hidden until task 8. The host sees "Leave" and "End for both"; the partner sees only "Leave". No camera is never an error.
- Open the microphone **once** and publish that same track, with DTX off and the high-quality mono speech setting. Studio: `echoCancellation`, `noiseSuppression` and `autoGainControl` all `false`. Standard: only echo cancellation on. Read back `track.getSettings()` and store what the browser really applied.
- Handle LiveKit's duplicate-identity disconnect: "You opened this call in another tab."
- **Tests:** 2.1 to 2.4, 2.6, 2.7, 2.9, 2.12, 2.15 to 2.18.

### Slice 3: consent and capture

#### [x] Task 8. Consent
- **Create:** the notice in English and Hindi as versioned files in `web/content/consent/`, `POST /calls/:id/consents`.
- **Provides:** `bothAgreed(tx, callId): Promise<boolean>`, using the newest row per person.
- **ASK:** a Hindi speaker reads the Hindi text before launch.
- **Tests:** 3.1, 3.2, 3.3 (database part).

#### [ ] Task 9. Server recording
- **Create:** `server/recording/service.ts`.
- **Provides:** `startRecording(callId)`, `stopRecording(callId)`, `applyRecordingEvent(callId, event)`, the only function that changes `recording_status`.
- Copy the request shape in `proof/call.mjs`: `StartEgress` with an `AudioRoute` per participant id, seat A `LEFT`, seat B `RIGHT`. Audio first, then video. Save `starting`, commit, and only then call LiveKit.
- `DUAL_CHANNEL_ALTERNATE` must not appear anywhere in the code.
- LiveKit refuses with "not enough CPU" or a timeout when busy. The ticker retries every 30 seconds with a **new** path.
- **Tests:** 3.3 to 3.6, 3.12, 3.13, 2.14.

#### [ ] Task 10. On-device recorder
- **Create:** `web/src/capture/*`.
- **Provides:** `class TakeRecorder { start(track, takeId); setMuted(m: boolean); stop(): Promise<{ chunkCount: number; frameCount: number }> }`.
- `AudioContext({ sampleRate: 48000 })`. The worklet posts Float32 blocks to a Web Worker, which writes 24-bit little-endian pieces of exactly 240,000 frames; the last may be shorter. Files live in the browser's private storage under `/{userId}/{takeId}/{seq}`.
- Sample positions come from a counter in the worklet, never from the clock. A block missed by the browser is written as zeros and counted.
- **Tests:** 3.7, 3.8, 3.9, 3.14, 3.16. Unit: 24-bit rounding at -1, 0 and 1; pieces join back to the exact input.

#### [ ] Task 11. Upload and resume
- **Create:** take routes, `server/storage/sas.ts`, `capture/uploader.ts`.
- Links are user-delegation SAS with permission **create only**, one file each, 15 minutes. Browser storage access (CORS) is limited to our own address and `PUT`.
- Delete a local piece only after the server confirms it. Pause uploads while the call's connection quality is poor. On opening the site, resume pieces belonging to the signed-in user only.
- **Tests:** 3.10, 3.11, 3.15, 3.17, 3.18.

### Slice 4: processing

#### [ ] Task 12. Worker frame
- **Create:** `worker/`, a Container Apps Job (2 vCPU, 4 GB, started by the queue, 60 minute limit), `outbox` sender, `jobs` table use.
- **Provides:** `run_step(call_id: UUID, step: str) -> None`: claim, renew the lease each minute, run, save outputs and queue the next step in one transaction.
- **Tests:** 4.15.

#### [ ] Task 13. Assemble and align
- **Provides:** `assemble(take) -> Path`; `estimate_alignment(device, reference, sr) -> Alignment(offset_ms, drift_ppm, residual_ms)`; `apply_alignment(...)`.
- Method: filter both to 300-3400 Hz, compare 20-second windows containing speech every 2 minutes using GCC-PHAT, drop weak matches, fit a straight line (offset and drift) with a robust fit, then resample once. The **server** channel is the reference.
- Work in blocks. Never load a full hour into memory.
- **Tests:** 4.1, 4.3, 4.4, 4.14, 5.5.

#### [ ] Task 14. Quality and playable audio
- Silero VAD at 16 kHz for speech. First thresholds, kept in one file as provisional: **Ready** SNR at least 25 dB, clipped samples under 0.01%, bandwidth at least 12 kHz, dropouts under 0.1%, leakage at least 30 dB below the speaker. **Usable** 15 dB, 0.1%, 7 kHz, 1%, 15 dB. Otherwise **Re-record**. Unverified alignment or a server copy caps the grade at Usable.
- Publish audio before transcription starts.
- **Tests:** 4.5, 4.6, 4.16.

#### [ ] Task 15. Transcript
- **Provides:** `class Transcriber(Protocol): def transcribe(self, audio: Path, key_words: list[str]) -> list[Word]`, with `Word(text, start_ms, end_ms)`.
- Copy the request in `proof/stt.py`. `mai-transcribe-2` first, `mai-transcribe-2.5` second. Time limit 180 seconds, at most 3 requests at once.
- English spelling: a reviewed list in `worker/talk_worker/latin_words.tsv` maps Devanagari to English. Replace whole words only. Start with the 200 most common from our test data; leave out anything that is also a Hindi word.
- **Tests:** 4.7 to 4.10. For 4.7 write strict error, script-tolerant error and the share of English words in English letters.

#### [ ] Task 16. Result page and late pieces
- **Create:** `/c/[id]` result page, `GET /calls/:id/progress`, `GET /calls/:id/transcript`, `POST /calls/:id/retry`, and `POST /files/:id/url` for `play` only.
- **Build from** `design/`: `saving`, `processing`, `result`, `result-partner`. Leave out Share, Downloads and choices until tasks 17 to 19. Play the two `preview` files with one shared clock. Poll progress every 3 seconds and stop when finished.
- **Tests:** 4.2 (**ASK**, needs two laptops), 4.12, 4.13, 5.1, 5.2.

### Slice 5: download and share

#### [ ] Task 17. Downloads and pack
- **Create:** the `download` purpose of `POST /files/:id/url`, `POST /calls/:id/denoise`, the pack step.
- Stream the ZIP (ZIP64, no compression) straight to Blob. Contents are listed in PRD section 7.
- **Tests:** 5.3 to 5.7, 4.11.

#### [ ] Task 18. Share links
- **Build from** `design/share.html` and `design/shared.html`.
- **Create:** the share routes in [API.md](./API.md) and `/s/[token]`.
- **Provides:** `resolveShare(token): Promise<ShareView | null>`. Unknown, expired and revoked all return `null` and show one identical page.
- **Tests:** 5.8 to 5.10.

### Slice 6: hardening and hand-in

#### [ ] Task 19. Delete, purge, alerts, reconciler
- **Build from** `design/withdraw.html` and `design/delete.html`.
- **Create:** `DELETE /calls/:id`, the nightly purge, alerts, and a reconciler that compares our rows with LiveKit and storage.
- Files first, then rows. Alert when a recording or job is stuck for 15 minutes.
- **Tests:** 6.1 to 6.9.

#### [ ] Task 20. Accessibility and devices
- **Tests:** 6.11 and the device table in TEST_PLAN section 8. **ASK:** phone tests on real devices.

#### [ ] Task 21. Launch check
- Machines on (`./infra/media-power.sh on`) **at least a day before** the link is sent, and left on for the whole review. Azure can run out of free machines, so switching them off in between risks them not starting again. Fallback: the Singapore command at the top of `deploy-media.sh`; update the consent text if used.
- **ASK:** two people do the final 20-minute call and about 30 minutes of real speech, then publish the error rates.
- Record a 2 to 3 minute demo video: invite, consent, call, one reload, result, download.
- Write down the hours spent.

## 4. Most likely to go wrong

| Situation | A reasonable person expects | Test it in |
|---|---|---|
| Laptop sleeps or the tab is in the background for a while | Recording continues, or the gap is marked and the server copy is used | Task 10 |
| Headset unplugged mid-sentence | Capture moves to the new mic as a new take; nobody is swapped | Task 10 |
| Both people press "Join" within the same second | Exactly one recording starts | Task 9 |
| Browser gives 44.1 kHz or refuses 48 kHz | The page says so, and the file is never labelled 48 kHz wrongly | Task 10 |
| Partner joins from a phone that locks | Call returns on unlock; track is labelled lower quality | Task 20 |

## 5. Never do this

- Start a recording before both people agree, or show "Recording" before the server confirms it.
- Replace the on-device recorder with `MediaRecorder`. It compresses the voice.
- Apply noise removal, volume levelling or trimming to the original files.
- Join device audio and server audio inside one track.
- Trust a user id, seat or role sent by the browser.
- Put a secret, `.env` file, recording, transcript or real email in git, logs or test names.
- Skip, loosen or delete a failing test to get past it. Mocking the thing being tested counts.
- Add a paid service, a new cloud provider, a chatbot, live captions or anything else under "Later" in PRODUCT.md.
- Touch Azure resources outside `rg-ch-talk`.

## 6. Known risks

| Risk | Answer |
|---|---|
| Machines don't start in Central India | Turn on a day early, leave on, Singapore fallback |
| Echo without headphones | Lobby question, Standard mode, measured leakage |
| iPhone pauses audio when locked | Server copy, clear label, desktop recommended |
| Hinglish accuracy on real talk is unknown | Measure on real calls before quoting any number |
| Descript's US patents on chunked upload | Lawyer before commercial use |
