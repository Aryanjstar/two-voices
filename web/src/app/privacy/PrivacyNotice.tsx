"use client";

import { useState } from "react";

const english = [
  [
    "What we record",
    "Your voice, video and a transcript, and only when both people agree. While you are muted, nothing you say is recorded.",
  ],
  [
    "Why",
    "So both of you can keep and use the conversation. It is used to train AI only if you agree to that separately.",
  ],
  [
    "Who can see it",
    "The two people in the call, and anyone the host gives a private link to.",
  ],
  [
    "Where and how long",
    "On servers in India, for 90 days after the call. Then the files are deleted. Database backups can hold deleted transcript text for up to 7 more days.",
  ],
  [
    "Changing your mind",
    'Open the conversation and choose "Change my choices". The recording is hidden at once and deleted within 7 days. Copies already downloaded can\'t be called back.',
  ],
  [
    "Your account",
    "We store your name, email and sign-in details. Write to the contact address shown here to have your account removed.",
  ],
] as const;

const hindi = [
  [
    "हम क्या रिकॉर्ड करते हैं",
    "आपकी आवाज़, वीडियो और ट्रांसक्रिप्ट, और केवल तब जब दोनों लोग सहमत हों। जब आप म्यूट हों, तब आपकी बात रिकॉर्ड नहीं होती।",
  ],
  [
    "क्यों",
    "ताकि आप दोनों बातचीत रख सकें और इस्तेमाल कर सकें। AI प्रशिक्षण केवल तब होता है जब आप अलग से सहमत हों।",
  ],
  [
    "कौन देख सकता है",
    "कॉल के दोनों लोग, और वे लोग जिन्हें होस्ट निजी लिंक देता है।",
  ],
  [
    "कहाँ और कितने दिन",
    "भारत के सर्वर पर, कॉल के 90 दिन बाद तक। फिर फ़ाइलें मिटा दी जाती हैं। डेटाबेस बैकअप में मिटाया गया ट्रांसक्रिप्ट पाठ 7 दिन और रह सकता है।",
  ],
  [
    "मन बदलना",
    'बातचीत खोलें और "Change my choices" चुनें। रिकॉर्डिंग तुरंत छिप जाती है और 7 दिनों में मिट जाती है। पहले डाउनलोड की गई कॉपी वापस नहीं ली जा सकती।',
  ],
  [
    "आपका खाता",
    "हम आपका नाम, ईमेल और साइन-इन विवरण रखते हैं। खाता हटवाने के लिए इस पृष्ठ पर दिए पते पर लिखें।",
  ],
] as const;

export function PrivacyNotice() {
  const [hindiMode, setHindiMode] = useState(false);
  const rows = hindiMode ? hindi : english;

  return (
    <>
      <div className="stack">
        <h1>
          {hindiMode
            ? "हम क्या रिकॉर्ड करते हैं, और आप क्या नियंत्रित करते हैं"
            : "What we record, and what you control"}
        </h1>
        <p>
          <button
            className="link"
            type="button"
            lang={hindiMode ? "en" : "hi"}
            onClick={() => setHindiMode((value) => !value)}
          >
            {hindiMode ? "Read in English" : "हिन्दी में पढ़ें"}
          </button>
        </p>
      </div>
      <dl className="pv" lang={hindiMode ? "hi" : "en"}>
        {rows.map(([title, body]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{body}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
