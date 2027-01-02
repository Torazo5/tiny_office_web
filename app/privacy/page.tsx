import type { Metadata } from "next";
import { Header } from "@/components/header";

export const metadata: Metadata = {
  title: "Privacy policy | Tiny Office",
  description: "What Tiny Office collects, why, who can see it, and how to have it deleted.",
};

const CONTACT_EMAIL = "torazo.tokuda@gmail.com";

const linkClass = "text-primary underline decoration-primary/40 underline-offset-2 transition-colors hover:text-foreground";

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <a className={linkClass} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-[17px] font-semibold text-foreground">{title}</h2>
      <div className="mt-2 space-y-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-6xl p-4 sm:p-8">
        <div className="max-w-2xl text-[15px] leading-relaxed text-foreground/85">
          <h1 className="text-[26px] font-semibold tracking-tight text-foreground">Privacy policy</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">Last updated January 2, 2027</p>
          <p className="mt-4">
            Tiny Office is a fan project run by one person, for listening to Tiny Desk concerts song by song. It is
            independent and is not affiliated with or endorsed by NPR or YouTube. You can listen without an account.
            There are no ads, and your data is not sold.
          </p>

          <Section title="If you sign in">
            <p>
              When you sign in with Google, Tiny Office receives your name, email address, profile picture and Google
              account ID. They are used only to create your account and sign you in. Tiny Office cannot see your
              Google password or anything else in your Google account. If you signed up with an email and password
              instead, your email address and a scrambled version of your password are stored.
            </p>
            <p>Your account also stores what you do with it:</p>
            <ul>
              <li>playlists, liked songs, favorites and playback settings</li>
              <li>which concerts you played, for how long and when</li>
              <li>your display name and tag, ratings, reviews and review likes</li>
              <li>listening presets and song timing corrections you submit</li>
            </ul>
          </Section>

          <Section title="What other people can see">
            <p>
              Your display name, tag, ratings, reviews, review likes and published presets are public. Songs show how
              many people liked them, not who. Your email address, playlists and listening history are not shown to
              other visitors.
            </p>
          </Section>

          <Section title="If you only visit">
            <ul>
              <li>
                Tiny Office records basic usage, such as pages opened, songs started and errors, with a random ID kept
                in your browser. For searches it records the length and number of results, not what you typed.
              </li>
              <li>Feedback and song requests are saved when you send them. Feedback is linked to your account and display name if you are signed in.</li>
              <li>
                Your browser remembers things like your place in a song and recently played tracks. Clearing this
                site&apos;s data in your browser removes them. Sign-in uses cookies to keep you signed in.
              </li>
            </ul>
          </Section>

          <Section title="Services Tiny Office uses">
            <ul>
              <li>
                <strong>YouTube</strong> plays the videos, through YouTube API Services. It receives information such as
                your IP address and may use cookies, under the{" "}
                <ExternalLink href="https://policies.google.com/privacy">Google Privacy Policy</ExternalLink>. By playing
                videos here you also agree to the{" "}
                <ExternalLink href="https://www.youtube.com/t/terms">YouTube Terms of Service</ExternalLink>.
              </li>
              <li>
                <strong>Google</strong> handles sign-in. You can remove Tiny Office&apos;s access in your{" "}
                <ExternalLink href="https://myaccount.google.com/connections">Google account</ExternalLink> at any time.
              </li>
              <li><strong>Supabase</strong> stores accounts and the data described above.</li>
              <li><strong>Vercel</strong> hosts the site and provides visitor statistics.</li>
              <li><strong>DiceBear</strong> draws the default profile pictures, from a scrambled ID rather than your name or email.</li>
            </ul>
            <p>These services may process data outside your country.</p>
          </Section>

          <Section title="Keeping and deleting your data">
            <p>
              Account data is kept until you ask for it to be deleted. To delete your account, or to get a copy of your
              data or correct it, email{" "}
              <a className={linkClass} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> from the address you signed in
              with. Deleting your account removes your profile, playlists, likes, ratings, reviews and listening history.
              Feedback you sent may be kept, with the display name you had then but no link to your account. Usage records are not tied to your account
              and have no fixed deletion date.
            </p>
          </Section>

          <Section title="Changes and questions">
            <p>
              If this policy changes, this page and its date will be updated. Questions are welcome at{" "}
              <a className={linkClass} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          </Section>
        </div>
      </main>
    </>
  );
}
