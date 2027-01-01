import "server-only";

import { CATALOG_BATCH_SIZE, MAX_SAVED_CATALOG_COUNT, normalizeCatalogCount } from "@/lib/browse-catalog";
import { createClient } from "@/lib/supabase/server";

/**
 * The count a signed-in listener saved on another visit or device. It is only
 * a convenience, so a failed read is reported but never breaks the home page.
 */
export async function getSavedCatalogCount(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("browse_catalog_preferences")
    .select("loaded_count")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("[browse] Could not load the saved catalog count", { code: error.code, message: error.message });
    return CATALOG_BATCH_SIZE;
  }
  return data ? normalizeCatalogCount(Number(data.loaded_count), MAX_SAVED_CATALOG_COUNT) : CATALOG_BATCH_SIZE;
}
