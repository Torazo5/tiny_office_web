"use server";

import { redirect } from "next/navigation";
import { endAdminSession } from "@/lib/admin-session";
import { createClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  await endAdminSession();
  redirect("/");
}
