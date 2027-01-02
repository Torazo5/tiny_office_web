import { notFound } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/header";
import { PlayerProvider } from "@/components/player-context";
import { SongRow } from "@/components/song-row";
import { StarRating } from "@/components/star-rating";
import { RatingReviewPanel } from "@/components/rating-review-panel";
import { RatingSummary } from "@/components/rating-summary";
import { VideoEmbed } from "@/components/video-embed";
import { VideoFeatureHints } from "@/components/feature-hints";
import { AddToPlaylistButton } from "@/components/add-to-playlist-button";
import { PresetPicker } from "@/components/preset-picker";
import { ReviewLikeButton } from "@/components/review-like-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getCurrentUser } from "@/lib/auth";
import { getPlaylists } from "@/lib/data";
import { getPerformanceWithSelectedPreset } from "@/lib/review-data";
import { getUserAutoplayCandidates, getUserEngagement, getUserSongHeartKeys } from "@/lib/engagement-data";
import { getPlaybackDefaults } from "@/lib/profile-data";
import { DEFAULT_PLAYBACK_SETTINGS } from "@/lib/playback-settings";

export default async function VideoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ preset_id?: string; song?: string; only_songs?: string; autoplay?: string }>;
}) {
  const { id } = await params;
  const {
    preset_id: previewPresetId,
    song: requestedSong,
    only_songs: requestedOnlySongs,
    autoplay: requestedAutoplay,
  } = await searchParams;
  const user = await getCurrentUser();
  const [{ performance, presets, selectedPreset, selectedCut }, engagement, heartedSongKeys, playlists, playbackDefaults, autoplayCandidates] = await Promise.all([
    getPerformanceWithSelectedPreset(id, user?.id, previewPresetId),
    getUserEngagement(id, user?.id),
    getUserSongHeartKeys(user?.id),
    getPlaylists(user?.id ?? null),
    user ? getPlaybackDefaults(user.id) : Promise.resolve(DEFAULT_PLAYBACK_SETTINGS),
    getUserAutoplayCandidates(user?.id),
  ]);
  if (!performance) notFound();
  const requestedSongIndex = requestedSong ? Number.parseInt(requestedSong, 10) : null;
  const initialSong = requestedSongIndex && requestedSongIndex > 0
    ? performance.songs.find((song) => song.index === requestedSongIndex)
    : undefined;
  const songPlaylists = user
    ? playlists.filter((playlist) => playlist.ownerId === user.id && playlist.type === "songs")
    : [];
  const videoPlaylists = user
    ? playlists.filter((playlist) => playlist.ownerId === user.id && playlist.type === "videos")
    : [];
  const methodLabel = {
    comments: "the video's comments",
    yamnet: "YAMNet",
    silence: "silence detection",
    transcript: "the transcript",
    manual: "manual review",
  }[performance.method];
  const revisionHref = `/review/${performance.videoId}?cut=${selectedCut?.key ?? "no-audience"}`;

  return (
    <>
      <Header />
      <PlayerProvider
        concert={{
          videoId: performance.videoId,
          artist: performance.artist,
          duration: performance.duration,
          songs: performance.songs,
        }}
        requestedStart={initialSong?.clipStart ?? null}
        shouldAutoplay={requestedAutoplay === "1"}
        initialPlaybackSettings={playbackDefaults}
        initialOnlySongMode={requestedOnlySongs === "1"}
        isSignedIn={Boolean(user)}
      >
        <main className="grid min-w-0 items-start gap-x-10 gap-y-8 px-4 pt-3 pb-16 md:px-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] short:grid-rows-[auto_1fr] xl:px-10 short:grid-cols-[minmax(356px,1.1fr)_minmax(0,1fr)] short:gap-x-6 short:in-data-[bar=video]:grid-cols-[minmax(0,1fr)]">
          <div className="min-w-0">
            <VideoEmbed hasFavourites={autoplayCandidates.length > 0} />
            <VideoFeatureHints />
          </div>

          <section className="min-w-0 lg:row-span-2 short:row-span-2" aria-label="Songs">
            <h1 className="text-[36px] leading-none font-extrabold tracking-[-0.045em] [overflow-wrap:anywhere] sm:text-[48px]">{performance.artist}</h1>
            <p className="mt-3 text-[17px] text-muted-foreground">
              Tiny Desk Concert{performance.date ? ` · ${performance.date}` : ""} · NPR Music
            </p>

            <div data-feature-hint="song-list" className="mt-5">
              <h2 className="sr-only">Songs in this set</h2>
              <ol className="-mx-3 flex flex-col gap-0.5">
                {performance.songs.map((song) => (
                  <li key={song.index}>
                    <SongRow
                      song={song}
                      performanceVideoId={performance.videoId}
                      initialHearted={heartedSongKeys.includes(`${performance.videoId}:${song.index}`)}
                      initialHeartCount={song.heartCount}
                      isSignedIn={Boolean(user)}
                    >
                      <AddToPlaylistButton
                        item={{ kind: "song", performanceVideoId: performance.videoId, songIndex: song.index }}
                        playlists={songPlaylists}
                        isSignedIn={Boolean(user)}
                        returnPath={`/video/${performance.videoId}`}
                        isIcon
                      />
                    </SongRow>
                  </li>
                ))}
              </ol>
              {performance.songs.length === 0 && (
                <p className="text-[18px] text-muted-foreground">The songs of this concert are not listed yet. The whole concert plays.</p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <AddToPlaylistButton
                item={{ kind: "video", performanceVideoId: performance.videoId }}
                playlists={videoPlaylists}
                isSignedIn={Boolean(user)}
                returnPath={`/video/${performance.videoId}`}
              />
              <Link
                href={revisionHref}
                data-feature-hint="timeline-editor"
                className="inline-flex min-h-11 items-center rounded-lg bg-foreground/10 px-4 text-[17px] font-semibold transition-colors hover:bg-foreground/20"
              >
                Customize timeline
              </Link>
            </div>
            <p className="mt-3 text-[15px] text-muted-foreground">Song times found with {methodLabel}.</p>

            <div className="mt-6">
              <PresetPicker
                videoId={performance.videoId}
                variantKey={selectedCut?.key ?? "no-audience"}
                presets={presets}
                selectedPresetId={selectedPreset?.id ?? null}
                isSignedIn={Boolean(user)}
              />
            </div>
          </section>

          <div className="min-w-0">
            <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
              <RatingSummary
                average={performance.avgRating}
                ratingCount={performance.ratingCount}
                reviewCount={performance.reviews.length}
                distribution={performance.ratingDistribution ?? []}
              />
              <RatingReviewPanel
                videoId={performance.videoId}
                userId={user?.id ?? null}
                initialRating={engagement.rating}
                initialReview={engagement.review}
              />
            </div>

            <h2 className="mt-10 mb-4 text-[25px] leading-tight font-extrabold">Reviews</h2>
            {performance.reviews.length === 0 && (
              <p className="text-[18px] text-muted-foreground">No reviews yet. Be the first to write one.</p>
            )}
            <div className="flex flex-col gap-7">
              {performance.reviews.map((rev, i) => (
                <article key={rev.id ?? i} className="flex gap-4">
                  <Avatar size="default">
                    <AvatarImage src={rev.avatarUrl} alt={`${rev.user} profile picture`} />
                    <AvatarFallback>{rev.user.slice(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-[18px] font-bold [overflow-wrap:anywhere]">{rev.user}</span>
                      <StarRating rating={rev.rating} size="text-[18px]" />
                      <span className="font-mono text-[16px] text-muted-foreground">{rev.rating.toFixed(1)}</span>
                    </div>
                    <p className="text-[18px] leading-relaxed [overflow-wrap:anywhere]">{rev.text}</p>
                    <div className="mt-1">
                      <ReviewLikeButton
                        reviewId={rev.id}
                        videoId={performance.videoId}
                        initialLikeCount={rev.likeCount}
                        initialLiked={rev.likedByCurrentUser}
                        isSignedIn={Boolean(user)}
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </main>
      </PlayerProvider>
    </>
  );
}
