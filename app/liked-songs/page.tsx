import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { LikedSongsList } from "@/components/liked-songs-list";
import { getCurrentUser } from "@/lib/auth";
import { getUserLikedSongs } from "@/lib/engagement-data";

export default async function LikedSongsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/liked-songs");

  const songs = await getUserLikedSongs(user.id);

  return (
    <>
      <Header />
      <main className="flex w-full max-w-[1100px] flex-col gap-7 px-4 pt-6 pb-16 md:px-6 xl:px-10">
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">Liked songs</h1>
            <p className="mt-3 text-[18px] text-muted-foreground">
              The songs you saved for another listen.
            </p>
          </div>
          <span className="font-mono text-[17px] text-muted-foreground">
            {songs.length} {songs.length === 1 ? "song" : "songs"}
          </span>
        </section>

        <LikedSongsList songs={songs} />
      </main>
    </>
  );
}
