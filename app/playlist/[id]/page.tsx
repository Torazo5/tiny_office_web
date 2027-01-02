import { notFound } from "next/navigation";
import { Header } from "@/components/header";
import { PlaylistDetail } from "@/components/playlist-detail";
import { PlaylistSignInGate } from "@/components/playlist-sign-in-gate";
import { getCurrentUser } from "@/lib/auth";
import { getPlaylist, getPlaylistOptions } from "@/lib/data";
import { getPlaybackDefaults } from "@/lib/profile-data";

/**
 * Playlist metadata and track membership come from Supabase. The persistent
 * YouTube player and interactive add/remove controls live in a small client
 * component so the catalog query and authorization decision stay on the server.
 */
export default async function PlaylistPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <Header />
        <main className="px-4 pt-6 pb-16 md:px-6 xl:px-10">
          <PlaylistSignInGate nextPath={`/playlist/${id}`} />
        </main>
      </>
    );
  }

  const [playlist, options, playbackDefaults] = await Promise.all([
    getPlaylist(id, user.id),
    getPlaylistOptions(),
    getPlaybackDefaults(user.id),
  ]);
  if (!playlist) notFound();
  const canManage = playlist.ownerId === user.id;

  return (
    <>
      <Header />
      <PlaylistDetail
        playlist={playlist}
        songCatalog={options.songOptions}
        videoCatalog={options.videoOptions}
        canManage={canManage}
        isSignedIn
        initialPlaybackSettings={playbackDefaults}
      />
    </>
  );
}
