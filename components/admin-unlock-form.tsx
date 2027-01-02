"use client";

import { useActionState } from "react";
import { unlockAdmin, type ReviewActionState } from "@/app/review/actions";

export function AdminUnlockForm() {
  const [state, action, pending] = useActionState<ReviewActionState, FormData>(unlockAdmin, null);

  return (
    <form action={action} className="mt-4 flex max-w-[360px] flex-col gap-2">
      <label htmlFor="admin-password" className="text-[15px] font-medium text-muted-foreground">
        Admin password
      </label>
      <div className="flex gap-2">
        <input
          id="admin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-[17px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97] disabled:opacity-60"
        >
          {pending ? "Checking…" : "Unlock"}
        </button>
      </div>
      {state?.error && <p className="text-[17px] text-destructive">{state.error}</p>}
    </form>
  );
}
