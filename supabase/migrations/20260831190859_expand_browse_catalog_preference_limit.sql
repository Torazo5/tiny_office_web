alter table public.browse_catalog_preferences
  drop constraint if exists browse_catalog_preferences_loaded_count_check;

alter table public.browse_catalog_preferences
  add constraint browse_catalog_preferences_loaded_count_check
  check (loaded_count between 12 and 300);
