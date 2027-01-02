import { Suspense } from "react";
import Link from "next/link";
import { AccountItems, AccountLink, AccountLinkWaiting, headerLinkClass, menuIconClass, menuItemClass, SignInItem, SignInLink } from "@/components/account-parts";
import { CrateLogo } from "@/components/crate-logo";
import { FeedbackDialog } from "@/components/feedback-dialog";
import { HomeLink } from "@/components/home-link";
import { SearchForm } from "@/components/search-form";
import { SiteMenu } from "@/components/site-menu";
import { StaticAccount } from "@/components/static-account";
import { TruthRequestNotification } from "@/components/truth-request-notification";
import { isAdminSession } from "@/lib/admin-session";
import { getCurrentUser, hasSessionCookie } from "@/lib/auth";
import { getUserProfile } from "@/lib/profile-data";
import { getLatestResolvedTruthRequest } from "@/lib/review-data";
import { Dices, Info, ShieldCheck, ListMusic, MessageSquarePlus, Package } from "lucide-react";

async function ResolvedRequestNotice() {
  const user = await getCurrentUser();
  const request = user ? await getLatestResolvedTruthRequest(user.id) : null;
  return request ? <TruthRequestNotification request={request} /> : null;
}

/** A session cookie can be out of date, so this waits for the real answer. */
async function CurrentAccountLink() {
  const user = await getCurrentUser();
  return user ? <AccountLink {...await getUserProfile(user.id)} /> : <SignInLink />;
}

async function CurrentAccountItems() {
  const user = await getCurrentUser();
  return user ? <AccountItems isAdmin={await isAdminSession(user.id)} /> : <SignInItem />;
}

export type HeaderUser = Awaited<ReturnType<typeof getCurrentUser>>;

/**
 * The links and menu at the end of the header. Account details need private
 * reads, so they stream in and never hold back the page. Pass `user={null}` on
 * prebuilt pages, which cannot read cookies: there the browser asks for them.
 */
export async function HeaderNav({ user, isOverlay = false }: { user?: HeaderUser; isOverlay?: boolean }) {
  const isPrebuilt = user === null;
  const isSignedIn = !isPrebuilt && (user !== undefined || await hasSessionCookie());
  return (
    <>
      {/* Takes the free space, so the links stay at the end. */}
      <nav aria-label="Main" className="ml-auto hidden items-center lg:flex short:hidden">
        <Link href="/random-pick" className={`${headerLinkClass} ${isOverlay ? "hidden min-[1240px]:inline-flex" : ""}`}>Random pick</Link>
        <Link href="/playlists" className={`${headerLinkClass} ${isOverlay ? "hidden min-[1240px]:inline-flex" : ""}`}>Playlists</Link>
        {isPrebuilt ? <StaticAccount part="link" />
          : isSignedIn ? <Suspense fallback={<AccountLinkWaiting />}><CurrentAccountLink /></Suspense>
          : <SignInLink />}
      </nav>
      <SiteMenu isOverlay={isOverlay}>
        {!isOverlay && <HomeLink className={menuItemClass}><Package aria-hidden className={menuIconClass} />The crate</HomeLink>}
        <Link href="/random-pick" className={menuItemClass}><Dices aria-hidden className={menuIconClass} />Random pick</Link>
        <Link href="/playlists" className={menuItemClass}><ListMusic aria-hidden className={menuIconClass} />Playlists</Link>
        {isPrebuilt ? <StaticAccount part="items" />
          : isSignedIn ? <Suspense><CurrentAccountItems /></Suspense>
          : <SignInItem />}
        <Link href="/song-request" className={menuItemClass}><MessageSquarePlus aria-hidden className={menuIconClass} />Song request</Link>
        <Link href="/about" className={menuItemClass}><Info aria-hidden className={menuIconClass} />About</Link>
        <Link href="/privacy" className={menuItemClass}><ShieldCheck aria-hidden className={menuIconClass} />Privacy policy</Link>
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
