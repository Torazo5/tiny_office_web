export type AutoplayCandidate = { videoId: string; weight: number };

/** Picks another performance, favouring candidates with higher weights. */
export function chooseAutoplayVideoId(
  videoIds: readonly (string | AutoplayCandidate)[],
  currentVideoId: string,
  random: () => number = Math.random,
): string | null {
  const candidates = new Map<string, number>();
  for (const candidate of videoIds) {
    const videoId = typeof candidate === "string" ? candidate : candidate.videoId;
    const weight = typeof candidate === "string" ? 1 : candidate.weight;
    if (!videoId || videoId === currentVideoId || !Number.isFinite(weight) || weight <= 0) continue;
    candidates.set(videoId, Math.max(candidates.get(videoId) ?? 0, weight));
  }

  const totalWeight = [...candidates.values()].reduce((total, weight) => total + weight, 0);
  if (totalWeight <= 0) return null;

  let remaining = Math.min(0.9999999999999999, Math.max(0, random())) * totalWeight;
  for (const [videoId, weight] of candidates) {
    remaining -= weight;
    if (remaining < 0) return videoId;
  }
  return [...candidates.keys()].at(-1) ?? null;
}
