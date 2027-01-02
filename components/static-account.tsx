"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AccountItems, AccountLink, AccountLinkWaiting, SignInItem, SignInLink, type Account } from "@/components/account-parts";

/** Asked once per visit, and only by browsers that have a session cookie. */
let asked: Promise<Account | null> | null = null;

function askForAccount() {
  asked ??= fetch("/api/account")
    .then((response) => response.ok ? response.json() as Promise<Account | null> : Promise.reject(new Error("Account unavailable")))
    .catch(() => { asked = null; return null; });
  return asked;
}

const subscribe = () => () => undefined;
const hasSession = () => /(?:^|; )sb-[^=]+-auth-token(?:\.\d+)?=/.test(document.cookie);

/**
 * The account part of the header on prebuilt pages. Those are one file for
 * everyone, so the browser asks who is signed in after the page is there.
 */
export function StaticAccount({ part }: { part: "link" | "items" }) {
  const mayBeSignedIn = useSyncExternalStore(subscribe, hasSession, () => false);
  const [account, setAccount] = useState<Account | null | undefined>(undefined);

  useEffect(() => {
    if (!mayBeSignedIn) return;
    let isCurrent = true;
    askForAccount().then((answer) => { if (isCurrent) setAccount(answer); });
    return () => { isCurrent = false; };
  }, [mayBeSignedIn]);

  const isSignedIn = mayBeSignedIn && account !== null;
  if (part === "items") return isSignedIn ? account && <AccountItems isAdmin={account.isAdmin} /> : <SignInItem />;
  if (!isSignedIn) return <SignInLink />;
  return account ? <AccountLink displayName={account.displayName} avatarUrl={account.avatarUrl} /> : <AccountLinkWaiting />;
}
