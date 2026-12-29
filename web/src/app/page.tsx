import { Suspense } from "react";
import Link from "next/link";
import { currentSession } from "@/server/signed-in";
import { PairSeats } from "@/ui/Seats";
import "./landing.css";

async function LandingNav() {
  const session = await currentSession();
  const signedIn = Boolean(session?.user);
  return (
    <Link className="link" href={signedIn ? "/home" : "/sign-in"}>
      {signedIn ? "Conversations" : "Sign in"}
    </Link>
  );
}

async function LandingStart() {
  const session = await currentSession();
  const signedIn = Boolean(session?.user);
  return (
    <Link className="btn primary" href={signedIn ? "/home" : "/sign-up"}>
      Start a conversation
    </Link>
  );
}

export default function LandingPage() {
  return (
    <>
      <div className="page">
        <header className="top">
          <Link className="brand" href="/" aria-label="Two Voices, home">
            <span className="mark"></span>Two Voices
          </Link>
          <nav aria-label="Main">
            <Suspense
              fallback={
                <Link className="link" href="/sign-in">
                  Sign in
                </Link>
              }
            >
              <LandingNav />
            </Suspense>
          </nav>
        </header>
      </div>
      <main>
        <section className="hero page">
          <div className="stack lg">
            <h1>Two people talk. Each voice gets its own clean track.</h1>
            <p className="lead soft">
              Hold a video or voice call in Hindi, Hinglish or English.
              Afterwards, download each speaker separately, with a transcript
              that knows who said what.
            </p>
            <div className="row acts">
              <Suspense
                fallback={
                  <Link className="btn primary" href="/sign-up">
                    Start a conversation
                  </Link>
                }
              >
                <LandingStart />
              </Suspense>
              <Link className="btn" href="/s/example">
                Hear an example
              </Link>
            </div>
            <p className="sm soft">Got an invite? Open the link you were sent.</p>
          </div>
          <PairSeats />
        </section>
        <section
          className="score"
          aria-label="Example conversation, one lane for each speaker"
        >
          <div className="lane a">
            <p className="p1">
              कल मैं Chandni Chowk गई थी, parathe were amazing
            </p>
            <p className="p2">हाँ, but line बहुत लंबी थी</p>
          </div>
          <div className="lane b">
            <p className="p1">अरे वाह! उसी पुरानी shop पर?</p>
            <p className="p2">Next time साथ चलते हैं</p>
          </div>
        </section>
        <section className="page sec two">
          <div className="stack">
            <h2>What you both get</h2>
            <p className="soft">
              When people talk over each other, most recordings turn to mush.
              Here you can still hear each person alone.
            </p>
          </div>
          <table className="files">
            <caption className="vh">Files in each download</caption>
            <tbody>
              <tr>
                <th scope="row">
                  <b className="chip a"></b>Asha&apos;s voice
                </th>
                <td>Uncompressed WAV, straight from Asha&apos;s microphone</td>
              </tr>
              <tr>
                <th scope="row">
                  <b className="chip b"></b>Kabir&apos;s voice
                </th>
                <td>The same length, so the two line up exactly</td>
              </tr>
              <tr>
                <th scope="row">
                  <b className="chip ab"></b>Both together
                </th>
                <td>Stereo WAV, one person on each side</td>
              </tr>
              <tr>
                <th scope="row">Video</th>
                <td>MP4 of the call, for watching</td>
              </tr>
              <tr>
                <th scope="row">Transcript</th>
                <td>Text, subtitles or data, with names and times</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section className="how">
          <div className="page stack lg">
            <h2>How a conversation goes</h2>
            <div className="flow">
              <div className="lane2 a">
                <h3>If you start it</h3>
                <ol>
                  <li>
                    <strong>Name it</strong>Choose a title and language.
                  </li>
                  <li>
                    <strong>Send the link</strong>On WhatsApp or anywhere else.
                  </li>
                  <li>
                    <strong>Talk</strong>Up to 60 minutes.
                  </li>
                  <li>
                    <strong>Download and share</strong>Check each voice, then
                    take the files.
                  </li>
                </ol>
              </div>
              <div className="lane2 b">
                <h3>If you&apos;re invited</h3>
                <ol>
                  <li>
                    <strong>Open the link</strong>See who invited you, then sign
                    in.
                  </li>
                  <li>
                    <strong>Choose</strong>Say yes or no to recording.
                  </li>
                  <li>
                    <strong>Talk</strong>Mute or turn off your camera any time.
                  </li>
                  <li>
                    <strong>Keep your copy</strong>You get the same files.
                  </li>
                </ol>
              </div>
            </div>
          </div>
        </section>
        <section className="page sec two">
          <div className="stack">
            <h2>Nothing is recorded until you both say yes</h2>
            <p className="soft">
              Each person decides for themselves, before the call starts.
            </p>
          </div>
          <div className="faq">
            <details open>
              <summary>Do I need to install anything?</summary>
              <p className="soft">
                No. It works in your browser. A laptop with Chrome or Edge and
                wired headphones gives the best sound. Phones work too, at lower
                quality.
              </p>
            </details>
            <details>
              <summary>Can I say no to recording?</summary>
              <p className="soft">
                Yes. You can still talk, and nothing is saved. If you say yes
                and change your mind later, you can withdraw.
              </p>
            </details>
            <details>
              <summary>Is my voice used to train AI?</summary>
              <p className="soft">
                Only if you agree to that separately. Every download states
                whether both people agreed.
              </p>
            </details>
            <details>
              <summary>Who can hear the recording?</summary>
              <p className="soft">
                The two people in the call. The person who created it can also
                make a private link, and turn it off at any time.
              </p>
            </details>
            <details>
              <summary>How long is it kept?</summary>
              <p className="soft">
                90 days, then it is deleted. Download anything you want to keep.
              </p>
            </details>
          </div>
        </section>
        <section className="last">
          <div className="page row between">
            <h2>Find someone to talk to. We&apos;ll take care of the recording.</h2>
            <Link className="btn" href="/sign-up">
              Start a conversation
            </Link>
          </div>
        </section>
      </main>
      <div className="page">
        <footer className="foot row between">
          <span>Two Voices is an independent demo project.</span>
          <Link className="link" href="/privacy">
            Privacy
          </Link>
        </footer>
      </div>
    </>
  );
}
