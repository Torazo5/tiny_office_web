import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { PlayerBar } from "@/components/player-bar";
import { PLAYER_BAR_STORAGE_KEY } from "@/lib/concert-playback";
import { getSiteUrl } from "@/lib/site-url";
import "./globals.css";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz"],
});

/**
 * After a refresh the player bar comes back. Making room for it before the
 * first paint keeps the page from jumping when it does. A concert page decides
 * for itself, because there the video can be on the page. So can random pick's,
 * which also hides its start screen until the queue is back.
 */
const MAKE_ROOM_FOR_PLAYER = `try{const s=sessionStorage.getItem("${PLAYER_BAR_STORAGE_KEY}"),d=document.documentElement.dataset,q=s&&location.pathname==="/random-pick"&&JSON.parse(s).isQueuePlaying;if(q)d.queue="";if(s&&!location.pathname.startsWith("/video/"))d.bar=q?"slim":"video"}catch{}`;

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

export const viewport: Viewport = {
  themeColor: "#1f1410",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`dark ${bricolage.variable} h-full antialiased`}
      // The script below may have added data-bar already.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: MAKE_ROOM_FOR_PLAYER }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <div aria-hidden className="player-bar-space" />
        <PlayerBar />
        <Analytics />
      </body>
    </html>
  );
}
