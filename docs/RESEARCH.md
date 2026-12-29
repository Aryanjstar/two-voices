# Build recorded calls on self-hosted LiveKit

The best way to build this platform is a thin custom web app around open source LiveKit, with recording done on the server rather than in either person's browser. **The chosen setup is self-hosted LiveKit and LiveKit Egress on an Azure VM in Central India, with LiveKit Cloud as the fallback behind the same API.** Each call produces two files: a combined 720p video for people to watch, and an audio file with one speaker per channel for transcription. After the call, a background job sends each speaker's audio to MAI-Transcribe-2.5 on Azure, with Sarvam Saaras v4 as the backup engine. Sign-in, web app, database, recordings and logs all sit on Azure at an estimated **$131-157 a month** for 50 calls of 40 minutes, before VM disk, IP address, DNS and tax. Azure's own calling service is ruled out because Microsoft is retiring it. Nothing here has been installed or tested. The largest unknowns are how Hinglish comes out in the transcript, whether audio and video stay in sync over a full hour, and how calls behave on real phones. Prices and versions were read on 29 December 2026.

## Existing products show that closing a tab loses recordings

Existing products split into two camps. Podcast tools record on each person's device and upload small chunks during the call: Riverside [uploads chunks and keeps separate tracks](https://riverside.com/blog/local-recording), and SquadCast sends [roughly five-second chunks plus a cloud backup](https://help.descript.com/squadcast/tips). Meeting tools record in the cloud. Google Meet [notifies everyone and shows a badge](https://support.google.com/meet/answer/9308681?hl=en&co=GENIE.Platform%3DDesktop), and Zoom can save [a separate audio file per speaker](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0064676).

Device recording captures sound before the network damages it, but the recording then depends on the other person's laptop. Zencastr says recovery needs [the same computer and browser, and that closing a private window destroys the file](https://support.zencastr.com/en/articles/19025989-unfinalized-track-error). SquadCast needed [nine attempts to pass 99% reliability](https://squadcast.fm/blog/patent-awarded-the-squadcast-recording-engine/), on a method it describes as patented. **For two people on ordinary devices, server recording is the right source of truth.** Its cost is that packet loss is audible in the file. Local recording can come later as a quality upgrade.

Three product behaviours are worth copying. CoderPad lets [each participant opt in, and declining does not block the call](https://coderpad.io/resources/docs/interview/pads/live-interview-transcription/). SquadCast runs a [pre-call network test](https://squadcast.fm/tools/progressive-uploads/). Zoom sets a low bar on speed, with processing at [about twice the call length](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0062627). Consent and waiting-room details for Riverside, Zencastr and SquadCast remain **unverified**, as their pages were blocked or silent.

## LiveKit supplies the parts, but no project is ready to fork

LiveKit wins on licence, features and Azure support. Its [server](https://github.com/livekit/livekit) and [Egress recorder](https://github.com/livekit/egress) are Apache-2.0, actively released, and able to write directly to Azure Blob Storage.

| Option | Why it loses |
|---|---|
| Azure Communication Services | Standalone service [retires 30 September 2028](https://learn.microsoft.com/en-us/azure/communication-services/acs-retirement-and-breaking-changes-guide); recorded audio is [only 16 kHz](https://learn.microsoft.com/en-us/azure/communication-services/concepts/voice-video-calling/call-recording) |
| Daily | Cheap, with a Mumbai region, but customer-owned storage is [S3 or OCI, with Azure Blob not listed](https://docs.daily.co/docs/guides/features/recording.md) |
| Direct browser-to-browser | No server-side media to record |
| [MiroTalk](https://github.com/miroslavpejic85/mirotalksfu), [Element Call](https://github.com/element-hq/element-call) | AGPL-3.0, which generally obliges you to offer users your modified source |
| [OpenVidu Meet](https://github.com/OpenVidu/openvidu-meet) | Closest call-and-share flow, but Angular and MongoDB, [no Google sign-in route found](https://github.com/OpenVidu/openvidu-meet/blob/main/meet-ce/backend/src/routes/auth.routes.ts) and no saved transcript found |
| [La Suite Meet](https://github.com/suitenumerique/meet) | Transcription is [beta and needs WhisperX, an LLM API and La Suite Docs](https://github.com/suitenumerique/meet/blob/main/docs/self-hosting/configuration/transcription.md) |

LiveKit's own [Meet example](https://github.com/livekit-examples/meet) is good reference code for the call screen, but its server routes must not be reused. The recording route [does not authenticate users and warns against production use](https://github.com/livekit-examples/meet/blob/main/app/api/record/start/route.ts), and the token route [issues a join token for any room and name](https://github.com/livekit-examples/meet/blob/main/app/api/connection-details/route.ts).

### One VM records one call at a time

The media server cannot run on Azure Container Apps, which accepts [only HTTP and TCP traffic](https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview), while LiveKit needs [open UDP ports](https://docs.livekit.io/transport/self-hosting/ports-firewall.md). It goes on a VM, using LiveKit's generator for [Docker Compose and Caddy with automatic TLS](https://docs.livekit.io/transport/self-hosting/vm.md). A [domain and CA-signed certificate](https://docs.livekit.io/transport/self-hosting/deployment.md) are required.

Size matters. Egress reserves [3 CPUs for a combined video and 0.5 for audio-only](https://github.com/livekit/egress#config), so one recorded call uses 3.5 of a 4-vCPU machine. **Treat a 4-vCPU VM as good for one recorded call at a time.** Move Egress to a second VM, or use 8 vCPUs, before allowing overlapping calls. Pin the newest releases, since [server v1.14.0 fixed security issues](https://github.com/livekit/livekit/releases) and patching is now your job.

The research notes originally favoured starting on LiveKit Cloud, because it removes this work. Self-hosting is still a sound choice: media and recording stay on an Azure machine in India, and the app code is the same either way. The fallback should be a configuration switch for new calls, not a mid-call failover, and it has three limits. The free Cloud plan allows [60 minutes of combined recording](https://livekit.com/pricing), or one to two calls. The paid plan starts at $50, about **$78 a month at this volume** plus audio egress. Guaranteeing India-only traffic needs the [$500 Scale plan](https://docs.livekit.io/deploy/admin/regions/region-pinning.md). LiveKit's enhanced noise cancellation [works only on Cloud](https://docs.livekit.io/transport/media/noise-cancellation.md), so do not depend on it.

### Two files per call protect against one failing

Run two recordings through the current [`StartEgress` API](https://docs.livekit.io/reference/other/egress/api.md), which needs server v1.13.5 or later when self-hosted. One is the combined 720p MP4. The other is audio-only, using [`AudioRoute`](https://docs.livekit.io/reference/other/egress/api.md#audioconfig) to put one person on the left channel and the other on the right. Both speakers then share one timeline, and speaker labels need no guessing.

LiveKit can start recording [automatically when a room is created](https://docs.livekit.io/transport/media/ingress-egress/egress/autoegress.md), but that would record before consent. The app should instead start both recordings only when **both consent records exist and someone's audio or video is live**, because starting on a silent room can fail with ["Start signal not received"](https://livekit.com/blog/troubleshooting-egress). The "Recording" badge should follow the server's confirmation, not the button click.

Known faults justify the second copy. Open reports describe [a whole MP4 lost at 46 minutes](https://github.com/livekit/egress/issues/1576), [sound and picture drifting apart after 15-20 minutes](https://github.com/livekit/egress/issues/1434) (reported on a live stream, not a file) and [video gaps while an earlier recording was uploading](https://github.com/livekit/egress/issues/1565). Fixes for the first were proposed in December; the causes of the other two are unconfirmed.

## Transcribing each speaker separately makes Hinglish workable

**MAI-Transcribe-2.5 is the first choice.** Microsoft's documentation [names Hinglish and mid-utterance switching](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe), it is [offered in Central India but not East US 2](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/regions), and Azure [does not store the audio or text](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/speech-to-text/data-privacy-security) after responding. On the independent [Voice of India board](https://voiceofindia.ai/), which uses unscripted Hindi phone calls, it scored **2.51%** error against 2.82% for Sarvam's older v3 model. That gap is too small to rank them, because the board publishes no confidence intervals. Its metric is also [lenient about spelling and script](https://voiceofindia.ai/methodology), so expect noticeably higher error on jargon-heavy speech.

Azure's default speech model is the wrong choice. It picks [one main language per file](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/fast-transcription-create), and its automatic multilingual mode omits Hindi. OpenAI's older transcription models [shut down on 26 February 2027](https://developers.openai.com/api/docs/guides/speech-to-text).

One detail links recording to transcription: MAI-Transcribe-2 [has no channel support](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/fast-transcription-create). The job must therefore **split the two-channel recording into two single-speaker files** and send each separately. It should request word timestamps explicitly, since they are [off by default](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/mai-transcribe), leave the language unset, and pass a list of names and technical terms. It then merges both word lists by start time, keeping overlapping speech as overlap.

Long silences are the main hazard on single-speaker files. One study found whisper-large-v3 [invented words on 61.9% of room-tone clips](https://arxiv.org/abs/2609.32560). No source measured this for MAI or Sarvam. The safeguard is to detect speech first, drop words that land in silence, and flag speech that returned no words.

Sarvam Saaras v4 is the fallback, and could become the primary. Its [`codemix` mode](https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras) documents exactly what Hinglish looks like: English words in Latin script, Hindi in Devanagari. MAI's output script is **undocumented**. Sarvam's v4 has no independent score, and whether word timestamps work with `codemix` is **unverified**. Sarvam also [keeps data indefinitely until the workspace owner sets a period](https://docs.sarvam.ai/api/platform/data-retention), so set that to zero before the first upload.

Two risks remain with MAI. It is reported to be [in public preview since 3 December 2026](https://pasqualepillitteri.it/en/news/39307/microsoft-launches-mai-transcribe-2-5-an-hour), from a secondary source. Its [$0.10 per audio hour](https://microsoft.ai/models/mai-transcribe-2-5/) price may not last: Azure calls the previous version's price [promotional until 31 December 2026](https://azure.microsoft.com/en-us/pricing/details/speech/). Budgeting at Azure's standard $0.36 rate keeps 50 one-hour calls near $36 a month. Run 5-10 real calls through both engines before locking the choice.

## Azure hosts everything else for $50-76 a month

**Sign-in.** Use [Better Auth](https://github.com/better-auth/better-auth) inside Next.js, with sessions stored in PostgreSQL so they can be revoked at once. JWTs suit only short-lived tokens, such as the one that admits a person to a call room. Better Auth has a long 2026 advisory list, so pin the newest 1.7.x and patch promptly. One flaw let an attacker [pre-register a victim's email and share the account after Google sign-in](https://github.com/better-auth/better-auth/security/advisories/GHSA-g38m-r43w-p2q7); set `disableImplicitLinking: true`. Start with Google sign-in only, because passwords also need a mail service for verification and resets, which was not researched. An app asking only for name, email and profile needs [no test-user list and shows no warning](https://support.google.com/cloud/answer/15549945?hl=en). Create a new Google client by hand in the console, and identify users by [`sub`, never email](https://developers.google.com/identity/openid-connect/openid-connect).

**Web app and jobs.** Run Next.js on Azure Container Apps with one replica always warm, as the only public backend. Transcription runs as a private queue-triggered [Container Apps job](https://learn.microsoft.com/en-us/azure/container-apps/jobs), which can be written in Python without creating a second sign-in surface.

**Database.** PostgreSQL Flexible Server fits because calls, participants, consents, recordings and share links are relational and need unique constraints.

**Storage.** Keep recordings in a private Blob container. The server checks permission, then issues a [read-only signed link](https://learn.microsoft.com/en-us/rest/api/storageservices/create-user-delegation-sas) lasting 5-15 minutes, one form for playback and one for download. Egress currently accepts [only the storage account key](https://docs.livekit.io/reference/other/egress/api.md#azureblobupload), and that key [opens every container in the account](https://github.com/livekit/egress/pull/1573). **Give recordings their own storage account.**

| Monthly item | Estimate |
|---|---|
| Media VM, D4as v5 at $0.111/hour | $81 |
| Web app, 0.5 vCPU, mostly idle | $12 |
| Container registry | $5 |
| PostgreSQL B1ms with 32 GB | $22 |
| Recording storage, first 50 GB | $1 |
| Transcription, 100 audio hours | $10-36 |
| **Total** | **$131-157** |

These are calculations from the [Azure Retail Prices API](https://prices.azure.com/api/retail/prices) and Microsoft's model price. An F4s v2 VM would add about $43. Storage grows each month, and outbound data beyond 100 GB costs $0.12 per GB.

**Logging.** Attach a call ID to every event and send events through [OpenTelemetry to Application Insights](https://learn.microsoft.com/en-us/azure/azure-monitor/app/opentelemetry-enable), which includes [5 GB a month free](https://azure.microsoft.com/en-us/pricing/details/monitor/). Record joins, drops, device errors, connection quality, recording states, transcript attempts and every download. Never log transcript text, tokens, signed links or emails. Whether Microsoft's newest package works inside Next.js is **unverified**, so test it early.

**Recovery.** LiveKit retries its notifications but offers [no delivery guarantee](https://docs.livekit.io/intro/basics/rooms-participants-tracks/webhooks-events/). Store each event once, let states move only forward, and run a check every five minutes that compares stuck calls with LiveKit and Blob Storage. A failed transcript must never block the video download.

## Consent gates recording, and share links expire

*This is engineering research, not legal advice; an Indian lawyer should review it before real use.*

Sources disagree on whether one person's consent is enough to record in India ([one view](https://www.recordinglaw.com/world-laws/world-recording-laws/india-recording-laws/), [another](https://exotel.com/glossary/call-recording-compliance-in-india/)), so ask both. Most duties under India's data protection rules begin around **13 May 2027**, a date [computed by a third-party site](https://dpdprules.org/timeline) and consistent with the government's [18-month phase-in](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf). Rules on notice, breach reporting and erasure arrive then, so the design should anticipate them.

Before joining, each signed-in person sees a notice in English and Hindi: what is recorded, why, who can see it, for how long, and how to withdraw. The box starts unticked, and the app stores the notice version and time. If either declines, the call can continue unrecorded. Withdrawing mid-call stops the recording.

Deletion holds a trap. Rule 8 appears to require [keeping personal data and logs for at least a year](https://www.dpdpa.com/dpdparules/rule8.html) before erasure, even after an account is deleted. That reading comes from an unofficial copy, since the official Gazette file could not be read. Hide deleted recordings and kill their links at once, make the retention period configurable, and put the one-year question to the lawyer. Older IT Act privacy rules were not researched.

Recordings should be visible only to the two participants by default. A share link should be a long random token, stored only as a hash, expiring after seven days and revocable. "Signed-in users only" is the safer default. Each visit rechecks the link and issues a fresh short-lived file link, so revoking takes effect within minutes.

## Conclusion

The call itself is the easy part, because LiveKit already solves it. The product stands or falls on the hour after hanging up: whether a file exists, plays in sync, carries a readable transcript and is visible to the right people. Build and test that chain first with a plain call screen, then improve the interface.

Three tests should come before feature work, because each could change the design. Record a full 60-minute call with mutes, screen share and a reconnect, and check sync at the end. Compare MAI and Sarvam on real Hinglish calls, looking at script as well as accuracy. Then call between an iPhone and an Android phone on mobile data: the 150-300 ms delay expected there is an **unverified estimate**, and no measured figure for India was found.
