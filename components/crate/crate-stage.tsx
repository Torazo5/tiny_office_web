"use client";

import { memo, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { GENRES, sleeveAt, songCount, type Crate } from "@/lib/crate";
import { CrateMotion, IN_FRONT, poseAt, SLOT_COUNT } from "@/lib/crate-motion";
import { prefersStillness, recordPicture, type Box } from "@/lib/record-flight";
import { isMissingPicture, loadSharpPicture, needsSharpPicture } from "@/lib/sharp-picture";
import { concertPlayback } from "@/lib/site-playback";

const DRAG_START_PX = 7;
/** Pull this far for one record. */
const DRAG_RECORD_PX = 46;
const WHEEL_RECORD_PX = 30;
/** One record at a time, at a steady pace, however fast the wheel or key repeats. */
const WHEEL_PACE_MS = 170;
/** Pictures are fetched this many records ahead, and decoded before they are seen. */
const READY_BEHIND = 7;
const READY_BEFORE_TOUCH = 3;
/** Once the crate is still this long, the front record and its neighbours get the large picture. */
const SHARPEN_AFTER_MS = 120;

export type CrateHandle = {
  goTo: (index: number, isInstant?: boolean) => void;
  step: (direction: 1 | -1) => boolean;
  focus: () => void;
  /** Where the front record's picture is, or will be once the crate is still. */
  pictureBox: () => Box | null;
};

type Slot = {
  root: HTMLElement;
  name: HTMLElement;
  note: HTMLElement;
  image: HTMLImageElement;
  shade: HTMLElement;
  index: number | null;
  imageFor: string | null;
  transform: string;
  opacity: string;
  shadeOpacity: string;
};

function noteFor(crate: Crate, index: number) {
  const record = crate.recordAt(index);
  if (!record) return "";
  const { concert, isStarted, isPlaying } = concertPlayback.getState();
  if (isStarted && concert?.videoId === record.videoId) return isPlaying ? "Playing" : "Paused";
  return songCount(record);
}

/** The same pose the animation uses, in CSS, so the crate is right in the server's HTML. */
function restingStyle(depth: number, index: number): React.CSSProperties {
  const pose = poseAt(depth, 0);
  const { paper, ink } = sleeveAt(index);
  return {
    "--paper": paper,
    "--paper-ink": ink,
    zIndex: 1000 - depth,
    transform: depth < 0 ? "translate3d(0, 46px, 0)" : `translate3d(0, calc(var(--gap) * ${pose.y}), 0) scale(${pose.scale})`,
    opacity: depth < 0 ? 0 : `clamp(0, calc(var(--names) + 1 - ${depth}), 1)`,
  } as React.CSSProperties;
}

/**
 * The records. React draws them once; from then on the same few elements are
 * reused and moved directly, so flipping never renders React and the number of
 * elements and pictures stays the same however far you go.
 */
export const CrateStage = memo(function CrateStage({ ref, crate, initialIndex, isHidden, onFront, onPlay, onDividerPressed }: {
  ref: React.Ref<CrateHandle>;
  crate: Crate;
  initialIndex: number;
  isHidden: boolean;
  /** Called as soon as another record is on its way to the front. */
  onFront: (index: number) => void;
  onPlay: () => void;
  onDividerPressed: (index: number) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const gapRef = useRef<HTMLElement>(null);
  const engineRef = useRef<ReturnType<typeof createEngine> | null>(null);
  // What the server drew. Later changes are made by the engine, not by React.
  const [drawn] = useState(() => ({ crate, index: initialIndex, isHidden }));
  const latest = useRef({ crate, onFront, onPlay, onDividerPressed });

  useLayoutEffect(() => {
    latest.current = { crate, onFront, onPlay, onDividerPressed };
  });

  useLayoutEffect(() => {
    const engine = createEngine({
      stage: stageRef.current!,
      stack: stackRef.current!,
      gapProbe: gapRef.current!,
      index: drawn.index,
      isHidden: drawn.isHidden,
      latest,
    });
    engineRef.current = engine;
    return () => engine.destroy();
  }, [drawn]);

  useLayoutEffect(() => { engineRef.current?.crateChanged(); }, [crate]);
  useEffect(() => { engineRef.current?.setHidden(isHidden); }, [isHidden]);

  useImperativeHandle(ref, () => ({
    goTo: (index, isInstant) => engineRef.current?.goTo(index, isInstant),
    step: (direction) => engineRef.current?.step(direction) ?? false,
    focus: () => stageRef.current?.focus({ preventScroll: true }),
    pictureBox: () => engineRef.current?.pictureBox() ?? null,
  }), []);

  return (
    <div
      ref={stageRef}
      className="crate-stage"
      role="slider"
      tabIndex={isHidden ? -1 : 0}
      aria-label="Record crate"
      aria-orientation="vertical"
      aria-describedby="crate-help"
      aria-valuemin={1}
      aria-valuemax={drawn.crate.length}
      aria-valuenow={drawn.index}
      aria-hidden={isHidden}
    >
      <div ref={stackRef} className="crate-stack">
        <i className="crate-side" />
        <i className="crate-side" />
        {Array.from({ length: SLOT_COUNT }, (_, slot) => {
          const first = drawn.index - IN_FRONT;
          const index = first + ((((slot - first) % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT);
          const depth = index - drawn.index;
          const item = drawn.crate.itemAt(index);
          const record = item?.kind === "record" ? item.record : null;
          const hasPicture = record && depth >= 0 && depth <= (drawn.isHidden ? 0 : 1);
          return (
            <div
              key={slot}
              className="crate-slot"
              data-kind={item?.kind ?? "none"}
              data-front={depth === 0}
              style={restingStyle(depth, index)}
            >
              <div className="crate-record">
                <div className="crate-name">
                  <b>{item?.kind === "divider" ? GENRES[item.genre] : record?.artist}</b>
                  <small>{record && songCount(record)}</small>
                </div>
                <div className="crate-picture">
                  {/* eslint-disable-next-line @next/next/no-img-element -- sized and swapped by the engine */}
                  <img
                    alt=""
                    draggable={false}
                    decoding={depth === 0 ? "sync" : "async"}
                    fetchPriority={depth === 0 && !drawn.isHidden ? "high" : "low"}
                    className="record-image"
                    data-ready={Boolean(hasPicture)}
                    data-video={hasPicture ? record.videoId : undefined}
                    src={hasPicture ? recordPicture(record.videoId, "sddefault") : undefined}
                    style={{ "--focus": record?.focus ?? 50 } as React.CSSProperties}
                  />
                </div>
                <div className="crate-shade" style={{ opacity: poseAt(depth, 0).shade }} />
              </div>
            </div>
          );
        })}
        <div className="crate-box wood"><i /></div>
      </div>
      <i ref={gapRef} className="crate-gap-probe" />
    </div>
  );
});

function createEngine({ stage, stack, gapProbe, index: startIndex, isHidden: startsHidden, latest }: {
  stage: HTMLElement;
  stack: HTMLElement;
  gapProbe: HTMLElement;
  index: number;
  isHidden: boolean;
  latest: React.RefObject<{ crate: Crate; onFront: (index: number) => void; onPlay: () => void; onDividerPressed: (index: number) => void }>;
}) {
  const crate = () => latest.current.crate;
  const motion = new CrateMotion(startIndex, crate().length, (index) => crate().isDivider(index));
  const slots: Slot[] = [...stack.querySelectorAll<HTMLElement>(".crate-slot")].map((root) => ({
    root,
    name: root.querySelector("b")!,
    note: root.querySelector("small")!,
    image: root.querySelector("img")!,
    shade: root.querySelector(".crate-shade")!,
    index: null,
    imageFor: root.querySelector("img")!.dataset.video ?? null,
    transform: "",
    opacity: "",
    shadeOpacity: "",
  }));
  const slotAt = (p: number) => slots[((p % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT];

  let frame = 0;
  let last = 0;
  let isHidden = startsHidden;
  let readyBehind = READY_BEFORE_TOUCH;
  let front = startIndex;
  let sharpenTimer = 0;
  let size = { gap: 30, names: 6, width: 0, height: 0, stageHeight: 0, windowWidth: 0, windowHeight: 0 };
  /** Eases the spacing when the crate is resized, from the old values to the new. */
  let spacing: { gap: number; names: number; at: number } | null = null;
  let resizing: Animation | null = null;

  /* ---- what each element shows ---- */

  function loadPicture(slot: Slot, videoId: string) {
    if (slot.imageFor === videoId) return;
    slot.imageFor = videoId;
    const { image } = slot;
    image.dataset.ready = "false";
    image.decoding = "async";
    image.fetchPriority = "auto";
    image.src = recordPicture(videoId, "sddefault");
    const show = () => { if (slot.imageFor === videoId) image.dataset.ready = "true"; };
    const showSmaller = () => {
      if (slot.imageFor !== videoId) return;
      // A few concerts have no picture this size.
      image.src = recordPicture(videoId, "hqdefault");
      image.decode().then(show, () => undefined);
    };
    image.decode().then(() => (isMissingPicture(image) ? showSmaller() : show()), showSmaller);
  }

  /** Flipping uses the lighter pictures. The large ones come when the crate is still. */
  function sharpen() {
    if (isHidden || frame) return;
    const center = Math.round(motion.target);
    for (const p of [center, center + 1, center - 1]) {
      const slot = slotAt(p);
      const videoId = slot.imageFor;
      if (!videoId || !needsSharpPicture(slot.image.offsetWidth)) continue;
      void loadSharpPicture(videoId).then((url) => {
        // Decoding can take a frame, so never while the crate moves; it asks again when it stops.
        if (!url || frame || slot.imageFor !== videoId || slot.image.src === url) return;
        slot.image.src = url;
        slot.image.decode().then(() => { if (slot.imageFor === videoId) slot.image.dataset.ready = "true"; }, () => undefined);
      });
    }
  }

  function sharpenSoon() {
    window.clearTimeout(sharpenTimer);
    sharpenTimer = window.setTimeout(sharpen, SHARPEN_AFTER_MS);
  }

  function fill(slot: Slot, index: number, isForced = false) {
    if (slot.index === index && !isForced) return;
    slot.index = index;
    const item = crate().itemAt(index);
    const kind = item?.kind ?? (index >= 0 && index < crate().length ? "waiting" : "none");
    slot.root.dataset.kind = kind;
    const { paper, ink } = sleeveAt(index);
    slot.root.style.setProperty("--paper", paper);
    slot.root.style.setProperty("--paper-ink", ink);
    slot.name.textContent = item?.kind === "record" ? item.record.artist : item ? GENRES[item.genre] : "";
    slot.note.textContent = noteFor(crate(), index);
    const videoId = item?.kind === "record" ? item.record.videoId : null;
    if (item?.kind === "record") slot.image.style.setProperty("--focus", String(item.record.focus));
    if (slot.imageFor !== videoId) {
      slot.image.removeAttribute("src");
      slot.image.dataset.ready = "false";
      slot.imageFor = null;
    }
  }

  function loadPictures() {
    const center = Math.round(motion.target);
    for (const p of motion.positions()) {
      const distance = p - center;
      // Spread out, only the front record is kept ready, for the way back.
      if (isHidden ? distance !== 0 : distance < -IN_FRONT || distance > readyBehind) continue;
      const slot = slotAt(p);
      const record = slot.index === null ? undefined : crate().recordAt(slot.index);
      if (record) loadPicture(slot, record.videoId);
    }
    if (!frame) sharpenSoon();
  }

  /* ---- drawing ---- */

  function draw() {
    let { gap, names } = size;
    if (spacing) {
      const t = Math.min(1, (performance.now() - spacing.at) / 380);
      const k = 1 - (1 - t) ** 4;
      gap = spacing.gap + (gap - spacing.gap) * k;
      names = spacing.names + (names - spacing.names) * k;
      if (t >= 1) spacing = null;
    }
    const frontPosition = Math.round(motion.target);
    for (const p of motion.positions()) {
      const slot = slotAt(p);
      fill(slot, motion.indexAt(p));
      const depth = p - motion.x;
      const pose = poseAt(depth, names, motion.speed);
      const transform = `translate3d(0,${(pose.y * gap + pose.rise).toFixed(2)}px,0)${pose.tilt ? ` rotateX(${pose.tilt.toFixed(2)}deg)` : ""} scale(${pose.scale.toFixed(4)})`;
      const opacity = pose.opacity.toFixed(3);
      const shade = pose.shade.toFixed(3);
      const { style } = slot.root;
      if (slot.transform !== transform) style.transform = slot.transform = transform;
      if (slot.opacity !== opacity) {
        style.opacity = slot.opacity = opacity;
        style.visibility = pose.opacity === 0 ? "hidden" : "visible";
      }
      if (slot.shadeOpacity !== shade) slot.shade.style.opacity = slot.shadeOpacity = shade;
      const zIndex = String(1000 - (p - frontPosition));
      if (style.zIndex !== zIndex) style.zIndex = zIndex;
      const isFront = String(p === frontPosition);
      if (slot.root.dataset.front !== isFront) slot.root.dataset.front = isFront;
    }
  }

  function tick(now: number) {
    const isMoving = motion.tick(Math.max(0.001, (now - last) / 1000));
    last = now;
    draw();
    loadPictures();
    frame = isMoving || spacing ? requestAnimationFrame(tick) : 0;
    if (!frame) sharpenSoon();
  }

  function wake() {
    if (isHidden) {
      motion.reset(motion.targetIndex);
      draw();
      loadPictures();
      return;
    }
    if (frame) return;
    last = performance.now() - 16;
    frame = requestAnimationFrame(tick);
  }

  function announce() {
    const record = crate().recordAt(front);
    const section = crate().sectionAt(front);
    stage.setAttribute("aria-valuenow", String(front));
    stage.setAttribute("aria-valuemax", String(crate().length));
    stage.setAttribute("aria-valuetext", record
      ? `${record.artist}, ${songCount(record)}${section ? `, ${GENRES[section.genre]}, ${front - section.start} of ${section.count}` : ""}`
      : "Loading");
  }

  /** Tells the page which record is coming, without waiting for the animation. */
  function reportFront() {
    const index = crate().settle(Math.min(crate().length - 1, Math.max(0, motion.targetIndex)));
    if (index === front) return;
    front = index;
    announce();
    latest.current.onFront(index);
  }

  function go(index: number, isInstant = false) {
    if (!isInstant) readyBehind = READY_BEHIND;
    motion.goTo(index, isInstant || prefersStillness());
    reportFront();
    wake();
  }

  function step(direction: 1 | -1) {
    readyBehind = READY_BEHIND;
    const index = motion.targetIndex;
    const isMoved = motion.step(direction);
    if (prefersStillness()) motion.reset(isMoved ? motion.targetIndex : index);
    reportFront();
    wake();
    return isMoved;
  }

  /* ---- size ---- */

  function measure() {
    const style = getComputedStyle(stage);
    const slot = slots[0].root;
    return {
      gap: gapProbe.offsetHeight + (parseFloat(getComputedStyle(gapProbe).height) % 1 || 0),
      names: Number(style.getPropertyValue("--names")) || 6,
      width: slot.offsetWidth,
      height: slot.offsetHeight,
      stageHeight: stage.offsetHeight,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
    };
  }

  /** The bar came or went: move from the old size to the new one, with transforms only. */
  function resized() {
    const before = size;
    const moving = resizing?.playState === "running" ? new DOMMatrix(getComputedStyle(stack).transform) : new DOMMatrix();
    size = measure();
    const isSameWindow = before.windowWidth === size.windowWidth && before.windowHeight === size.windowHeight;
    const isChanged = before.width !== size.width || before.stageHeight !== size.stageHeight;
    if (before.width && size.width && isSameWindow && isChanged && !isHidden && !prefersStillness()) {
      resizing?.cancel();
      const scale = (before.width * moving.a) / size.width;
      const fall = before.stageHeight - size.stageHeight + moving.f;
      resizing = stack.animate(
        [{ transform: `translateY(${fall}px) scale(${scale})` }, { transform: "none" }],
        { duration: 420, easing: "cubic-bezier(0.22, 0.9, 0.24, 1)" },
      );
      // The shelf, and on a phone the song strip, stand on the bar as well.
      const fallen = `0 ${before.stageHeight - size.stageHeight}px`;
      for (const element of stage.closest(".crate-home")?.querySelectorAll("[data-stands-on-bar]") ?? []) {
        if (element.matches(".song-panel") && getComputedStyle(element).position !== "absolute") continue;
        element.animate([{ translate: fallen }, { translate: "0 0" }], { duration: 420, easing: "cubic-bezier(0.22, 0.9, 0.24, 1)" });
      }
      spacing = { gap: before.gap / scale, names: before.names, at: performance.now() };
    }
    draw();
    if (spacing) wake();
  }
  const observer = new ResizeObserver(resized);

  /* ---- hands ---- */

  let press: { id: number; y: number; isDrag: boolean } | null = null;
  let draggedAt = 0;

  function pointerDown(event: PointerEvent) {
    if (event.button !== 0 || press) return;
    press = { id: event.pointerId, y: event.clientY, isDrag: false };
  }
  function pointerMove(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    const distance = event.clientY - press.y;
    if (!press.isDrag) {
      if (Math.abs(distance) < DRAG_START_PX) return;
      press.isDrag = true;
      press.y = event.clientY;
      stage.setPointerCapture(press.id);
      stage.dataset.dragging = "true";
      readyBehind = READY_BEHIND;
      motion.startDrag();
      return;
    }
    motion.dragBy(distance / DRAG_RECORD_PX);
    reportFront();
    wake();
  }
  function pointerEnd(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    const { isDrag } = press;
    press = null;
    if (!isDrag) return;
    draggedAt = performance.now();
    delete stage.dataset.dragging;
    motion.endDrag();
    if (prefersStillness()) motion.reset(motion.targetIndex);
    reportFront();
    wake();
  }

  function click(event: MouseEvent) {
    // Letting go after a drag also counts as a click for the browser.
    if (performance.now() - draggedAt < 80) return;
    const root = (event.target as HTMLElement).closest<HTMLElement>(".crate-slot");
    const slot = slots.find((candidate) => candidate.root === root);
    if (!slot || slot.index === null) {
      if ((event.target as HTMLElement).closest(".crate-box")) latest.current.onPlay();
      return;
    }
    if (crate().isDivider(slot.index)) return latest.current.onDividerPressed(slot.index);
    if (!crate().recordAt(slot.index)) return;
    if (slot.index === motion.targetIndex) latest.current.onPlay();
    else go(slot.index);
  }

  const wheel = { sum: 0, steppedAt: 0, seenAt: 0, peak: 0, timer: 0 };
  function turnWheel(event: WheelEvent) {
    if (event.ctrlKey) return;
    event.preventDefault();
    const delta = (Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX) * (event.deltaMode ? 30 : 1);
    const now = performance.now();
    if (now - wheel.seenAt > 160 || Math.sign(delta) !== Math.sign(wheel.sum || delta)) wheel.sum = wheel.peak = 0;
    wheel.seenAt = now;
    wheel.peak = Math.max(Math.abs(delta), wheel.peak * 0.985);
    // A trackpad keeps sending smaller and smaller turns after the fingers have left. Those do not flip.
    if (Math.abs(delta) < wheel.peak * 0.3) return;
    wheel.sum += delta;
    window.clearTimeout(wheel.timer);
    const flip = () => {
      const direction = Math.sign(wheel.sum) as 1 | -1;
      wheel.sum = 0;
      wheel.steppedAt = performance.now();
      step(direction);
    };
    if (Math.abs(wheel.sum) < WHEEL_RECORD_PX) return;
    const wait = WHEEL_PACE_MS - (now - wheel.steppedAt);
    if (wait <= 0) flip();
    else wheel.timer = window.setTimeout(flip, wait);
  }

  const showPlayback = () => {
    for (const slot of slots) {
      if (slot.index === null) continue;
      const note = noteFor(crate(), slot.index);
      if (slot.note.textContent !== note) slot.note.textContent = note;
    }
  };
  let shownPlayback = "";
  const unsubscribe = concertPlayback.subscribe(() => {
    const { concert, isStarted, isPlaying } = concertPlayback.getState();
    const key = `${isStarted && concert?.videoId}:${isPlaying}`;
    if (key === shownPlayback) return;
    shownPlayback = key;
    showPlayback();
  });

  stage.addEventListener("pointerdown", pointerDown);
  stage.addEventListener("pointermove", pointerMove);
  stage.addEventListener("pointerup", pointerEnd);
  stage.addEventListener("pointercancel", pointerEnd);
  stage.addEventListener("click", click);
  stage.addEventListener("wheel", turnWheel, { passive: false });
  size = measure();
  draw();
  announce();
  loadPictures();
  observer.observe(stage);

  return {
    goTo: go,
    step,
    setHidden(next: boolean) {
      isHidden = next;
      if (next) wake();
      else loadPictures();
    },
    /** The rest of the crate arrived, or it was updated on the server. */
    crateChanged() {
      motion.update(front, crate().length, (index) => crate().isDivider(index));
      for (const p of motion.positions()) fill(slotAt(p), motion.indexAt(p), true);
      draw();
      announce();
      loadPictures();
    },
    pictureBox(): Box {
      // The room, because the stage itself is moved aside while the crate is spread out.
      const box = stage.parentElement!.getBoundingClientRect();
      const style = getComputedStyle(stack);
      const height = size.height - 34;
      return {
        left: box.left + parseFloat(style.left) - size.width / 2,
        top: box.bottom - parseFloat(style.bottom) - height,
        width: size.width,
        height,
      };
    },
    destroy() {
      cancelAnimationFrame(frame);
      window.clearTimeout(wheel.timer);
      observer.disconnect();
      window.clearTimeout(sharpenTimer);
      unsubscribe();
      stage.removeEventListener("pointerdown", pointerDown);
      stage.removeEventListener("pointermove", pointerMove);
      stage.removeEventListener("pointerup", pointerEnd);
      stage.removeEventListener("pointercancel", pointerEnd);
      stage.removeEventListener("click", click);
      stage.removeEventListener("wheel", turnWheel);
    },
  };
}
