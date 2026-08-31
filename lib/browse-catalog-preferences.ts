import "server-only";

import { createClient } from "@/lib/supabase/server";

export const DEFAULT_BROWSE_CATALOG_COUNT = 12;
export const MAX_PERSISTED_BROWSE_CATALOG_COUNT = 300;
export const MAX_INITIAL_BROWSE_CATALOG_COUNT = 60;

type BrowseCatalogPreferenceRow = {
  loaded_count: number | string;
};

export function normalizeBrowseCatalogCount(value: number) {
  if (!Number.isFinite(value)) return DEFAULT_BROWSE_CATALOG_COUNT;
  return Math.min(
    MAX_PERSISTED_BROWSE_CATALOG_COUNT,
    Math.max(DEFAULT_BROWSE_CATALOG_COUNT, Math.floor(value)),
  );
}

export async function getBrowseCatalogCount(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("browse_catalog_preferences")
    .select("loaded_count")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new Error(`Loading Browse catalog preference: ${error.message}`);
  if (!data) return DEFAULT_BROWSE_CATALOG_COUNT;

  return normalizeBrowseCatalogCount(Number((data as BrowseCatalogPreferenceRow).loaded_count));
}
