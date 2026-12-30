# Two Voices

Two people sign in, talk over video or voice, and get the whole conversation afterwards: each voice in its own file, the video, and a transcript in Hindi, Hinglish or English.

**Live:** https://talk.aryanjaiswal.in

## What happens in a call

1. The host signs in with Google or email, names the conversation and sends one link, by email from the app, on WhatsApp or anywhere else.
2. The other person opens the link and signs in. A third person can't join.
3. In the lobby both check their microphone and agree to be recorded. Nothing is recorded until both agree and one of them presses Start recording.
4. They talk, with mute, camera, leave and end for both. "Recording" shows only once the server confirms it.
5. After the call, the result page plays the conversation, shows who said what and when, and offers every file: two separate voices, both together, video, transcript (TXT, SRT, JSON) or one ZIP.
6. The host can share it with a link that expires, or delete it.

## How it is built

| Part | Choice |
|---|---|
| Web app and API | Next.js, TypeScript, Better Auth, Drizzle, PostgreSQL |
| Calls | Self-hosted LiveKit, with a relay for strict networks |
| Recording | LiveKit Egress: one stereo file with a person on each side, plus the video |
| Processing | ffmpeg splits the voices, checks quality and builds the ZIP |
| Transcript | Azure Speech, run on each voice alone, so the speaker is always known |
| Hosting | Azure, Central India. Private storage with short-lived links, secrets in Key Vault |

Every conversation is checked against the signed-in person on the server. Anyone else gets a 404. Call events are logged with ids only, never names, audio or text.

## Tested

- One script, `web/e2e/full-call.mjs`, runs a whole two-person call: sign up, agree, talk, record, end, play, download every file.
- Three calls at once for 11 minutes, all recorded and processed. One person lost their network for 8 seconds and the recording carried on.
- A call with one person on a phone-sized touch screen. Real phones are not tested yet.
- Unit and database tests with Vitest, browser tests with Playwright, all in `web`. GitHub runs the type check, lint and Vitest on every push.

## Known limits

- The downloaded WAV files come from the server recording, which travels as Opus. A lossless recorder on each device is written but switched off until its files are merged in.
- The bandwidth figure in the quality report is an estimate.
- A call ends after 60 minutes.

## Run it

Needs Node 22, PostgreSQL 17 and ffmpeg. Copy `.env.example` to `web/.env.local`, then:

```bash
cd web && npm install && npm run db:migrate && npm run dev
```

## Read more

[Product](docs/PRODUCT.md), [requirements](docs/PRD.md), [how other platforms do it](docs/RESEARCH.md), [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [API](docs/API.md), [design](docs/DESIGN.md), [test plan](docs/TEST_PLAN.md), [build plan](docs/IMPLEMENTATION_PLAN.md).
