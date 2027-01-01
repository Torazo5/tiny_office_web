"use server";

import { MAX_SAVED_CATALOG_COUNT, normalizeCatalogCount } from "@/lib/browse-catalog";
import { createClient } from "@/lib/supabase/server";

export async function saveBrowseCatalogCount(loadedCount: number) {
  const supabase = await createClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) return;

  const { error } = await supabase.from("browse_catalog_preferences").upsert(
    {
      user_id: data.user.id,
      loaded_count: normalizeCatalogCount(loadedCount, MAX_SAVED_CATALOG_COUNT),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  // The browser already remembers this visit, so report the problem here
  // rather than interrupting someone who is browsing.
  if (error) console.error("[browse] Could not save the catalog count", { code: error.code, message: error.message });
}
