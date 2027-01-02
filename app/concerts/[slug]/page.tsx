import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Header } from "@/components/header";
import { getSeoConcert, getSeoConcerts } from "@/lib/seo-data";
import {
  getArtistPath,
  getConcertDescription,
  getConcertName,
} from "@/lib/seo-routes";
import { getSiteUrl } from "@/lib/site-url";
import { formatClipDuration, formatTime } from "@/lib/format";

type ConcertPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const concerts = await getSeoConcerts();
  return concerts.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: ConcertPageProps): Promise<Metadata> {
  const { slug } = await params;
  const concert = await getSeoConcert(slug);
  if (!concert) return {};

  const { performance } = concert;
  return {
    title: `${performance.artist}: ${getConcertName(performance)} | Tiny Office`,
    description: getConcertDescription(performance),
    alternates: {
      canonical: new URL(`/concerts/${concert.slug}`, getSiteUrl()).toString(),
    },
  };
}

export default async function ConcertPage({ params }: ConcertPageProps) {
  const { slug } = await params;
  const concert = await getSeoConcert(slug);
  if (!concert) notFound();
  if (slug !== concert.slug) permanentRedirect(`/concerts/${concert.slug}`);

  const { performance } = concert;
  const artistPath = getArtistPath(performance.artist);
  const playerPath = `/video/${performance.videoId}`;

  return (
    <>
      <Header user={null} />
      <main className="mx-auto w-full max-w-4xl px-4 pt-6 pb-16 sm:px-8">
        <Link href={artistPath} className="text-[16px] font-medium text-primary underline underline-offset-4 hover:text-foreground">
          ← {performance.artist}
        </Link>
        <h1 className="mt-4 text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">
          {performance.artist}: {getConcertName(performance)}
        </h1>
        <p className="mt-3 max-w-2xl text-[19px] leading-relaxed text-muted-foreground">
          {getConcertDescription(performance)}
        </p>
        {performance.date && (
          <p className="mt-2 text-[15px] text-muted-foreground">Published {performance.date}</p>
        )}

        <section className="mt-10" aria-labelledby="setlist-heading">
          <div className="flex items-end justify-between gap-4">
            <h2 id="setlist-heading" className="text-[25px] leading-tight font-extrabold">
              Setlist
            </h2>
            <span className="font-mono text-[16px] text-muted-foreground">
              {performance.songs.length} {performance.songs.length === 1 ? "song" : "songs"}
            </span>
          </div>
          {performance.songs.length > 0 ? (
            <ol className="mt-3 -mx-3">
              {performance.songs.map((song) => (
                <li key={song.index}>
                  <Link
                    href={`${playerPath}?song=${song.index}`}
                    className="flex items-center justify-between gap-4 rounded-lg px-3 py-3 transition-colors hover:bg-foreground/8"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="w-6 shrink-0 font-mono text-[16px] text-muted-foreground">{song.index}</span>
                      <span className="text-[20px] leading-tight font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">{song.title}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[16px] text-muted-foreground">
                      {formatTime(song.clipStart)} · {formatClipDuration(song.clipStart, song.clipEnd)}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 rounded-xl bg-card px-5 py-8 text-[17px] text-muted-foreground">
              The setlist for this concert is not available yet.
            </p>
          )}
        </section>

        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Link
            href={playerPath}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97]"
          >
            Open player
          </Link>
          <Link href={getArtistPath(performance.artist)} className="text-[16px] font-medium text-muted-foreground hover:text-foreground">
            More from {performance.artist}
          </Link>
        </div>
      </main>
    </>
  );
}
