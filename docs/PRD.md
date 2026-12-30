# Two Voices: Product Requirements Document

**Version:** 1.3 · **Date:** 29 December 2026
**Audience:** anyone building or reviewing a slice

| Document | Job |
|---|---|
| [PRODUCT.md](./PRODUCT.md) | Vision, pages, build order |
| This file | Requirements and acceptance checks (AC) |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | System design |
| [DATABASE.md](./DATABASE.md) | Tables and rules |
| [API.md](./API.md) | Routes |
| [DESIGN.md](./DESIGN.md) | Look, wording and screen states |
| [TEST_PLAN.md](./TEST_PLAN.md) | Test cases for every requirement |
| [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) | Proof tests, order, cost |
| [Research report](./RESEARCH.md) | Evidence and sources |

## 1. Problem

Speech-AI companies need natural conversation, but ordinary meeting tools give them the wrong thing. They mix both voices into one compressed track and apply noise removal, which loses overlaps and changes the sound. The collector then has no easy way to know if a sample is usable, or to prove both speakers agreed.

## 2. Goals

1. Two signed-in people can talk over video or voice in a browser.
2. Each voice is saved as its own 48 kHz WAV, time-aligned with the other.
3. A closed tab, reload or network drop does not lose the conversation.
4. Hindi, Hinglish and English are transcribed with speaker names and times.
5. Every sample carries a quality grade with plain reasons.
6. The result can be downloaded or shared once the call ends.
7. Every step is logged, so a failure can be traced from one call id.

**Not goals in v1:** everything under "Later" in PRODUCT.md. There is no text-to-speech, because no bot speaks. The recording notice is on screen.

## 3. Rules that do not bend

1. No recording starts until **both** people have agreed to recording.
2. AI-training consent is a separate, unticked choice. Refusing it does not block the call.
3. Muted means not captured. Muted time is stored as silence.
4. The original audio is never altered. Aligned and denoised versions are separate files.
5. "Recording" shows only when the system has confirmed it, never just because a button was pressed.
6. A failed transcript never blocks the audio download.
7. A person only sees conversations they took part in. Any other id looks like "not found".

## 4. Core objects

| Object | Is | Is not |
|---|---|---|
| Conversation (`call`) | One planned talk between two seats | A reusable meeting room |
| Participant | A signed-in user in seat A (host) or B (partner) | A guest |
| Consent | One person's decision for one purpose | A blanket agreement |
| Take | One unbroken stretch of on-device recording | The whole call; a reload starts a new take |
| Server recording | Backup audio and the watchable video | The main audio source |
| Track | The final aligned audio of one speaker | The raw capture |
| Quality report | Measurements, grade and reasons per speaker | A promise that a buyer will accept it |
| Transcript | Time-ordered turns from both tracks | Human-corrected text |
| Sample pack | One ZIP with audio, transcript, quality and consent facts | A public dataset |
| Share link | A secret, expiring link to one result | A public page |

## 5. Journeys

**J1, collecting a sample.** The host creates "Food in Delhi, Hinglish" and sends the link on WhatsApp. The partner signs in with Google and lands in the lobby. Both agree to recording and to AI training, confirm headphones, and pass the mic check. They talk for 20 minutes. The result page shows each voice graded "Ready", and the host downloads the pack.

**J2, bad network.** The partner's Wi-Fi drops for 40 seconds. The host sees "Reconnecting". The partner's device keeps recording and uploads the backlog later. The final track has no hole.

**J3, closed tab.** The partner closes the laptop as soon as the call ends. Any missing pieces upload when they next open the site on that browser. If they don't within 30 minutes, the server backup is used and the track is labelled "Server copy".

**J4, someone says no.** The partner declines recording. The call can go ahead, with "Not recording" shown throughout and nothing stored.

**J5, change of mind.** A week later the partner withdraws consent. The result is hidden from everyone, share links stop working, and the files are queued for deletion.

## 6. Requirements

### Slice 1: sign in and invite

**FR-1.1 Google sign-in.** Open to anyone with a Google account. AC: a new Google user reaches `/home`. If an email-and-password account already uses that address, it is **not** linked automatically; the person signs in with the password and links Google from their account menu. If Google is not configured, the button is hidden and email sign-in works alone.

**FR-1.2 Email and password.** Verification and reset by email. A new password needs at least **12 characters** (maximum 128) with a small letter, a capital letter, a number and a symbol, and must not appear in a public list of leaked passwords. The rules show under the field and tick off as the person types. AC: the server applies the same rules on sign-up, reset and change, whatever the browser sent; too many sign-in attempts are slowed down; an unverified account cannot create or join a conversation. Sign-in and reset messages do not reveal whether an account exists.

**FR-1.3 Create.** Title, type (speech sample or interview), language (Hindi, Hinglish, English), optional topic and up to 50 key words. After saving, the host sees a ready-written message with the link, and can have it emailed to their partner, send it on WhatsApp (a plain `wa.me` link), copy the message, or copy the link alone. AC: the invite link can be copied straight away; the message names the title and language and contains no personal details. The topic is shown to both people during the call.

**FR-1.4 Invite.** The first signed-in person other than the host takes seat B. AC: a third person sees "This conversation is full". The invite works **more than once for the two people in the call**: opening it again takes them back to the lobby, the call or the result. Both can join whenever they like, but the call must **start within 7 days** of being created; after that it expires, even if the partner had accepted. If the wrong person took the seat, the host cancels and makes a new conversation.

**FR-1.5 Dashboard.** `/home` lists every conversation the person hosted or joined, newest first, with title, partner, date, length and status. Opening one shows its recording, transcript and downloads. AC: host and partner both see the same conversation; nobody else does; an unstarted one offers "Copy link" to the host; each finished one shows the date its files will be deleted (FR-6.2).

**FR-1.6 Account page.** Change name or password, link Google, sign out. AC: a changed name is used in new calls; a password change ends the person's other sessions.

### Slice 2: call

**FR-2.6 Who is there.** The lobby and dashboard say when the other person is in the lobby. AC: shown within 10 seconds of arriving and gone within 20 seconds of closing the page. Before the partner accepts, the host sees "Nobody has joined yet".

**FR-2.1 Lobby check.** Camera preview, live mic level, device choice, and fix-it steps when permission is blocked. AC: with a blocked mic, Join stays disabled and the page says what to do. With a silent mic, the page says it has not heard you, but Join still works.

**FR-2.2 Headphones.** The lobby asks about headphones, with "No" chosen first so nobody hears an echo. AC: "Yes" selects **Studio** capture (no echo, noise or volume processing). "No" selects **Standard** (echo cancellation on), and the report says so. A likely Bluetooth microphone gets a warning, since it often lowers audio quality.

**FR-2.3 Call controls.** Host and partner have the same mute, camera and device controls, each for themselves only; neither can unmute the other or turn on their camera. Either can **leave**, and rejoin while the call is live. Only the host has **End for both**. Camera on or off is chosen in the lobby and can change at any time; one person can use video while the other uses voice only. A missing or blocked camera never blocks joining. AC: the other person sees a mute or camera change within one second on a good connection.

**FR-2.4 Reconnect.** AC: after a 30-second network loss, the call resumes without a page reload. A reload returns the person to the same seat.

**FR-2.5 Limits.** AC: the call ends at 60 minutes, with warnings at 55 and 59. If the server is at capacity, the lobby says so before anyone joins.

### Slice 3: consent and capture

**FR-3.1 Consent.** Shown in English and Hindi: what is recorded, why, who can see it, how long it is kept, how to withdraw, and that copies already downloaded cannot be called back. Two separate choices: recording, and AI training. The person also confirms they are 18 or older. AC: each decision is stored with the notice version, language and time.

**FR-3.2 Start.** Recording never starts by itself. Once both are connected and both agreed, either person can press **Start recording**. AC: the button is disabled with the reason until then, and the badge reaches "Recording" within 10 seconds of the press. The badge reads "Starting", then "Recording" when the server recording and both devices confirm. If only some sources work, it says which.

**FR-3.3 On-device capture.** Uncompressed 48 kHz mono audio is written to the browser's storage in 5-second pieces and uploaded during the call. AC: call audio takes priority over uploads on a weak network, and a page crash loses at most 5 seconds.

**FR-3.4 Finish upload.** AC: after the call the page shows upload progress and warns before closing. Returning later in the same browser resumes it.

**FR-3.5 Server backup.** A combined 720p MP4, and an audio file with one speaker per channel. AC: if either person's device capture fails, their track is still delivered from the backup, on the correct channel even if they reloaded.

**FR-3.6 Silent mic.** AC: 15 seconds of digital silence from an unmuted mic shows that person a warning.

### Slice 4: processing

**FR-4.1 Assemble and align.** AC: both tracks are the same length, start at the same instant, and stay within **20 ms** of each other across a 60-minute test call.

**FR-4.2 Quality report.** Per speaker: speech minutes, noise level (SNR), clipping, loudness, true audio bandwidth, dropouts, and how much of the other voice leaks in. For the call: overlap and turn count. AC: a grade of **Ready**, **Usable** or **Re-record**, with reasons in plain words. Thresholds start as provisional and are set from the proof tests.

**FR-4.3 Speech detection (VAD).** AC: speech segments with start and end times are in the pack, and no transcript words sit where no speech was found.

**FR-4.4 Transcript.** Each speaker is transcribed separately, then merged by time with overlaps kept. AC: Hindi appears in Devanagari. English words on the reviewed list or in the key words appear in English letters; others may appear in Devanagari, and the measured share is published. Urdu-script output triggers a retry. Status and errors are visible, with a Retry button.

**FR-4.5 Denoised copy.** Optional, made on request. AC: clearly labelled "Denoised copy"; the original stays the default download.

**FR-4.6 Speed.** AC: for a 20-minute call with uploads complete, audio is downloadable within 3 minutes and the transcript within 6. Both are targets to confirm in slice 0.

**FR-4.7 Late audio.** AC: if a speaker's missing pieces arrive within 24 hours, the "Server copy" track is replaced by the device audio and the label changes.

### Slice 5: download and share

**FR-5.1 Result page.** Play video or either voice, with the transcript following along. Clicking a line jumps to it. AC: a click starts playback within 0.5 seconds of that line's start time, and a conversation with no video still plays both voices.

**FR-5.2 Downloads.** Each voice (WAV), both voices in one stereo WAV, video (MP4), transcript (TXT, SRT, JSON), or everything as a sample pack. AC: file names contain the date and conversation title, Hindi titles are kept, seeking works in the player, and playing never needs the full WAV.

**FR-5.3 Training label.** AC: the pack states whether both people agreed to AI training. Without both, the file name and manifest say "NOT FOR TRAINING".

**FR-5.4 Share link.** The host picks what is included, whether downloading is allowed, and an expiry (default 7 days, maximum 30). AC: a revoked, expired or wrong link shows the same "not available" page.

### Slice 6: trust and operations

**FR-6.1 Withdraw and delete.** AC: pages and share links stop at once. A file link already open can last up to 60 minutes. Files are purged after 7 days. A record that deletion happened is kept without any content.

**FR-6.2 Retention.** Default 90 days, configurable. AC: the result page shows the deletion date.

**FR-6.3 Logging.** AC: from one call id we can see joins, drops, network quality, recording, upload, processing and downloads. Audio, transcript text, emails, tokens and links never appear in logs.

**FR-6.4 Alerts.** AC: a recording or job stuck longer than 15 minutes raises an alert.

**FR-6.5 Account removal.** The privacy page gives a contact address. AC: the owner can remove a user's account and their conversations with one documented command.

## 7. Sample pack

```text
2026-12-29_food-in-delhi/
  speaker_a.wav            48 kHz, 24-bit file, mono, original sound, aligned
  speaker_b.wav            same length as speaker_a.wav
  conversation_stereo.wav  A on the left, B on the right
  conversation.mp4         video, for viewing
  transcript.json .txt .srt
  speech_segments.json     from speech detection
  quality.json
  manifest.json            language, capture mode, source, consent, checksums, tool versions
```

Speech-data sellers commonly list 48 kHz / 24-bit WAV, one track per speaker, with no processing. That comes from vendor pages, not a published standard or any one buyer's specification. Browsers may only supply 16-bit detail inside the 24-bit file, so the manifest describes the format, not studio quality.

## 8. Non-functional

| Area | Requirement |
|---|---|
| Devices | Full support: current Chrome and Edge on desktop. Tested support: Safari on iPhone and Mac, Chrome on Android. Phones are labelled lower quality |
| Voice delay | Target under 250 ms between two people in India on Wi-Fi; measured, not assumed |
| Capacity | Three recorded calls at once |
| Language | Interface in English; consent in English and Hindi |
| Time | Stored in UTC, shown in the viewer's time zone |
| Accessibility | Keyboard use, visible focus, WCAG AA contrast, controls not identified by colour alone |

## 9. Edge cases

| Case | Behaviour |
|---|---|
| Host opens their own invite link | Goes to the lobby as host |
| Same person joins from two tabs | The newer tab takes over; the older one says so |
| Both leave without ending | The call ends after 2 minutes |
| One person never returns | The other keeps waiting or leaves. Two minutes after the last person leaves, the call ends and what was recorded is processed |
| Consent withdrawn during the call | Recording stops at once, everything captured is queued for deletion, and the call may continue unrecorded |
| Device storage is full | Capture falls back to the server backup, with a notice |
| Offline for more than 5 minutes | Device capture stops by itself; the rest comes from the server copy |
| Recorder busy | Voice recording is kept first; the page says video is unavailable |
| Call under 10 seconds | Kept, marked "Too short", no transcript |
| Invite opened inside another app's browser (Instagram, LinkedIn) | Google blocks sign-in there. The page says "Open this in Chrome or Safari" with a Copy link button |
| Browser lacks required features | The lobby names a browser that works |

## 10. Success

**v1 is complete when** two people on different networks finish a 20-minute Hinglish conversation on the live site, one of them reloads mid-call, and both can then download two aligned voice files and a transcript without help.

**Accuracy is reported, not claimed.** Early numbers come from public test audio. Before launch we correct about 30 minutes of real calls made on the platform, 10 minutes each in Hindi, Hinglish and English, and publish the error rate for each.

## 11. Legal note

Not legal advice. India's DPDP rules on notice, security and deletion are expected to apply from about May 2027. A lawyer should review the consent text, the rule on keeping data for a year, and any sale of recordings before real speakers are recruited.
