import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/admin-session";
import { getCurrentUser } from "@/lib/auth";
import { getUserProfile } from "@/lib/profile-data";
import type { Account } from "@/components/account-parts";

/** Who is signed in, for the header of pages that are the same file for everyone. */
export async function GET() {
  const user = await getCurrentUser();
  let account: Account | null = null;
  if (user) {
    const [{ displayName, avatarUrl }, isAdmin] = await Promise.all([getUserProfile(user.id), isAdminSession(user.id)]);
    account = { displayName, avatarUrl, isAdmin };
  }
  return NextResponse.json(account, { headers: { "Cache-Control": "private, no-store" } });
}
