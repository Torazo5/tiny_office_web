import { Header } from "@/components/header";

export default function RandomPickLoading() {
  // Tall on purpose: a page shorter than the scroll position would lose it on refresh.
  return (
    <>
      <Header user={null} />
      <main className="min-h-[200vh] px-4 pt-3 md:px-6 xl:px-10" aria-label="Loading">
        <p className="text-[36px] leading-none font-extrabold tracking-[-0.045em] sm:text-[48px]">Random pick</p>
      </main>
    </>
  );
}
