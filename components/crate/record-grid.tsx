"use client";

import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RecordImage } from "@/components/crate/record-image";
import type { CrateRecord } from "@/lib/crate";

export type GridGroup = { key: string; title: string; /** A record is missing while the crate is still being fetched. */ entries: { index: number; record?: CrateRecord }[] };
export type GridStart = number | { group: string };
export type GridHandle = {
  /** Cards on screen, for the animation from and to the crate. */
  visibleCards: () => HTMLElement[];
  scrollToGroup: (key: string) => void;
};

const TITLE_HEIGHT = 58;
/** Room under a picture for two lines of text and the space to the next row. */
const LABEL_HEIGHT = 64;
/** Cards in the server's HTML, and on the first render before anything is measured. */
const FIRST_CARDS = 24;

type Layout = { columns: number; rowHeight: number; viewport: number };

function groupHeight(group: GridGroup, { columns, rowHeight }: Layout) {
  return TITLE_HEIGHT + Math.ceil(group.entries.length / columns) * rowHeight;
}

const Card = memo(function Card({ index, record, isSelected, onSelect }: {
  index: number;
  record: CrateRecord;
  isSelected: boolean;
  onSelect: (index: number) => void;
}) {
  return (
    <li>
      <button type="button" className="grid-card" data-index={index} aria-pressed={isSelected} onClick={() => onSelect(index)}>
        <span className="grid-cover">
          <RecordImage videoId={record.videoId} focus={record.focus} sizes="(max-width: 767px) 40vw, 260px" />
        </span>
        <span className="grid-label">{record.artist}</span>
      </button>
    </li>
  );
});

/**
 * The crate spread out. Only the rows near the screen exist; the rest is empty
 * space of the right height, so 1,500 concerts cost the same as 50.
 */
export function RecordGrid({ ref, groups, selected, firstGroup, start, onSelect, onScroll, onReady, onGroup }: {
  ref: React.Ref<GridHandle>;
  groups: readonly GridGroup[];
  selected: number;
  /** The group shown before anything can be measured. */
  firstGroup?: string;
  /** Where to begin: a saved position, or a group. */
  start: () => GridStart;
  onSelect: (index: number) => void;
  onScroll: (scrollTop: number) => void;
  /** The cards are in their place for the first time. */
  onReady: () => void;
  onGroup: (key: string) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  /** Scroll position in half screens: changes rarely, unlike the position itself. */
  const [half, setHalf] = useState(0);
  const hasStarted = useRef(false);
  const callbacks = useRef({ start, onScroll, onReady, onGroup });
  useLayoutEffect(() => { callbacks.current = { start, onScroll, onReady, onGroup }; });

  const tops = useMemo(() => {
    if (!layout) return null;
    let top = 0;
    return groups.map((group) => {
      const start = top;
      top += groupHeight(group, layout);
      return { key: group.key, top: start };
    });
  }, [groups, layout]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current!;
    const measure = () => {
      const grid = scroller.querySelector("section:not([hidden]) .grid-cards");
      if (!grid) return;
      const widths = getComputedStyle(grid).gridTemplateColumns.split(" ").map(parseFloat);
      const next = { columns: widths.length, rowHeight: Math.round(widths[0] * 0.75) + LABEL_HEIGHT, viewport: scroller.clientHeight };
      setLayout((current) => current && current.columns === next.columns && current.rowHeight === next.rowHeight && current.viewport === next.viewport ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current!;
    if (!layout || !tops || hasStarted.current) return;
    hasStarted.current = true;
    const from = callbacks.current.start();
    scroller.scrollTop = typeof from === "number" ? from : tops.find(({ key }) => key === from.group)?.top ?? 0;
    setHalf(Math.floor(scroller.scrollTop / (layout.viewport / 2)));
  }, [layout, tops]);

  const isReady = layout !== null;
  useLayoutEffect(() => {
    if (!isReady) return;
    // One render later, when the rows at the starting position exist.
    const frame = requestAnimationFrame(() => callbacks.current.onReady());
    return () => cancelAnimationFrame(frame);
  }, [isReady]);

  useEffect(() => {
    const scroller = scrollerRef.current!;
    if (!layout || !tops) return;
    let frame = 0;
    const follow = () => {
      frame = 0;
      const top = scroller.scrollTop;
      setHalf(Math.floor(top / (layout.viewport / 2)));
      callbacks.current.onScroll(top);
      const group = tops.findLast((candidate) => candidate.top <= top + layout.viewport / 3);
      if (group) callbacks.current.onGroup(group.key);
    };
    const schedule = () => { frame ||= requestAnimationFrame(follow); };
    scroller.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", schedule);
    };
  }, [layout, tops]);

  useImperativeHandle(ref, () => ({
    visibleCards: () => {
      const box = scrollerRef.current!.getBoundingClientRect();
      return [...scrollerRef.current!.querySelectorAll<HTMLElement>(".grid-card")].filter((card) => {
        const { top, bottom } = card.getBoundingClientRect();
        return bottom > box.top && top < box.bottom;
      });
    },
    scrollToGroup: (key) => {
      const scroller = scrollerRef.current!;
      const top = tops?.find((candidate) => candidate.key === key)?.top;
      if (top === undefined || !layout) return;
      const distance = top - scroller.scrollTop;
      // Far away: start close by, so the last stretch can still be seen moving.
      if (Math.abs(distance) > layout.viewport * 2) scroller.scrollTop = top - Math.sign(distance) * layout.viewport;
      scroller.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    },
  }), [layout, tops]);

  function moveFocus(event: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -(layout?.columns ?? 1), ArrowDown: layout?.columns ?? 1 }[event.key];
    const card = (event.target as HTMLElement).closest<HTMLElement>(".grid-card");
    if (!step || !card) return;
    event.preventDefault();
    const cards = [...scrollerRef.current!.querySelectorAll<HTMLElement>(".grid-card")];
    cards[Math.min(cards.length - 1, Math.max(0, cards.indexOf(card) + step))]?.focus();
  }

  const shownFrom = layout ? (half - 2) * (layout.viewport / 2) : 0;
  const shownTo = layout ? (half + 5) * (layout.viewport / 2) : 0;

  const firstPosition = Math.max(0, groups.findIndex(({ key }) => key === firstGroup));

  return (
    <div ref={scrollerRef} className="record-grid" onKeyDown={moveFocus}>
      {groups.map((group, position) => {
        let from = 0;
        let to = position === firstPosition ? FIRST_CARDS : 0;
        let style: React.CSSProperties | undefined;
        if (layout && tops) {
          const rows = Math.ceil(group.entries.length / layout.columns);
          const top = tops[position].top + TITLE_HEIGHT;
          const firstRow = Math.min(rows, Math.max(0, Math.floor((shownFrom - top) / layout.rowHeight)));
          const lastRow = Math.min(rows, Math.max(firstRow, Math.ceil((shownTo - top) / layout.rowHeight)));
          from = firstRow * layout.columns;
          to = lastRow * layout.columns;
          style = { paddingTop: firstRow * layout.rowHeight, paddingBottom: (rows - lastRow) * layout.rowHeight };
        }
        return (
          <section key={group.key} aria-label={group.title} hidden={!layout && position < firstPosition}>
            <h2 className="grid-title">{group.title}</h2>
            <ul className="grid-cards" style={style}>
              {group.entries.slice(from, to).map(({ index, record }) => record
                ? <Card key={record.videoId} index={index} record={record} isSelected={index === selected} onSelect={onSelect} />
                : <li key={index} className="grid-waiting" />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
