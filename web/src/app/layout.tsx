import type { Metadata } from "next";
import { Anek_Devanagari, Anek_Latin } from "next/font/google";
import "./globals.css";

const anekLatin = Anek_Latin({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-anek-latin",
  display: "swap",
});

const anekDevanagari = Anek_Devanagari({
  subsets: ["devanagari"],
  axes: ["wdth"],
  variable: "--font-anek-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Record two voices, separately, Two Voices",
  description:
    "Hold a video or voice call in Hindi, Hinglish or English. Afterwards, download each speaker separately.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anekLatin.variable} ${anekDevanagari.variable}`}>
      <body>{children}</body>
    </html>
  );
}
