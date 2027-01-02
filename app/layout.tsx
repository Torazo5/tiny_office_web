import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { PlayerBar } from "@/components/player-bar";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

// Fonts per the design handoff (IBM Plex Sans for UI text/headings, IBM
// Plex Mono for numbers/timestamps/labels/kickers).
const ibmPlexSans = IBM_Plex_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: "Tiny Office | Tiny Desk concerts, song by song",
  description: "Listen to individual songs from Tiny Desk concerts in a Spotify-style player.",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
    },
  },
  verification: {
    google: "HM-qcDtjlesyJV-2aYudPPNgNXPHGawBO7dv7ovgka0",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`dark ${ibmPlexSans.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <PlayerBar />
        <Analytics />
      </body>
    </html>
  );
}
