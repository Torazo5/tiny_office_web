import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { HomeLink } from "@/components/home-link";
import { LoginForm } from "@/components/login-form";
import { getCurrentUser, hasSessionCookie } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";

export const metadata: Metadata = { title: "Sign in | Tiny Office" };

const AFTER_SIGN_IN = "/playlists";

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { error, next } = await searchParams;
  const wanted = safeNext(next, AFTER_SIGN_IN);
  // Coming back here after signing in would go round in circles.
  const nextPath = /^\/login(?=$|[/?#])/.test(wanted) ? AFTER_SIGN_IN : wanted;
  if (await hasSessionCookie() && await getCurrentUser()) redirect(nextPath);

  return (
    <>
      <Header user={null} />
      <main className="mx-auto w-full max-w-[560px] px-4 pt-10 pb-16 sm:px-8 sm:pt-[12vh]">
        <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[56px]">Sign in</h1>
        <p className="mt-5 mb-8 text-[19px] leading-relaxed text-muted-foreground">
          Use your Google account to save playlists and liked songs, rate concerts, write reviews and correct song times.
        </p>
        {/* Only fixed sentences: what is in the address can be written by anyone. */}
        {error === "cancelled" && <p role="status" className="mb-6 text-[17px]">You cancelled signing in. You can try again whenever you like.</p>}
        {error !== undefined && error !== "cancelled" && <p role="alert" className="mb-6 text-[17px] text-destructive">Sign-in didn&apos;t finish. Please try again.</p>}
        <LoginForm nextPath={nextPath} />
        <HomeLink className="mt-8 inline-flex min-h-11 items-center text-[17px] font-semibold underline underline-offset-4 hover:text-primary">
          Keep listening without an account
        </HomeLink>
        <p className="mt-6 text-[16px] text-muted-foreground">
          What Tiny Office stores is in the{" "}
          <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">privacy policy</Link>.
        </p>
      </main>
    </>
  );
}
