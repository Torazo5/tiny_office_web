import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import type { PlayableConcert } from "@/lib/concert-playback";
import { getPerformanceWithSelectedPreset } from "@/lib/review-data";

/** One concert with the song times this listener chose for it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const [{ id }, user] = await Promise.all([params, getCurrentUser()]);
    const { performance } = await getPerformanceWithSelectedPreset(id, user?.id);
    if (!performance) return NextResponse.json({ error: "Concert not found." }, { status: 404 });
    const concert: PlayableConcert = {
      videoId: performance.videoId,
      artist: performance.artist,
      duration: performance.duration,
      songs: performance.songs,
    };
    return NextResponse.json(concert, { headers: { "cache-control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Concert unavailable." }, { status: 503 });
  }
}
