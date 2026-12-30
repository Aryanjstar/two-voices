# Two Voices: test plan

**Version:** 1.3 · **Date:** 29 December 2026

Every requirement in the [PRD](./PRD.md) has at least one test here. A slice is done when its section passes. A failed or skipped test is written down, never hidden.

## 1. How we test

| Kind | Tool | Runs |
|---|---|---|
| **U** Unit | Vitest (app), pytest (worker) | Every change |
| **D** Database | Real PostgreSQL, not a fake | Every change |
| **E** Browser | Playwright with two separate Chrome profiles | Every slice |
| **L** Live | The deployed site and real recorder | Every slice from 2 on |
| **M** Manual | A person with real devices | Slices 0, 3 and 6 |

**Fake microphone.** Chrome can play a WAV file as the microphone (`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture`). Two browsers each "speak" a known file, so we can compare what comes out with what went in, automatically.

**What that cannot prove:** echo, headphones, Bluetooth, phone behaviour and real accents. Those need the manual tests.

## 2. Slice 1: sign in and invite

| # | Covers | Kind | Test | Expected |
|---|---|---|---|---|
| 1.1 | FR-1.1 | E, M | New Google user signs in | Lands on `/home` |
| 1.2 | FR-1.1 | D | Google sign-in with an email that already has a password account | Not linked; told to use the password |
| 1.3 | FR-1.1 | E | Google keys missing | Button hidden, email sign-in works |
| 1.4 | FR-1.2 | E | Sign up, verify, sign out, reset password, sign in | Works; old sessions end after the reset |
| 1.5 | FR-1.2 | D | Unverified user creates or joins | `EMAIL_NOT_VERIFIED` |
| 1.6 | FR-1.2 | D | Reset for a known and an unknown email | Same reply |
| 1.7 | FR-1.3 | U | Title of 0, 1, 120 and 121 characters; 51 key words; Hindi title | Only valid ones saved |
| 1.8 | FR-1.4 | D | Two people take seat B at the same instant, 50 times | Always one success, one `CALL_FULL` |
| 1.9 | FR-1.4 | D | Expired, cancelled and invented invite codes | Clear message, no seat taken |
| 1.10 | FR-1.4 | E | Host opens their own invite | Lobby, as host |
| 1.11 | Rule 7 | D | A stranger calls every `/calls/:id` route | `404` every time |
| 1.12 | FR-1.2 | U, D | Passwords of 11, 12, 128 and 129 characters; one missing each kind of character; a known leaked one; each sent straight to sign-up, reset and change | Only valid ones accepted, on all three routes |
| 1.13 | FR-1.2 | D | 11 wrong sign-ins in a minute, spread over two app copies | The 11th gets `429` |
| 1.14 | FR-1.4 | D, E | Partner accepts, closes the tab, opens the same invite again | Back in the same seat, no "full" message |
| 1.15 | FR-1.4 | D | Accepted call never started, clock moved past 7 days | `expired`; neither person can join |
| 1.17 | FR-1.3 | E | WhatsApp, copy message and copy link after creating, Hindi title included | Correct text and link each time |
| 1.18 | FR-1.6 | E | Change name; change password with a second session open; link Google | Name updates, second session ends, Google works |
| 1.19 | Edge | E | Invite opened with an Instagram and a LinkedIn in-app browser user agent | "Open this in Chrome or Safari" shown |
| 1.20 | FR-1.3 | I, E | Host emails the invite; partner, stranger, signed-out person and another site try; bad address; too many; HTML in the name or title | Only the host sends, to one valid address, within the limits. The address is not saved. HTML is escaped |
| 1.21 | FR-1.4 | D | Host waits alone in the call, leaves and returns; then the partner opens the invite | The invite stays open and the partner gets the seat |
| 1.22 | FR-1.4 | E | Signed-out partner opens the link, signs up, confirms by email; host is already in the call | Sees who invited them, joins, reaches the lobby. A signed-in partner goes straight to the lobby |
| 1.16 | FR-1.5 | D, E | Host, partner and a stranger open `/home` | Both participants see the call; the stranger does not |

## 3. Slice 2: call

| # | Covers | Kind | Test | Expected |
|---|---|---|---|---|
| 1.25 | FR-1.4 | D, L | Two invites to the same address | Two separate emails, each with its Join button in view |
| 1.24 | FR-1.4 | D | Someone already in the call opens the link signed out, or on another device | Can sign in and goes back to the lobby |
| 1.23 | FR-1.2, FR-1.4 | D | Google sign-in from an invite succeeds; then fails because the email has a password | Returns to the invite and can join; the failure page still remembers the invite |
| 2.1 | FR-2.1 | E | Mic blocked, then allowed | Join disabled with steps, then enabled |
| 2.2 | FR-2.1 | E | Silent microphone file | Page says it has not heard you; Join still works, so a quiet voice is never locked out |
| 2.3 | FR-2.2 | E | Headphones left at no, then yes | Echo cancellation on, then all processing off |
| 2.4 | FR-2.3 | L | Mute, camera, change device, leave, end for both | Other side updates within 1 second |
| 2.17 | FR-2.6 | E | Partner opens the lobby, then closes it | Host's lobby and dashboard show it within 10 seconds, clear within 20 |
| 2.18 | Design | E | Every page at 360, 390, 820, 1280 and 1720 wide, and 844 by 390 sideways | No sideways scroll, no cut-off labels, call controls always visible |
| 2.15 | FR-2.3 | E | Each of the four camera on/off pairs; then no camera at all | Everyone joins; voices work in all of them |
| 2.16 | FR-2.3 | E | Partner's screen, then partner leaves and returns | "Leave" but no "End for both"; rejoins the live call |
| 2.5 | FR-2.3 | E | Partner calls the end-for-both route | `HOST_ONLY` |
| 2.6 | FR-2.4 | L | Network off for 30 seconds | Call resumes, no reload |
| 2.7 | FR-2.4 | E | Reload; then open a second tab | Same seat; older tab says it was replaced |
| 2.8 | FR-2.5 | D | Call started 60 minutes ago (clock moved) | Ended by the ticker within 30 seconds |
| 2.9 | FR-2.5 | L | A fourth call at capacity | `AT_CAPACITY` in the lobby |
| 2.10 | Edge | L | Both close the tab | A recorded call ends after 2 minutes and its files are prepared. With nothing recorded, the same link still works |
| 2.11 | API | D | Webhook with a bad signature; the same one twice; events out of order | Refused; ignored; state never goes back |
| 2.12 | Section 8 | L | Voice delay in India on Wi-Fi | Number recorded; target under 250 ms |
| 2.13 | FR-2.4 | L | UDP blocked; then everything except port 443 blocked | The call still connects through the relay |
| 2.14 | Section 10 | L | Recorder refuses a start | Retried within 30 seconds; badge never says "Recording" before it is true |

## 4. Slice 3: consent and capture

| # | Covers | Kind | Test | Expected |
|---|---|---|---|---|
| 3.1 | FR-3.1 | E | Read the notice in both languages, agree | Version, language and time stored; both boxes start empty |
| 3.2 | FR-3.1 | E | 18+ not confirmed | Cannot agree to recording |
| 3.3 | Rule 1 | D, L | Every mix of yes, no and no answer | Recording starts only for yes and yes |
| 3.4 | FR-3.2 | L | Both agree, join, and one presses Start | Not recording before the press; "Recording" within 10 seconds after |
| 3.5 | FR-3.2 | L | Recorder switched off | Badge names what is working; device capture continues |
| 3.6 | FR-3.2 | L | No, changed to yes during the call | Recording starts then |
| 3.7 | FR-3.3 | L | Known file spoken for 10 minutes | Stored samples have no gap or repeat |
| 3.8 | FR-3.3 | L | Tab killed mid-call | At most 5 seconds of device audio lost |
| 3.9 | Rule 3 | L | Mute for 20 seconds while the file keeps playing | Exactly zeros on device; silence on the server |
| 3.10 | FR-3.4 | E | Close with pieces waiting, return later | Warning shown; upload resumes |
| 3.11 | FR-3.4 | E | A different user signs in on that browser | Cannot see or upload the waiting pieces |
| 3.12 | FR-3.5 | L | **Partner reloads twice** | Each speaker stays on their own channel |
| 3.13 | FR-3.5 | L | Three calls recorded at once | All videos and audio files complete |
| 3.14 | FR-3.6 | E | 15 seconds of digital silence, unmuted | Warning; none while muted |
| 3.15 | Edge | E | Withdraw consent while the partner is offline | Partner's device stops on reconnect and clears its pieces |
| 3.16 | Edge | E | Device storage full | Notice shown; server copy used |
| 3.17 | API | D | Same piece twice; same number with other content; piece after closing | Accepted; `409`; `UPLOAD_CLOSED` |
| 3.18 | Security | L | Use an upload link to read, replace or delete | Refused |
| 3.19 | FR-3.2 | D, L | Start pressed with an answer missing, with one person away, by a stranger, and by both at once | Refused, refused, 404, and exactly one recording |

## 5. Slice 4: processing

| # | Covers | Kind | Test | Expected |
|---|---|---|---|---|
| 4.1 | FR-4.1 | U | Synthetic pair with a known offset and 50 ppm drift, 60 minutes | Error under 20 ms at start, middle and end |
| 4.2 | FR-4.1 | M | Two laptops, a clap at the start and end | Under 20 ms |
| 4.3 | FR-4.1 | U | Server recording missing | Timestamps used, grade capped at Usable |
| 4.4 | Goal 3 | U | One piece missing from a take | Whole track from the server, never spliced, labelled |
| 4.5 | FR-4.2 | U | Clean, noisy, clipped, phone-bandwidth and leaking samples | Each gets the right grade and reason |
| 4.6 | FR-4.3 | U | Silence and noise only | No speech segments and no words |
| 4.7 | FR-4.4 | L | Public Hindi, Hinglish and English audio | Error rate written down for each engine |
| 4.8 | FR-4.4 | U | Two people talking over each other | Both turns kept and marked |
| 4.9 | FR-4.4 | U | Engine returns Urdu script, 429, 500 or nothing | Retry, then the other engine, then a Retry button |
| 4.10 | Rule 6 | L | Both engines down | Audio still downloads; status `partial` |
| 4.11 | FR-4.5 | U | Denoise requested | New file; checksum of the original unchanged |
| 4.12 | FR-4.6 | L | 20-minute call | Audio within 3 minutes, transcript within 6 |
| 4.13 | FR-4.7 | L | Pieces arrive 40 minutes late | Track rebuilt from device audio, label changes |
| 4.14 | Section 6 | L | 60-minute call with video | Worker stays inside its memory and disk |
| 4.15 | Section 10 | D | Worker killed in the middle of each step | Step runs again; no duplicate files or turns |
| 4.16 | Edge | L | Call of 8 seconds | "Too short", no transcript |

## 6. Slice 5: download and share

| # | Covers | Kind | Test | Expected |
|---|---|---|---|---|
| 5.1 | FR-5.1 | E | Click a line in the middle and near the end | Plays within 0.5 seconds of the right place |
| 5.2 | FR-5.1 | E | Voice-only conversation | Both voices play |
| 5.3 | FR-5.2 | L | Download the pack from a 60-minute call | Opens on Mac and Windows; every checksum matches |
| 5.4 | FR-5.2 | U | Titles with Hindi, `/`, `..` and emoji | Safe, readable names |
| 5.5 | FR-5.2 | U | Check both WAVs | 48 kHz, 24-bit, mono, equal length |
| 5.6 | FR-5.3 | U | Every mix of the two training answers | "NOT FOR TRAINING" unless both said yes |
| 5.7 | FR-5.3 | D | Training consent withdrawn later | Pack rebuilt with the new label |
| 5.8 | FR-5.4 | E | Expired, revoked and invented links | Identical "not available" page |
| 5.9 | FR-5.4 | D | Link without video or without download | Those files refused, even by direct request |
| 5.10 | FR-5.4 | D | Partner creates or revokes a link | `HOST_ONLY` |

## 7. Slice 6: trust and operations

| # | Covers | Kind | Test | Expected |
|---|---|---|---|---|
| 6.1 | FR-6.1 | L | Withdraw after the call | Hidden for both; share link dead at once |
| 6.2 | FR-6.1, 6.2 | D, L | Purge date reached (clock moved) | Files gone from Blob; names and title cleared; consent record kept |
| 6.3 | FR-6.1 | D | Blob delete fails once | Nothing cleared; retried and finished |
| 6.4 | FR-6.2 | E | Open a result | Deletion date shown |
| 6.5 | FR-6.3 | L | Search the logs by one call id | Join to download is visible in order |
| 6.6 | FR-6.3 | L | Search logs for a test email, a spoken phrase and a link | Nothing found |
| 6.7 | FR-6.4 | L | Force a stuck job | Alert email within 20 minutes |
| 6.8 | FR-6.5 | D | Run the account removal command | User and their conversations gone |
| 6.9 | Section 10 | L | Restore last night's database backup to a new server | App starts on it |
| 6.10 | Section 12 | L | Sign-in tried 6 times; script text used as title and name | Limited; shown as plain text |
| 6.11 | Section 8 | E, M | Keyboard only, contrast check, phone width | No blocker |

## 8. Real-device check (manual)

One 10-minute call per row, both people's files checked.

| Device | Setup |
|---|---|
| Mac and Windows, Chrome | Wired headphones, Studio |
| Mac, Safari | Built-in mic, Standard |
| Laptop | Bluetooth headset: must be warned, and the quality report must show the low bandwidth |
| iPhone, Safari | Screen locked for 20 seconds, then a phone call comes in |
| Android, Chrome | Mobile data, moving between networks |

## 9. Final check

Two people on different networks hold a 20-minute Hinglish call on the live site. One reloads in the middle. Both then download two aligned voice files and a transcript with no help. About 30 minutes of such real calls are corrected by hand to give the published error rates.
