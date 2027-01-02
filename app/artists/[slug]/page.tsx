import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Header } from "@/components/header";
import { getSeoArtist, getSeoArtists } from "@/lib/seo-data";
import { getArtistPath, getConcertName, getConcertPath } from "@/lib/seo-routes";
import { getSiteUrl } from "@/lib/site-url";

type ArtistPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  const artists = await getSeoArtists();
  return artists.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: ArtistPageProps): Promise<Metadata> {
  const { slug } = await params;
  const artist = await getSeoArtist(slug);
  if (!artist) return {};

  return {
    title: `${artist.artist} Tiny Desk concerts | Tiny Office`,
    description: `Explore ${artist.artist} Tiny Desk concerts and listen to each set song by song in Tiny Office.`,
    alternates: {
      canonical: new URL(getArtistPath(artist.artist), getSiteUrl()).toString(),
    },
  };
}

export default async function ArtistPage({ params }: ArtistPageProps) {
  const { slug } = await params;
  const artist = await getSeoArtist(slug);
  if (!artist) notFound();
  if (slug !== artist.slug) permanentRedirect(getArtistPath(artist.artist));

  return (
    <>
      <Header user={null} />
      <main className="mx-auto w-full max-w-4xl px-4 pt-6 pb-16 sm:px-8">
        <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">{artist.artist}</h1>
        <p className="mt-3 max-w-2xl text-[19px] leading-relaxed text-muted-foreground">
          Explore {artist.artist} Tiny Desk concerts and listen to each set song by song in Tiny Office.
        </p>

        <section className="mt-10" aria-labelledby="artist-concerts-heading">
          <h2 id="artist-concerts-heading" className="text-[25px] leading-tight font-extrabold">
            Tiny Desk concerts
          </h2>
          <ul className="mt-3 -mx-3">
            {artist.performances.map((performance) => (
              <li key={performance.videoId}>
                <Link
                  href={getConcertPath(performance)}
                  className="flex items-center justify-between gap-4 rounded-lg px-3 py-3 transition-colors hover:bg-foreground/8"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[20px] font-semibold tracking-[-0.02em]">
                      {getConcertName(performance)}
                    </span>
                    <span className="mt-1 block text-[15px] text-muted-foreground">
                      {performance.songs.length} {performance.songs.length === 1 ? "song" : "songs"}
                      {performance.date ? ` · ${performance.date}` : ""}
                    </span>
                  </span>
                  <span aria-hidden className="shrink-0 text-primary">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

      </main>
    </>
  );
}
