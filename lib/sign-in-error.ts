/** Supabase's short error names, such as `signup_disabled`. Anything else in the address is not logged. */
function shortCode(value: string | null | undefined) {
  return value ? (/^[a-z0-9_]{1,64}$/i.test(value) ? value : "unreadable") : undefined;
}

/**
 * Why Google or Supabase sent someone back without signing them in. Supabase
 * also says `access_denied` when it refuses someone itself, but then it adds a
 * code of its own.
 */
export function returnedSignInError(params: URLSearchParams) {
  const error = shortCode(params.get("error"));
  const code = shortCode(params.get("error_code"));
  return { error, code, isCancelled: error === "access_denied" && (!code || code === "access_denied") };
}

/** The short name of an error from exchanging the sign-in code. */
export function exchangeErrorCode(error: { code?: string; name: string }) {
  return shortCode(error.code) ?? shortCode(error.name);
}
