import { Header } from "@/components/header";
import { PlaylistLibrary } from "@/components/playlist-library";
import { getCurrentUser } from "@/lib/auth";
import { getPlaylists } from "@/lib/data";

export default async function PlaylistsPage() {
  const user = await getCurrentUser();
  const playlists = await getPlaylists(user?.id ?? null);

  return (
    <>
      <Header />
      <main className="px-4 pt-6 pb-16 md:px-6 xl:px-10">
        <PlaylistLibrary playlists={playlists} userId={user?.id ?? null} />
      </main>
    </>
  );
}
