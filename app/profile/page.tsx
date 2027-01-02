import { redirect } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/header";
import { ProfileFavorites } from "@/components/profile-favorites";
import { ProfileSettings } from "@/components/profile-settings";
import { StarRating } from "@/components/star-rating";
import { YouTubeThumbnail } from "@/components/youtube-thumbnail";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getCurrentUser } from "@/lib/auth";
import { getPerformances } from "@/lib/data";
import { getUserReviews } from "@/lib/engagement-data";
import { getProfileStats, getUserProfile } from "@/lib/profile-data";

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(new Date(date));
}

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/profile");

  const [performances, reviews] = await Promise.all([
    getPerformances(),
    getUserReviews(user.id),
  ]);
  const [stats, profile] = await Promise.all([
    getProfileStats(user.id, performances),
    getUserProfile(user.id),
  ]);

  return (
    <>
      <Header />
      <main className="flex w-full max-w-[1300px] flex-col gap-12 px-4 pt-6 pb-16 md:px-6 xl:px-10">
        <section className="flex flex-wrap items-end justify-between gap-5">
          <div className="flex items-center gap-4">
            <Avatar size="xl" className="bg-secondary">
              <AvatarImage src={profile.avatarUrl} alt={`${profile.displayName} profile picture`} />
              <AvatarFallback>{profile.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div>
              <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">{profile.displayName}</h1>
              <p className="mt-3 font-mono text-[15px] text-muted-foreground">@{profile.tag}</p>
              <p className="mt-1 text-[15px] text-muted-foreground">Joined {formatDate(user.created_at)}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <div>
              <div className="font-mono text-[32px] leading-tight font-extrabold text-foreground">{stats.listenedDeskCount}</div>
              <div className="text-[16px] text-muted-foreground">Tiny Desks listened</div>
            </div>
            <div>
              <div className="font-mono text-[32px] leading-tight font-extrabold text-foreground">{Math.round(stats.totalSecondsListened / 60)}</div>
              <div className="text-[16px] text-muted-foreground">Minutes listened</div>
            </div>
            <div>
              <div className="font-mono text-[32px] leading-tight font-extrabold text-foreground">{reviews.length}</div>
              <div className="text-[16px] text-muted-foreground">Reviews</div>
            </div>
          </div>
        </section>

        <ProfileSettings displayName={profile.displayName} tag={profile.tag} />

        <ProfileFavorites
          favorites={stats.favorites}
          performances={performances.map(({ videoId, artist, date }) => ({ videoId, artist, date }))}
        />

        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-[25px] leading-tight font-extrabold">Your reviews</h2>
              <p className="mt-1 text-[15px] text-muted-foreground">Everything you have written.</p>
            </div>
            <span className="font-mono text-[15px] text-muted-foreground">{reviews.length}</span>
          </div>
          {reviews.length === 0 ? (
            <div className="rounded-xl bg-card px-6 py-14 text-center">
              <p className="text-[17px] font-semibold text-foreground">No reviews yet</p>
              <p className="mt-1 text-[16px] text-muted-foreground">
                Rate a performance, then write a few words about it.
              </p>
              <Link href="/" className="mt-4 inline-block text-[15px] font-medium text-primary underline underline-offset-4 hover:text-foreground">
                Go to the crate
              </Link>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {reviews.map((review) => (
                <article key={review.id} className="rounded-xl bg-card p-4">
                  <div className="flex gap-3">
                    <Link href={`/video/${review.performanceVideoId}`} className="block h-16 w-28 shrink-0 overflow-hidden rounded-lg">
                      <YouTubeThumbnail
                        videoId={review.performanceVideoId}
                        alt={`${review.artist} Tiny Desk Concert`}
                        className="h-full w-full"
                        sizes="112px"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link href={`/video/${review.performanceVideoId}`} className="truncate text-[17px] font-semibold text-foreground hover:text-primary">
                        {review.artist}
                      </Link>
                      <div className="mt-1 flex items-center gap-2">
                        <StarRating rating={review.rating} size="text-[15px]" />
                        <span className="font-mono text-[14px] text-muted-foreground">{review.rating.toFixed(1)}</span>
                      </div>
                      <div className="mt-1 text-[14px] text-muted-foreground">{formatDate(review.createdAt)}</div>
                    </div>
                  </div>
                  <p className="mt-3 text-[16px] leading-relaxed text-muted-foreground">{review.text}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
