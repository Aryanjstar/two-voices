import Link from "next/link";
import "./landing.css";

export default function LandingPage() {
  return (
    <>
      <div className="page">
        <header className="top">
          <Link className="brand" href="/" aria-label="Two Voices, home">
            <span className="mark"></span>Two Voices{" "}
            <span className="dev" lang="hi">
              दो आवाज़
            </span>
          </Link>
          <nav aria-label="Main">
            <Link className="link" href="/sign-in">
              Sign in
            </Link>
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
              <Link className="btn primary" href="/sign-up">
                Start a conversation
              </Link>
              <Link className="btn" href="/s/example">
                Hear an example
              </Link>
            </div>
            <p className="sm soft">Got an invite? Open the link you were sent.</p>
          </div>
          <div
            className="people seats"
            role="img"
            aria-label="Asha and Kabir on a video call"
          >
            <div className="seat a">
              <svg
                className="who"
                viewBox="0 0 400 225"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
              >
                <rect width="400" height="225" fill="#F5B400" />
                <path d="M140 225V92a60 62 0 0 1 120 0v133z" fill="#2A1A2E" />
                <path
                  d="M96 225c4-44 40-58 78-62h52c38 4 74 18 78 62z"
                  fill="#A3274F"
                />
                <path
                  d="M182 134h36v32a18 20 0 0 1-36 0z"
                  fill="#B97A50"
                />
                <ellipse cx="200" cy="104" rx="38" ry="46" fill="#CC8D61" />
                <path
                  d="M160 104c0-40 22-54 42-54 24 0 40 18 38 54-8-22-24-32-38-40-10 18-28 26-42 40z"
                  fill="#2A1A2E"
                />
                <path
                  d="M181 104h9M210 104h9"
                  stroke="#2A1A2E"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path d="M188 124c6 9 18 9 24 0z" fill="#fff" />
                <circle cx="200" cy="82" r="2.500" fill="#A3274F" />
                <path
                  d="M162 122v8M238 122v8"
                  stroke="#FFEFC2"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              </svg>
              <span className="tag">Asha</span>
            </div>
            <div className="seat b">
              <svg
                className="who"
                viewBox="0 0 400 225"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
              >
                <rect width="400" height="225" fill="#0B7A83" />
                <path
                  d="M88 225c4-42 42-58 82-62h60c40 4 78 20 82 62z"
                  fill="#F1F4FA"
                />
                <path d="M180 134h40v34l-20 18-20-18z" fill="#8F5B3A" />
                <path
                  d="M160 96c0-34 16-48 40-48s40 14 40 48v14c0 30-20 46-40 46s-40-16-40-46z"
                  fill="#A96F48"
                />
                <path
                  d="M160 108c4 14 12 16 22 14 10-6 26-6 36 0 10 2 18 0 22-14 2 34-18 52-40 52s-42-18-40-52z"
                  fill="#231A1C"
                />
                <path
                  d="M156 98c-4-40 18-58 46-58 30 0 46 20 42 58l-8-24c-20 4-44 2-60-8z"
                  fill="#231A1C"
                />
                <path d="M190 132c6 6 14 6 20 0z" fill="#fff" />
                <g fill="none" stroke="#F1F4FA" strokeWidth="3">
                  <circle cx="183" cy="100" r="12" />
                  <circle cx="217" cy="100" r="12" />
                  <path d="M195 99h10" />
                </g>
                <circle cx="183" cy="101" r="3" fill="#231A1C" />
                <circle cx="217" cy="101" r="3" fill="#231A1C" />
              </svg>
              <span className="tag">Kabir</span>
            </div>
          </div>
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
