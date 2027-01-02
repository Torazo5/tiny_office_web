import Link from "next/link";
import { Heart, LogIn, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { signOut } from "@/app/auth/actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export type Account = { displayName: string; avatarUrl: string; isAdmin: boolean };

export const headerLinkClass = "inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-[17px] font-semibold tracking-[-0.015em] whitespace-nowrap transition-colors hover:bg-foreground/10";
export const menuItemClass = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[18px] font-semibold tracking-[-0.015em] transition-colors hover:bg-foreground/10";
export const menuIconClass = "size-5 text-primary";

export function SignInLink() {
  return <Link href="/login" className={headerLinkClass}>Sign in</Link>;
}

export function AccountLink({ displayName, avatarUrl }: Pick<Account, "displayName" | "avatarUrl">) {
  return (
    <Link href="/profile" className={`${headerLinkClass} gap-2`} aria-label={`Open ${displayName}'s profile`}>
      <Avatar size="sm">
        <AvatarImage src={avatarUrl} alt="" />
        <AvatarFallback>{displayName.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <span className="hidden max-w-[130px] truncate min-[1380px]:inline">{displayName}</span>
    </Link>
  );
}

/** Holds the place of the picture while the account loads. */
export function AccountLinkWaiting() {
  return <span aria-hidden className="mx-3 size-6 rounded-full bg-foreground/10" />;
}

export function SignInItem() {
  return <Link href="/login" className={menuItemClass}><LogIn aria-hidden className={menuIconClass} />Sign in</Link>;
}

export function AccountItems({ isAdmin }: Pick<Account, "isAdmin">) {
  return (
    <>
      <Link href="/liked-songs" className={menuItemClass}><Heart aria-hidden className={menuIconClass} />Liked songs</Link>
      <Link href="/profile" className={menuItemClass}><UserRound aria-hidden className={menuIconClass} />Profile</Link>
      {isAdmin && <Link href="/review" className={menuItemClass}><ShieldCheck aria-hidden className={menuIconClass} />Admin dashboard</Link>}
      <form action={signOut}>
        <button type="submit" className={menuItemClass}><LogOut aria-hidden className={menuIconClass} />Sign out</button>
      </form>
    </>
  );
}
