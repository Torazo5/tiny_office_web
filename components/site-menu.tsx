"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Menu, MessageSquare, X } from "lucide-react";
import { OPEN_FEEDBACK_EVENT } from "@/components/feedback-dialog";

export const menuItemClass = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[18px] font-semibold tracking-[-0.015em] transition-colors hover:bg-foreground/10";

/**
 * Every place on the site. On the crate page it opens over the crate. Elsewhere
 * it pushes the page down, because on a concert page the video may be right
 * under it, and nothing may cover that.
 */
export function SiteMenu({ isOverlay, children }: { isOverlay: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [openOn, setOpenOn] = useState<string | null>(null);
  // Going somewhere closes it.
  const isOpen = openOn === pathname;

  useEffect(() => {
    if (!isOpen) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpenOn(null);
    };
    const closeWithKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenOn(null);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeWithKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeWithKey);
    };
  }, [isOpen]);

  return (
    <div ref={rootRef} data-open={isOpen} className="site-menu contents">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={isOpen ? "Close menu" : "Open menu"}
        onClick={() => setOpenOn(isOpen ? null : pathname)}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-foreground/10 transition-[background-color,transform] duration-150 hover:bg-foreground/20 active:scale-95 md:size-11"
      >
        {isOpen ? <X aria-hidden size={22} strokeWidth={2.4} /> : <Menu aria-hidden size={22} strokeWidth={2.4} />}
      </button>
      <div
        id={panelId}
        hidden={!isOpen}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) setOpenOn(null);
        }}
        className={`site-menu-panel ${isOverlay
          ? "absolute top-full right-3 z-60 max-h-[calc(100dvh-5rem-var(--player-bar-height))] w-[min(20rem,calc(100%-1.5rem))] overflow-y-auto rounded-xl bg-popover p-2 shadow-[0_18px_50px_#0009] md:right-6"
          : "order-last basis-full rounded-xl bg-popover p-2 sm:columns-2 lg:columns-3"}`}
      >
        {children}
        <button
          type="button"
          className={menuItemClass}
          onClick={() => {
            setOpenOn(null);
            window.dispatchEvent(new Event(OPEN_FEEDBACK_EVENT));
          }}
        >
          <MessageSquare aria-hidden className="size-5 text-primary" />
          Send feedback
        </button>
      </div>
    </div>
  );
}
