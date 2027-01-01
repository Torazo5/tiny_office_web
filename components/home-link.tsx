"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * Link to the catalogue. The home page has no loading skeleton, because one
 * would shrink the page during a refresh and lose the scroll position. So the
 * real page is fetched as soon as someone points at, touches or focuses this.
 */
export function HomeLink(props: Omit<ComponentProps<typeof Link>, "href" | "prefetch">) {
  const [isIntended, setIsIntended] = useState(false);
  const intend = () => setIsIntended(true);
  return (
    <Link
      {...props}
      href="/"
      prefetch={isIntended ? true : null}
      onPointerEnter={intend}
      onTouchStart={intend}
      onFocus={intend}
    />
  );
}
