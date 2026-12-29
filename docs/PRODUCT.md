# Two Voices: product spec

**Tagline:** Two people talk. You get a clean recording of each voice and an accurate transcript.
**Name:** Two Voices. The footer calls it an independent demo project.

This file is the locked vision and page map. The [PRD](./PRD.md) is what we build against.

## Who this is for

1. **Main use: speech samples.** A speech-AI company needs hours of natural Hindi, Hinglish or English conversation. Two speakers sign in, talk, and the platform returns training-ready audio.
2. **Second use: interviews.** Two people hold a recorded one-to-one call and keep the video, audio and transcript.

Both uses share the same flow. Only the label and default notice differ.

## What makes it good

The product is judged on the audio, so these come first:

- One lossless file per speaker, captured on that speaker's own device
- A server recording as backup, so a closed tab or dropped network cannot lose the call
- A quality report that says whether the sample is usable, and why
- A transcript that handles Hindi, Hinglish and English, including switching mid-sentence
- Recorded consent from both people, with AI training asked separately

## Who can do what

Everyone signs in. There are no guests and no site admin in v1.

| | Host (created the call) | Partner (joined by invite) | Share-link visitor |
|---|---|---|---|
| Create, invite, cancel | Yes | No | No |
| Talk, mute, camera, end or leave | Yes | Yes | No |
| Play, read transcript, download | Yes | Yes | Only what the link allows |
| Create share links | Yes | No, but sees active links | No |
| Delete the conversation | Yes | No | No |
| Withdraw own consent | Yes | Yes | No |

## Pages

| Page | Job |
|---|---|
| `/` | Say what it does, sign in |
| `/sign-in` | Google, or email and password (also verify and reset) |
| `/home` | My conversations with status and quality; "New conversation" |
| `/new` | Title, type, language, optional topic and key words |
| `/c/[id]/lobby` | Consent, microphone and camera check, headphones question |
| `/c/[id]/call` | The call |
| `/c/[id]` | Result: processing progress, player, transcript, quality, downloads, sharing |
| `/j/[code]` | Invite link; sign in, then take the second seat |
| `/s/[token]` | Shared result, no sign-in |
| `/account` | Name, password, link Google, sign out |
| `/privacy` | What is recorded, why, who sees it, how to delete it |

## Build order

| # | Slice | Done when |
|---|---|---|
| 0 | Proof | The four risky parts pass their tests (see [plan](./IMPLEMENTATION_PLAN.md)) |
| 1 | Sign in and invite | Two people sign in and reach the same lobby from one link |
| 2 | Call | They see and hear each other, can mute and turn cameras off, and survive a network drop |
| 3 | Consent and capture | With both consents, each voice is stored losslessly and backed up on the server |
| 4 | Processing | The result page shows aligned audio, quality and a transcript |
| 5 | Download and share | Both can download the sample pack; the host can share and revoke a link |
| 6 | Hardening | Delete, alerts and the full browser test pass on the live site |

## Later

Projects with targets and many speakers, speaker payment, transcript correction by a human, live captions, screen share, whiteboard, scheduling, calendar, more than two people, mobile apps.

## Never in this product

Recording without consent, secret recording, or changing the original audio.
