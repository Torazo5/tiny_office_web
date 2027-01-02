import { NextResponse } from "next/server";
import { recordProductEvent } from "@/lib/product-events";
import { safeNext } from "@/lib/safe-next";
import { exchangeErrorCode, returnedSignInError } from "@/lib/sign-in-error";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = safeNext(requestUrl.searchParams.get("next"));

  const failed = (reason: "cancelled" | "1") => {
    const errorUrl = new URL("/login", requestUrl.origin);
    errorUrl.searchParams.set("error", reason);
    errorUrl.searchParams.set("next", next);
    return NextResponse.redirect(errorUrl);
  };

  // Only short error names are logged, never the address or the sign-in code.
  if (code === null) {
    const { error, code: errorCode, isCancelled } = returnedSignInError(requestUrl.searchParams);
    if (isCancelled) console.info("Sign-in cancelled", { error, error_code: errorCode });
    else console.error("Sign-in failed before the exchange", { error: error ?? "no_code", error_code: errorCode });
    return failed(isCancelled ? "cancelled" : "1");
  }

  const { error } = await (await createClient()).auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Sign-in failed at the exchange", { error_code: exchangeErrorCode(error), status: error.status });
    return failed("1");
  }

  try {
    await recordProductEvent({ eventName: "sign_in_completed", route: next, source: "auth_callback" });
  } catch {
    // Authentication must succeed even when telemetry is unavailable.
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}
