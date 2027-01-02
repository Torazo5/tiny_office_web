"use client";

import { useActionState } from "react";
import { updateProfile, type ProfileActionState } from "@/app/profile/actions";

export function ProfileSettings({
  displayName,
  tag,
}: {
  displayName: string;
  tag: string;
}) {
  const [state, action, pending] = useActionState<ProfileActionState, FormData>(updateProfile, null);

  return (
    <section className="rounded-xl bg-card p-5">
      <div className="mb-4">
        <h2 className="text-[25px] leading-tight font-extrabold">Public profile</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">
          Choose what other listeners see. Your account email stays private.
        </p>
      </div>
      <form action={action} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <div>
          <label htmlFor="profile-display-name" className="text-[15px] font-medium text-foreground">
            Display name
          </label>
          <input
            id="profile-display-name"
            name="display_name"
            type="text"
            defaultValue={displayName}
            maxLength={40}
            required
            className="mt-1.5 h-11 w-full rounded-lg border border-input bg-secondary px-2.5 text-[17px] text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20"
          />
        </div>
        <div>
          <label htmlFor="profile-tag" className="text-[15px] font-medium text-foreground">
            Tag
          </label>
          <div className="mt-1.5 flex h-11 items-center rounded-lg border border-input bg-secondary px-2.5 focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20">
            <span className="text-[17px] text-muted-foreground">@</span>
            <input
              id="profile-tag"
              name="tag"
              type="text"
              defaultValue={tag}
              minLength={3}
              maxLength={24}
              pattern="[a-zA-Z0-9_]{3,24}"
              required
              className="min-w-0 flex-1 bg-transparent px-1 text-[17px] text-foreground outline-none"
            />
          </div>
          <p className="mt-1 text-[14px] text-muted-foreground">3–24 letters, numbers, or underscores.</p>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] sm:mt-7 disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save profile"}
        </button>
      </form>
      {state?.error && <p className="mt-3 text-[15px] text-destructive">{state.error}</p>}
      {state?.success && <p className="mt-3 text-[15px] text-success">{state.success}</p>}
    </section>
  );
}
