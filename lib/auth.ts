import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user;
});

/**
 * Whether this browser carries a session cookie. It needs no network call, so
 * pages can show the right layout at once, but it proves nothing: use
 * getCurrentUser() before reading or writing anything private.
 */
export async function hasSessionCookie() {
  return (await cookies()).getAll().some(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name));
}
