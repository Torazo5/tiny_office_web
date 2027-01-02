"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid, Package } from "lucide-react";
import { trackEvent } from "@/components/analytics";
import { CrateStage, type CrateHandle } from "@/components/crate/crate-stage";
import { RecordGrid, type GridGroup, type GridHandle, type GridStart } from "@/components/crate/record-grid";
import { SongPanel } from "@/components/crate/song-panel";
import { FIND_IN_CRATE_EVENT } from "@/components/player-bar";
import { searchFieldClass } from "@/components/search-form";
import { Crate, CRATE_PLACE_COOKIE, formatCratePlace, GENRES, unpackRecord, type CrateRecord, type CrateRow, type CrateSlice } from "@/lib/crate";
import { buildSearchIndex, searchCrate } from "@/lib/crate-search";
import { DEFAULT_PLAYBACK_SETTINGS, type PlaybackSettings } from "@/lib/playback-settings";
import { departingVideoId, departRecord, flyRecord, landRecord, MELTS_AT, prefersStillness, UNDER_PLAYER } from "@/lib/record-flight";
import { concertPlayback, warmUpPlayer } from "@/lib/site-playback";
import "./crate.css";

/** Kept for this tab, so coming back is immediate. Empty after a refresh: then the server knows the place from a cookie. */
let remembered: { crate: Crate; videoId: string; isSpread: boolean; gridTop: number } | null = null;

const SETTLE = "cubic-bezier(0.22, 0.9, 0.24, 1)";
const KEY_PACE_MS = 150;
const GRID_TOP_KEY = "tiny-office:grid-top";

function readGridTop() {
  try {
    const top = Number(window.sessionStorage.getItem(GRID_TOP_KEY));
    return top > 0 ? top : null;
  } catch {
    return null;
  }
}

type Props = {
  slice: CrateSlice;
  initialIndex: number;
  initialSpread: boolean;
  initialQuery: string;
  /** Results the server found for ?q=, because the page only carries part of the crate. */
  initialResults: number[] | null;
  hasSession: boolean;
  settingsPromise: Promise<PlaybackSettings>;
  logo: React.ReactNode;
  nav: React.ReactNode;
};

function useWholeCrate(slice: CrateSlice) {
  const [crate, setCrate] = useState(() => remembered?.crate ?? Crate.fromSlice(slice));
  useEffect(() => {
    let isCurrent = true;
    fetch("/api/crate")
      .then((response) => response.ok ? response.json() as Promise<CrateRow[]> : Promise.reject(new Error("Crate unavailable")))
      .then((rows) => { if (isCurrent) setCrate(Crate.from(rows.map(unpackRecord))); })
      // The records that came with the page still work, and the next visit tries again.
      .catch(() => undefined);
    return () => { isCurrent = false; };
  }, []);
  return crate;
}

/** Cards fly out of the crate, or back into it. */
function moveCards(cards: HTMLElement[], stack: { left: number; top: number; width: number; height: number }, selected: number, isOut: boolean) {
  const moves = cards.map((card) => {
    const cover = card.querySelector<HTMLElement>(".grid-cover")!;
    const box = cover.getBoundingClientRect();
    return { card, cover, box };
  });
  return moves.flatMap(({ card, cover, box }, position) => {
    const isSelected = Number(card.dataset.index) === selected;
    const order = Math.min(position, 20);
    const away = {
      transform: `translate3d(${stack.left + stack.width / 2 - box.left - box.width / 2}px, ${stack.top + stack.height / 2 - box.top - box.height / 2}px, 0) scale(${stack.height / box.height}) rotate(${isSelected ? 0 : ((position % 5) - 2) * 1.4}deg)`,
    };
    const timing = { duration: isOut ? 440 : 330, delay: isOut ? order * 9 : (20 - order) * 3, easing: isOut ? SETTLE : "cubic-bezier(0.35, 0.1, 0.2, 1)", fill: "both" as const };
    card.dataset.moving = "true";
    card.style.zIndex = isSelected ? "99" : String(60 - order);
    const label = card.querySelector(".grid-label")!;
    return [
      cover.animate(isOut ? [away, { transform: "none" }] : [{ transform: "none" }, away], timing),
      // The crate's front covers the foot of its records, so a card fades once it is in place: the ones behind first, unseen.
      ...(isOut ? [] : [cover.animate([{ opacity: 1 }, { opacity: 1, offset: isSelected ? 0.86 : 0.78 }, { opacity: 0, offset: isSelected ? 1 : 0.9 }, { opacity: 0 }], { ...timing, easing: "linear" })]),
      label.animate(isOut ? [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], timing),
    ];
  });
}

export function CrateHome({ slice, initialIndex, initialSpread, initialQuery, initialResults, hasSession, settingsPromise, logo, nav }: Props) {
  const crate = useWholeCrate(slice);
  const stageRef = useRef<CrateHandle>(null);
  const gridRef = useRef<GridHandle>(null);
  const homeRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const genresRef = useRef<HTMLElement>(null);

  const [startIndex] = useState(() => {
    const videoId = remembered && (departingVideoId() ?? remembered.videoId);
    const index = videoId ? crate.indexOf(videoId) : -1;
    return index < 0 ? initialIndex : index;
  });
  /** The record in front, by id: its place can change when the crate is updated. */
  const [frontId, setFrontId] = useState(() => crate.recordAt(startIndex)?.videoId ?? "");
  const [frontIndex, setFrontIndex] = useState(startIndex);
  const [isSpread, setIsSpread] = useState(() => remembered?.isSpread ?? initialSpread);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [gridGenre, setGridGenre] = useState<string | null>(null);

  const [seenCrate, setSeenCrate] = useState(crate);
  if (seenCrate !== crate) {
    setSeenCrate(crate);
    const index = crate.indexOf(frontId);
    if (index >= 0) setFrontIndex(index);
    else setFrontId(crate.recordAt(crate.settle(frontIndex))?.videoId ?? "");
  }

  /* ---- search: typing filters at once, and the address follows a moment later ---- */
  const urlQuery = useSearchParams().get("q")?.trim() ?? "";
  const [query, setQuery] = useState(() => remembered ? urlQuery : initialQuery);
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery);
  const [writtenQuery, setWrittenQuery] = useState(urlQuery);
  if (seenUrlQuery !== urlQuery) {
    setSeenUrlQuery(urlQuery);
    // Changed by a link or by Back, not by typing here.
    if (urlQuery !== writtenQuery) {
      setWrittenQuery(urlQuery);
      setQuery(urlQuery);
    }
  }
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === writtenQuery) return;
    const timer = window.setTimeout(() => {
      setWrittenQuery(trimmed);
      window.history.replaceState(null, "", trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
      if (trimmed) trackEvent({ eventName: "search_submitted", source: "search_results", queryLength: trimmed.length });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [query, writtenQuery]);

  const searchIndex = useMemo(() => buildSearchIndex(crate), [crate]);
  const searched = useDeferredValue(query.trim());
  const results = useMemo(() => {
    if (!searched) return null;
    if (!crate.isComplete && initialResults && searched === initialQuery) {
      return initialResults.flatMap((index) => { const record = crate.recordAt(index); return record ? [{ index, record }] : []; });
    }
    return searchCrate(searchIndex, searched);
  }, [crate, initialQuery, initialResults, searchIndex, searched]);

  /* ---- crate and grid ---- */
  const isSearching = query.trim() !== "";
  const wantsGrid = isSpread || isSearching;
  const [isGridMounted, setIsGridMounted] = useState(wantsGrid);
  if (wantsGrid && !isGridMounted) setIsGridMounted(true);
  const gridMove = useRef<{ animations: Animation[]; isOut: boolean } | null>(null);
  const isGridOpening = useRef(false);
  const wantsGridNow = useRef(wantsGrid);
  const gridTop = useRef(remembered?.gridTop ?? 0);
  /** Null means where it was: when the grid is there from the start, after Back or a refresh. */
  const gridStart = useRef<GridStart | null>(null);

  const front = crate.recordAt(frontIndex);
  const section = crate.sectionAt(frontIndex);
  const genre = section ? GENRES[section.genre] : null;

  const groups = useMemo((): GridGroup[] => {
    if (results) {
      return results.length === 0 ? [] : [{
        key: "results",
        title: results.length === 1 ? "1 concert" : `${results.length} concerts`,
        entries: results.map(({ index, record }) => ({ index, record })),
      }];
    }
    return crate.sections.map(({ genre: position, start, count }) => ({
      key: GENRES[position],
      title: GENRES[position],
      entries: Array.from({ length: count }, (_, offset) => start + 1 + offset).map((index) => ({ index, record: crate.recordAt(index) })),
    }));
  }, [crate, results]);

  function finishMove(animations: Animation[]) {
    Promise.all(animations.map((animation) => animation.finished)).then(() => {
      if (gridMove.current?.animations !== animations) return;
      gridMove.current = null;
      document.querySelectorAll<HTMLElement>(".grid-card[data-moving]").forEach((card) => { delete card.dataset.moving; });
      if (wantsGridNow.current) animations.forEach((animation) => animation.cancel());
      else setIsGridMounted(false);
    }, () => undefined);
  }

  function startMove(isOut: boolean) {
    const box = stageRef.current?.pictureBox();
    const cards = gridRef.current?.visibleCards() ?? [];
    const animations = box && !prefersStillness() ? moveCards(cards, box, frontIndex, isOut) : [];
    gridMove.current = { animations, isOut };
    finishMove(animations);
  }

  useLayoutEffect(() => {
    if (wantsGridNow.current === wantsGrid) return;
    wantsGridNow.current = wantsGrid;
    const move = gridMove.current;
    if (move) {
      // Changed your mind halfway: the cards turn around where they are.
      move.animations.forEach((animation) => animation.reverse());
      move.isOut = !move.isOut;
      finishMove(move.animations);
    } else if (wantsGrid) {
      isGridOpening.current = true;
    } else {
      startMove(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of view starts a move
  }, [wantsGrid]);

  function startOfGrid(): GridStart {
    if (gridStart.current !== null) return gridStart.current;
    if (remembered?.gridTop) return remembered.gridTop;
    return readGridTop() ?? (results ? 0 : { group: genre ?? "" });
  }

  function gridReady() {
    if (!isGridOpening.current) return;
    isGridOpening.current = false;
    startMove(true);
  }

  /* ---- what the visitor does ---- */
  const bringForward = useCallback((index: number) => {
    setFrontIndex(index);
    setFrontId(crate.recordAt(index)?.videoId ?? "");
  }, [crate]);

  function spread(next: boolean) {
    if (next && !wantsGrid) gridStart.current = { group: genre ?? "" };
    if (!next) setQuery("");
    setIsSpread(next);
    setIsSheetOpen(false);
  }

  const settingsRef = useRef<PlaybackSettings>(DEFAULT_PLAYBACK_SETTINGS);
  useEffect(() => { settingsPromise.then((settings) => { settingsRef.current = settings; }, () => undefined); }, [settingsPromise]);

  const play = useCallback((record: CrateRecord | undefined, song?: number) => {
    if (!record) return;
    const state = concertPlayback.getState();
    if (state.isStarted && state.concert?.videoId === record.videoId) {
      if (song === undefined) return concertPlayback.toggle();
      concertPlayback.seek(state.concert.songs[song]?.clipStart ?? record.songs[song].clipStart);
      if (!state.isPlaying) concertPlayback.resume();
      return;
    }
    const from = stageRef.current?.pictureBox();
    const isCrateShown = from && !wantsGridNow.current;
    const { onlySongs, autoplay, settings } = state;
    const preferences = state.isStarted ? { onlySongs, autoplay, settings } : { onlySongs: false, autoplay: true, settings: settingsRef.current };
    const { videoId, artist, duration, songs } = record;
    concertPlayback.play({ videoId, artist, duration, songs }, songs[song ?? 0]?.clipStart ?? 0, preferences);
    trackEvent({ eventName: "performance_opened", source: "crate", performanceVideoId: videoId });
    if (hasSession) {
      // A signed-in listener may have chosen other song times for this concert.
      fetch(`/api/concert/${videoId}`).then((response) => response.ok ? response.json() : null)
        .then((concert) => { if (concert) concertPlayback.updateConcert(concert); }, () => undefined);
    }
    if (isCrateShown) {
      const isDocked = window.matchMedia("(orientation: landscape) and (max-height: 500px)").matches;
      const isPhone = window.innerWidth < 768 && !isDocked;
      const width = isDocked ? 280 : isPhone ? Math.min(356, Math.max(200, window.innerWidth - 164)) : 356;
      flyRecord({
        videoId, from, focus: record.focus, lift: Math.min(150, from.height * 0.42), duration: 600, zIndex: UNDER_PLAYER,
        to: { left: isDocked ? window.innerWidth - 290 : 12, top: isDocked ? 20 : window.innerHeight - (isPhone ? 262 : 202), width, height: 200 },
      });
    }
  }, [hasSession]);

  const playFront = useCallback((song?: number) => play(front, song), [front, play]);
  const dividerPressed = useCallback((index: number) => stageRef.current?.goTo(index + 1), []);

  function jumpTo(position: number) {
    if (wantsGrid) {
      gridRef.current?.scrollToGroup(GENRES[crate.sections[position].genre]);
      return;
    }
    stageRef.current?.goTo(crate.sections[position].start + 1);
  }

  function select(index: number) {
    stageRef.current?.goTo(index, true);
    bringForward(index);
    if (window.matchMedia("(max-width: 767px)").matches) setIsSheetOpen(true);
  }

  // The panel follows the first result, as it follows the front record.
  const [shownResults, setShownResults] = useState(results);
  if (shownResults !== results) {
    setShownResults(results);
    if (results?.length && !results.some(({ index }) => index === frontIndex)) bringForward(results[0].index);
  }
  useEffect(() => {
    if (wantsGrid) stageRef.current?.goTo(frontIndex, true);
  }, [frontIndex, wantsGrid]);

  const actions = useRef({ playFront, spread, jumpTo, bringForward });
  useLayoutEffect(() => { actions.current = { playFront, spread, jumpTo, bringForward }; });

  /* ---- arriving, leaving and remembering ---- */
  useLayoutEffect(() => {
    const box = stageRef.current?.pictureBox();
    const videoId = departingVideoId();
    if (!box || !videoId || wantsGridNow.current) return;
    const floor = homeRef.current?.querySelector(".crate-box")?.getBoundingClientRect().top;
    const flight = landRecord(videoId, box, { focus: crate.recordAt(startIndex)?.focus, isMelting: true, floor, zIndex: UNDER_PLAYER });
    if (!flight) return;
    // Its place in the crate is empty until it is nearly there.
    const home = homeRef.current;
    home?.setAttribute("data-record-away", "");
    const timer = window.setTimeout(() => home?.removeAttribute("data-record-away"), Number(flight.effect?.getComputedTiming().duration ?? 0) * MELTS_AT);
    return () => {
      window.clearTimeout(timer);
      home?.removeAttribute("data-record-away");
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arriving
  }, []);

  useEffect(() => {
    const warm = () => warmUpPlayer();
    window.addEventListener("pointerdown", warm, { once: true, passive: true });
    window.addEventListener("keydown", warm, { once: true });
    return () => {
      window.removeEventListener("pointerdown", warm);
      window.removeEventListener("keydown", warm);
    };
  }, []);

  useEffect(() => {
    if (!frontId) return;
    remembered = { crate, videoId: frontId, isSpread, gridTop: gridTop.current };
    const timer = window.setTimeout(() => {
      document.cookie = `${CRATE_PLACE_COOKIE}=${formatCratePlace({ videoId: frontId, isSpread })}; path=/; samesite=lax`;
    }, 250);
    return () => window.clearTimeout(timer);
  }, [crate, frontId, isSpread]);

  useEffect(() => {
    const save = () => {
      try {
        window.sessionStorage.setItem(GRID_TOP_KEY, String(Math.round(gridTop.current)));
      } catch {
        // Storage can be blocked; the grid then starts at the record's genre.
      }
    };
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, []);

  useEffect(() => {
    const find = (event: Event) => {
      const index = crate.indexOf((event as CustomEvent<string>).detail);
      if (index < 0) return;
      const wasGrid = wantsGridNow.current;
      actions.current.spread(false);
      stageRef.current?.goTo(index, wasGrid);
      actions.current.bringForward(index);
    };
    window.addEventListener(FIND_IN_CRATE_EVENT, find);
    return () => window.removeEventListener(FIND_IN_CRATE_EVENT, find);
  }, [crate]);

  useEffect(() => {
    let steppedAt = 0;
    const press = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") setIsSheetOpen(false);
      if (target.closest("input, textarea, select, [role=dialog], .player-bar, .site-menu, .record-grid")) return;
      const isOnControl = target.closest("button, a") !== null;
      if (event.key === " " && !isOnControl) {
        event.preventDefault();
        if (concertPlayback.getState().isStarted) concertPlayback.toggle();
        else actions.current.playFront();
      }
      if (wantsGridNow.current) return;
      if (event.key === "Enter" && !isOnControl) return actions.current.playFront();
      const direction = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key] as 1 | -1 | undefined;
      const jump = { PageDown: 1, PageUp: -1, Home: -Infinity, End: Infinity }[event.key];
      if (direction) {
        event.preventDefault();
        // A held key flips at a steady pace; separate presses always count.
        if (event.repeat && performance.now() - steppedAt < KEY_PACE_MS) return;
        steppedAt = performance.now();
        stageRef.current?.step(direction);
      } else if (jump) {
        event.preventDefault();
        if (jump === -Infinity) stageRef.current?.goTo(crate.settle(0));
        else if (jump === Infinity) stageRef.current?.goTo(crate.length - 1);
        else {
          const now = crate.sections.findIndex((candidate) => candidate.genre === section?.genre);
          const next = Math.min(crate.sections.length - 1, Math.max(0, now + jump));
          actions.current.jumpTo(next);
        }
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [crate, section?.genre]);

  // Keeps the current genre in sight in the row of genres on a phone.
  const shownGenre = wantsGrid ? gridGenre ?? genre : genre;
  useEffect(() => {
    const list = genresRef.current;
    const current = list?.querySelector<HTMLElement>("[aria-current=true]");
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    list.scrollTo({ left: current.offsetLeft - 16, behavior: prefersStillness() ? "auto" : "smooth" });
  }, [shownGenre]);

  const openConcert = useCallback(() => {
    if (!front) return;
    trackEvent({ eventName: "performance_opened", source: "crate", performanceVideoId: front.videoId });
    const box = stageRef.current?.pictureBox();
    if (box && !wantsGridNow.current) departRecord(front.videoId, box, front.focus);
  }, [front]);

  return (
    <div ref={homeRef} className="crate-home" data-view={wantsGrid ? "grid" : "crate"} data-searching={isSearching}>
      <h1 className="sr-only">Tiny Desk concerts, song by song</h1>
      <header className="crate-header">
        {logo}
        <form role="search" action="/" method="get" className="crate-search" onSubmit={(event) => { event.preventDefault(); searchRef.current?.blur(); }}>
          <input
            ref={searchRef}
            type="search"
            name="q"
            value={query}
            onChange={(event) => { gridStart.current = 0; setQuery(event.target.value); }}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              setQuery("");
              searchRef.current?.blur();
            }}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Find artist or song"
            aria-label="Find an artist or song"
            className={searchFieldClass}
          />
        </form>
        <div className="view-switch" role="group" aria-label="View">
          <button type="button" aria-pressed={!wantsGrid} onClick={() => spread(false)} title="Crate">
            <Package aria-hidden size={20} strokeWidth={2.2} /><span>Crate</span>
          </button>
          <button type="button" aria-pressed={wantsGrid} onClick={() => spread(true)} title="Spread out">
            <LayoutGrid aria-hidden size={20} strokeWidth={2.2} /><span>Spread out</span>
          </button>
        </div>
        {nav}
      </header>

      <nav ref={genresRef} className="crate-genres" aria-label="Genres">
        {crate.sections.map(({ genre: position }, order) => (
          <button key={position} type="button" aria-current={GENRES[position] === shownGenre} onClick={() => jumpTo(order)}>{GENRES[position]}</button>
        ))}
      </nav>

      <div className="crate-room">
        <p id="crate-help" className="sr-only">Arrow keys flip one record at a time, Page Up and Page Down go to another genre, and Enter plays the record in front.</p>
        <CrateStage
          ref={stageRef}
          crate={crate}
          initialIndex={startIndex}
          isHidden={wantsGrid}
          onFront={bringForward}
          onPlay={playFront}
          onDividerPressed={dividerPressed}
        />
        {isGridMounted && (results?.length === 0
          ? (
            <div className="record-grid crate-nothing" role="status">
              <p>Nothing matches “{searched}”.</p>
              <p>Try another artist or song, or <Link href={`/song-request?q=${encodeURIComponent(searched)}`}>ask for it to be added</Link>.</p>
            </div>
          )
          : (
            <RecordGrid
              key={results ? "results" : "all"}
              ref={gridRef}
              groups={groups}
              selected={frontIndex}
              firstGroup={genre ?? undefined}
              start={startOfGrid}
              onSelect={select}
              onScroll={(top) => {
                gridTop.current = top;
                if (remembered) remembered.gridTop = top;
              }}
              onReady={gridReady}
              onGroup={setGridGenre}
            />
          ))}
      </div>

      <SongPanel record={front} isOpen={isSheetOpen} onOpenChange={setIsSheetOpen} onPlay={playFront} onOpenConcert={openConcert} />
      <div className="crate-shelf wood" data-stands-on-bar aria-hidden />
      <p className="sr-only" role="status">{results && `${results.length} ${results.length === 1 ? "concert" : "concerts"} found`}</p>
    </div>
  );
}
