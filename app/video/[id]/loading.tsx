import { Header } from "@/components/header";
import { ArrivingRecord } from "@/components/arriving-record";

export default function VideoLoading() {
  // Tall on purpose: a page shorter than the scroll position would lose it on refresh.
  return (
    <>
      <Header user={null} />
      <main className="grid min-h-[300vh] min-w-0 items-start gap-x-10 gap-y-8 px-4 pt-3 pb-16 md:px-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] xl:px-10 short:grid-cols-[minmax(356px,1.1fr)_minmax(0,1fr)] short:gap-x-6 short:in-data-[bar=video]:grid-cols-[minmax(0,1fr)]" aria-label="Loading concert">
        <ArrivingRecord />
        <section className="animate-pulse space-y-3">
          <div className="h-11 w-64 max-w-full rounded-lg bg-secondary" />
          <div className="mb-8 h-5 w-48 rounded bg-secondary/70" />
          {Array.from({ length: 5 }, (_, index) => <div key={index} className="h-12 rounded-lg bg-secondary/60" />)}
        </section>
      </main>
    </>
  );
}
