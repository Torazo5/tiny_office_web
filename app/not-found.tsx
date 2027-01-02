import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-[60vh] items-center justify-center p-4 sm:p-8">
      <section className="w-full max-w-[560px]">
        <h1 className="text-[40px] leading-none font-extrabold tracking-[-0.045em] sm:text-[52px]">That page wandered off.</h1>
        <p className="mt-4 text-[19px] leading-relaxed text-muted-foreground">
          We couldn&apos;t find that concert, playlist or page.
        </p>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] mt-7"
        >
          Back to the crate
        </Link>
      </section>
    </main>
  );
}
