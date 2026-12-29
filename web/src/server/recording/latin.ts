const LATIN: Record<string, string> = {
  मीटिंग: "meeting",
  ऑफिस: "office",
  फोन: "phone",
  कंप्यूटर: "computer",
  इंटरनेट: "internet",
  ईमेल: "email",
  प्रोजेक्ट: "project",
  टीम: "team",
  कॉल: "call",
  वीडियो: "video",
  कैमरा: "camera",
  रिकॉर्डिंग: "recording",
};

export function latinize(text: string): string {
  return text
    .split(/(\s+)/)
    .map((part) => LATIN[part] ?? part)
    .join("");
}
