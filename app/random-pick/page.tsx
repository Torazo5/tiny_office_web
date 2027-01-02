import type { Metadata } from "next";
import { Header } from "@/components/header";
import { RandomPick } from "@/components/random-pick";
import { getCurrentUser } from "@/lib/auth";
import type { PlayableConcert } from "@/lib/concert-playback";
import { unpackRecord } from "@/lib/crate";
import { getCrateRows } from "@/lib/crate-data";
import { getPerformances, getPlaylists } from "@/lib/data";
import { getUserSongHeartKeys } from "@/lib/engagement-data";
import { DEFAULT_PLAYBACK_SETTINGS } from "@/lib/playback-settings";
import { getPlaybackDefaults } from "@/lib/profile-data";
import { randomPickItems, shuffle } from "@/lib/random-pick";
import { getConcertsWithSelectedPreset } from "@/lib/review-data";

export const metadata: Metadata = { title: "Random pick | Tiny Office" };

export default async function RandomPickPage() {
  const user = await getCurrentUser();
  const [rows, performances, ownTimes, playlists, heartedSongKeys, playbackDefaults] = await Promise.all([
    getCrateRows(),
    getPerformances(),
    user ? getConcertsWithSelectedPreset(user.id) : [],
    getPlaylists(user?.id ?? null),
    getUserSongHeartKeys(user?.id),
    user ? getPlaybackDefaults(user.id) : DEFAULT_PLAYBACK_SETTINGS,
  ]);
  const ownSongs = new Map(ownTimes.map(({ videoId, songs }) => [videoId, songs]));
  const concerts = rows.map((row): PlayableConcert => {
    const { videoId, artist, duration, songs } = unpackRecord(row);
    return { videoId, artist, duration, songs: ownSongs.get(videoId) ?? songs };
  });
  // Most songs have no hearts, so only the others are sent.
  const heartCounts = Object.fromEntries(performances.flatMap(({ videoId, songs }) =>
    songs.flatMap(({ index, heartCount }) => heartCount ? [[`${videoId}:${index}`, heartCount]] : [])));

  return (
    <>
      <Header />
      <RandomPick
        concerts={concerts}
        firstSong={shuffle(randomPickItems(concerts, "songs"))[0] ?? null}
        firstConcert={shuffle(randomPickItems(concerts, "concerts"))[0] ?? null}
        playlists={playlists}
        heartCounts={heartCounts}
        heartedSongKeys={heartedSongKeys}
        isSignedIn={Boolean(user)}
        defaultSettings={playbackDefaults}
      />
    </>
  );
}
