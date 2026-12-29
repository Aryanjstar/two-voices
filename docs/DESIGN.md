# Two Voices: visual design

The eight pages in [`/design`](../design) are the reference: landing, sign-in, home, new, invite, lobby, call and result. Open them in a browser, or see the pictures in [`/design/screens`](../design/screens). Copy `design/tokens.css` into the app unchanged and build every screen from it.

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
| Honour reduced motion | Put arrows, emoji or "·" between items |

## Notes on the other screens

| Screen | Layout |
|---|---|
| `/home` | Heading, "New conversation" button, then one full-width row per conversation: title, partner, date, a small two-lane strip, status word. The whole row is the link |
| `/new` | One column, at most 560px. Title, language, type; "Add topic and key words" opens the rest. After saving, show the invite link with "Copy link" |
| `/sign-in` | One column, at most 400px. Google first, then email. Password rules sit under the field and tick off while typing. Errors sit under their field |
| `/j/[code]` | "Kabir invited you to talk", title, language, one button |
| `/s/[token]` | The result page without share, delete or account links |
| `/privacy` | Plain text, at most 68 characters per line |
| Processing | The result page itself. Each lane fills as that voice's upload finishes; then the current step in words |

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
