import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { chooseAutoplayVideoId } from "@/lib/autoplay";
import type { PlayableConcert } from "@/lib/concert-playback";
import { getPlaylistVideoOptions } from "@/lib/data";
import { getUserAutoplayCandidates } from "@/lib/engagement-data";
import { getPerformanceWithSelectedPreset } from "@/lib/review-data";

/** Chooses what autoplay plays after a concert, with everything the player bar needs to show it. */
export async function GET(request: Request) {
  const after = new URL(request.url).searchParams.get("after") ?? "";

  try {
    const user = await getCurrentUser();
    const [options, favourites] = await Promise.all([getPlaylistVideoOptions(), getUserAutoplayCandidates(user?.id)]);
    const videoId = chooseAutoplayVideoId(favourites, after)
      ?? chooseAutoplayVideoId(options.map((option) => option.performanceVideoId), after);
    const { performance } = videoId ? await getPerformanceWithSelectedPreset(videoId, user?.id) : { performance: null };
    if (!performance) return NextResponse.json({ error: "No next concert." }, { status: 404 });

    const concert: PlayableConcert = {
      videoId: performance.videoId,
      artist: performance.artist,
      duration: performance.duration,
      songs: performance.songs,
    };
    return NextResponse.json(concert, { headers: { "cache-control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Next concert unavailable." }, { status: 503 });
  }
}
