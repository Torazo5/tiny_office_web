import { Suspense } from "react";
import Link from "next/link";
import { CrateLogo } from "@/components/crate-logo";
import { FeedbackDialog } from "@/components/feedback-dialog";
import { HomeLink } from "@/components/home-link";
import { SearchForm } from "@/components/search-form";
import { SiteMenu, menuItemClass } from "@/components/site-menu";
import { TruthRequestNotification } from "@/components/truth-request-notification";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { signOut } from "@/app/auth/actions";
import { isAdminSession } from "@/lib/admin-session";
import { getCurrentUser, hasSessionCookie } from "@/lib/auth";
import { getUserProfile } from "@/lib/profile-data";
import { getLatestResolvedTruthRequest } from "@/lib/review-data";
import { Dices, Heart, Info, ListMusic, LogIn, LogOut, MessageSquarePlus, Package, ShieldCheck, UserRound } from "lucide-react";

const linkClass = "inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-[17px] font-semibold tracking-[-0.015em] whitespace-nowrap transition-colors hover:bg-foreground/10";
const iconClass = "size-5 text-primary";

async function ResolvedRequestNotice() {
  const user = await getCurrentUser();
  const request = user ? await getLatestResolvedTruthRequest(user.id) : null;
  return request ? <TruthRequestNotification request={request} /> : null;
}

/** A session cookie can be out of date, so this waits for the real answer. */
async function AccountLink() {
  const user = await getCurrentUser();
  if (!user) return <Link href="/login" className={linkClass}>Sign in</Link>;
  const profile = await getUserProfile(user.id);
  return (
    <Link href="/profile" className={`${linkClass} gap-2`} aria-label={`Open ${profile.displayName}'s profile`}>
      <Avatar size="sm">
        <AvatarImage src={profile.avatarUrl} alt="" />
        <AvatarFallback>{profile.displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <span className="hidden max-w-[130px] truncate min-[1380px]:inline">{profile.displayName}</span>
    </Link>
  );
}

function SignInItem() {
  return <Link href="/login" className={menuItemClass}><LogIn aria-hidden className={iconClass} />Sign in</Link>;
}

async function AccountItems() {
  const user = await getCurrentUser();
  if (!user) return <SignInItem />;
  const isAdmin = await isAdminSession(user.id);
  return (
    <>
      <Link href="/liked-songs" className={menuItemClass}><Heart aria-hidden className={iconClass} />Liked songs</Link>
      <Link href="/profile" className={menuItemClass}><UserRound aria-hidden className={iconClass} />Profile</Link>
      {isAdmin && <Link href="/review" className={menuItemClass}><ShieldCheck aria-hidden className={iconClass} />Admin dashboard</Link>}
      <form action={signOut}>
        <button type="submit" className={menuItemClass}><LogOut aria-hidden className={iconClass} />Sign out</button>
      </form>
    </>
  );
}

export type HeaderUser = Awaited<ReturnType<typeof getCurrentUser>>;

/**
 * The links and menu at the end of the header. Account details need private
 * reads, so they stream in and never hold back the page. Pass `user={null}` on
 * static pages, which cannot read cookies.
 */
export async function HeaderNav({ user, isOverlay = false }: { user?: HeaderUser; isOverlay?: boolean }) {
  const isSignedIn = user === undefined ? await hasSessionCookie() : Boolean(user);
  return (
    <>
      {/* Takes the free space, so the links stay at the end. */}
      <nav aria-label="Main" className="ml-auto hidden items-center lg:flex short:hidden">
        <Link href="/random-pick" className={`${linkClass} ${isOverlay ? "hidden min-[1240px]:inline-flex" : ""}`}>Random pick</Link>
        <Link href="/playlists" className={`${linkClass} ${isOverlay ? "hidden min-[1240px]:inline-flex" : ""}`}>Playlists</Link>
        {isSignedIn
          ? <Suspense fallback={<span aria-hidden className="mx-3 size-6 rounded-full bg-foreground/10" />}><AccountLink /></Suspense>
          : <Link href="/login" className={linkClass}>Sign in</Link>}
      </nav>
      <SiteMenu isOverlay={isOverlay}>
        {!isOverlay && <HomeLink className={menuItemClass}><Package aria-hidden className={iconClass} />The crate</HomeLink>}
        <Link href="/random-pick" className={menuItemClass}><Dices aria-hidden className={iconClass} />Random pick</Link>
        <Link href="/playlists" className={menuItemClass}><ListMusic aria-hidden className={iconClass} />Playlists</Link>
        {isSignedIn ? <Suspense><AccountItems /></Suspense> : <SignInItem />}
        <Link href="/song-request" className={menuItemClass}><MessageSquarePlus aria-hidden className={iconClass} />Song request</Link>
        <Link href="/about" className={menuItemClass}><Info aria-hidden className={iconClass} />About</Link>
      </SiteMenu>
      <FeedbackDialog />
    </>
  );
}

/** News about a listener's own timeline correction. */
export async function HeaderNotices({ user }: { user?: HeaderUser }) {
  const isSignedIn = user === undefined ? await hasSessionCookie() : Boolean(user);
  return isSignedIn ? <Suspense><ResolvedRequestNotice /></Suspense> : null;
}

export const headerClass = "relative z-50 flex items-center gap-2.5 px-3 md:gap-5 md:px-6 xl:px-10 pt-[env(safe-area-inset-top)]";

export function Logo({ isShort = false }: { /** Only the crate on narrow screens. */ isShort?: boolean }) {
  return (
    <HomeLink aria-label="Tiny Office, the crate" className="flex shrink-0 items-center gap-2 rounded-md text-[21px] leading-none font-extrabold tracking-[-0.03em] whitespace-nowrap md:gap-2.5 md:text-[26px]">
      <CrateLogo className="size-[1.25em] max-md:size-8" />
      <span className={isShort ? "hidden min-[900px]:inline" : "max-[419px]:hidden"}>Tiny Office</span>
    </HomeLink>
  );
}

/** The header of every page but the crate, which has its own version with more in it. */
export function Header({ progressLabel, searchQuery = "", user }: {
  progressLabel?: string;
  searchQuery?: string;
  user?: HeaderUser;
}) {
  return (
    <>
      <HeaderNotices user={user} />
      <header className={`${headerClass} min-h-14 flex-wrap py-2 md:min-h-19`}>
        <Logo />
        <SearchForm searchQuery={searchQuery} />
        {progressLabel && <span className="hidden font-mono text-[15px] font-semibold whitespace-nowrap text-muted-foreground xl:block">{progressLabel}</span>}
        <HeaderNav user={user} />
      </header>
    </>
  );
}
