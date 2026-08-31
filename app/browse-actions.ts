"use server";

import {
  normalizeBrowseCatalogCount,
} from "@/lib/browse-catalog-preferences";
import { createClient } from "@/lib/supabase/server";

export async function saveBrowseCatalogCount(loadedCount: number) {
  const supabase = await createClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError || !data.user) return;

  const { error } = await supabase.from("browse_catalog_preferences").upsert(
    {
      user_id: data.user.id,
      loaded_count: normalizeBrowseCatalogCount(loadedCount),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(`Saving Browse catalog preference: ${error.message}`);
}
