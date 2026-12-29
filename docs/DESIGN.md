# Two Voices: visual design

Open [`/design/index.html`](../design/index.html) in a browser: every screen, in the order the host and the partner meet them. Pictures at desktop and phone size are in [`/design/screens`](../design/screens). Copy `tokens.css` and `components.css` into the app and build from those classes. The people are drawings that stand in for real video.

## The idea

**Two lanes, one per voice.** The product's promise is that two people talk and each voice stays separate. So the same two-lane picture appears everywhere: the landing page, the live call, the player and the transcript. Time runs left to right. When people talk over each other, the lanes visibly overlap.

- Speaker A (host) is always **marigold**, the upper lane, the left column.
- Speaker B (partner) is always **peacock**, the lower lane, the right column.
- These two colours mean "a person's voice" and nothing else. Buttons are ink. Red means recording or ending a call.

## Type

One family in two scripts: **Anek Latin** and **Anek Devanagari** (open licence). They were drawn together, so Hindi and English sit evenly in one line. Self-host them with `next/font`. Headings use width 88%, weight 680. Body is 450. Never use capitals for labels.

## Rules

| Do | Don't |
|---|---|
| Left-align text and forms | Centre whole pages, or put sections in matching cards |
| Use a full-width band for the lanes | Add shadows, gradients, or decoration behind them |
| Say what happens: "Join and record", "End for both" | "Submit", "Proceed", "Oops" |
| Show grade as a word plus reason | Show a score or colour alone |
| Animate only the landing lanes on load, and changes the person caused | Fade sections in on scroll |
| Use the seats: solid for someone who is here, dashed outline for an empty place | Use stock photos of people |
| Honour reduced motion | Put arrows, emoji or "·" between items |

## What each person needs

| Moment | Host wants to know | Partner wants to know | Where we answer |
|---|---|---|---|
| Before | What do I send? Has anyone joined? | Who is this, is it safe, what will it cost me in effort? | `invite-ready`, `home`, `invite` |
| Signing in | Quick, no fuss | Will I lose my invite? | `sign-in` names the host and conversation, and returns there |
| Lobby | Can I be heard? Is Kabir here? | Can I say no? | `lobby`, `lobby-partner`, `lobby-mic-blocked` |
| Waiting | Did my link work? | | `call-waiting`, with the link to resend |
| Talking | Is it really recording? What do we talk about? | Am I muted? How do I get out? | Badge, lanes that move with each voice, topic line, labelled buttons |
| Trouble | Is the recording lost? | | `call-reconnecting`, `call-not-recording` |
| Ending | Will I end it for Kabir too? | Can I leave without ending it? | `call-end` asks first; the partner has only "Leave" |
| Just after | Can I close this? | Can I close this? | `saving` says no and why, `processing` says yes |
| Later | Is it good enough? Where are the files? | Do I get a copy? Can I take it back? | `result`, `result-partner`, `share`, `withdraw`, `delete` |

## Layout at each width

| Width | Behaviour |
|---|---|
| Over 960px | Result page: player and transcript left, downloads right |
| 821 to 960px | Result page becomes one column: player, downloads, transcript |
| 820px and under | Forms fill the width and the two-seat picture is hidden, except on `invite`, where it comes first |
| 700px and under | Videos stack. Dialogs rise from the bottom. Landing lanes become a back-and-forth |
| 480px and under | Main buttons are full width |
| Taller than wide, any size | The two videos stack, so faces are not cropped |
| Phone sideways | Videos side by side, lanes hidden, controls stay |

## States every screen needs

| State | Copy |
|---|---|
| No conversations | "No conversations yet. Create one and send the link to the person you want to talk to." |
| Partner not here | "Waiting for Kabir. We'll let you know when they join." |
| Badge, waiting | "Not recording yet" on a plain background, never red |
| Badge, live | "Recording", red, only after the server confirms |
| Badge, one source missing | "Recording on the server only" or "Recording on devices only" |
| Badge, declined | "Not recording" |
| Reconnecting | "Kabir's connection dropped. Reconnecting." |
| Mic blocked | "Your browser is blocking the microphone. Click the icon beside the address, allow the microphone, then try again." |
| Silent mic | "We can't hear you. Check that your headset isn't muted, or pick another microphone." |
| Upload running | "Saving your voice, 82%. Keep this tab open." |
| Transcript failed | "The transcript didn't finish. Your audio is ready to download." with "Try again" |
| Link not available | "This link isn't available. Ask the person who sent it for a new one." |

## Quality floor

- Works at 360px wide with no sideways scroll. Touch targets are at least 44px.
- Text contrast is at least 4.5 to 1. All pairs in `tokens.css` used in the mock-ups were measured and pass.
- Full keyboard use. Focus is always visible. Icon-only buttons need a label.
- The lanes are pictures. Give them a text description; the transcript is the real content.
- In the call, the control bar never moves or hides.
