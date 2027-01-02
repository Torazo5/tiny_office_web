import { NextResponse } from "next/server";
import { recordProductEvent } from "@/lib/product-events";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = safeNext(requestUrl.searchParams.get("next"));

  // Without a code the visitor cancelled at Google, or opened this address directly.
  const isSignedIn = code !== null && !(await (await createClient()).auth.exchangeCodeForSession(code)).error;
  if (!isSignedIn) {
    const errorUrl = new URL("/login", requestUrl.origin);
    errorUrl.searchParams.set("error", "1");
    errorUrl.searchParams.set("next", next);
    return NextResponse.redirect(errorUrl);
  }

  try {
    await recordProductEvent({ eventName: "sign_in_completed", route: next, source: "auth_callback" });
  } catch {
    // Authentication must succeed even when telemetry is unavailable.
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}
