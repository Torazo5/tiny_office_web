import { Header } from "@/components/header";

export default function PageSkeleton() {
  // Tall on purpose: a page shorter than the scroll position would lose it on refresh.
  return (
    <>
      <Header user={null} />
      <main className="min-h-[300vh] px-4 pt-6 md:px-6 xl:px-10" aria-label="Loading">
        <div className="animate-pulse">
          <div className="h-11 w-72 max-w-full rounded-lg bg-secondary" />
          <div className="mt-4 mb-9 h-5 w-96 max-w-full rounded bg-secondary/70" />
          <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, index) => <div key={index} className="aspect-[4/3] rounded-[5px] bg-secondary/60" />)}
          </div>
        </div>
      </main>
    </>
  );
}
