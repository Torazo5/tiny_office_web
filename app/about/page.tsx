import type { Metadata } from "next";
import { Header } from "@/components/header";

export const metadata: Metadata = {
  title: "About | Tiny Office",
  description: "Why Tiny Office exists, and how to reach the person who makes it.",
};

export default function AboutPage() {
  return (
    <>
      <Header user={null} />
      <main className="mx-auto w-full max-w-2xl p-4 pb-16 sm:p-8">
        <h1 className="text-[40px] leading-none font-extrabold sm:text-[56px]">About</h1>
        <p className="mt-6 text-[19px] leading-relaxed">
          Hi I&apos;m just a coder that is a big fan of Tiny Desk, and wanted a better way to listen to it while building a bigger community. I don&apos;t mean any harm to NPR or Tiny Desk, this is just a way I thought I could enhance some people&apos;s listening experience.
        </p>
        <p className="mt-4 text-[19px] leading-relaxed">
          If you have any feedback I am happy to receive it at{" "}
          <a className="text-primary underline underline-offset-4" href="mailto:torazo.tokuda@gmail.com">torazo.tokuda@gmail.com</a>.
        </p>
      </main>
    </>
  );
}
