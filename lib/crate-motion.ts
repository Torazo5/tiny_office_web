/**
 * How the crate moves, without any DOM. One number, `x`, says which record is in
 * front; everything on screen is worked out from it, so a flip can be stopped
 * or reversed at any moment without a jump.
 *
 * Positions ("p") are not the same as places in the crate ("index"). A long
 * jump, say to another genre, flips through a dozen records and not hundreds:
 * the far records are spliced in just beyond what is on screen.
 */
export const IN_FRONT = 3;
export const BEHIND = 10;
/** Each position in the window has its own DOM element, `p % SLOT_COUNT`. */
export const SLOT_COUNT = IN_FRONT + 1 + BEHIND;

const STIFFNESS = 210;
const DAMPING = 25;
/** While a finger is down the records follow it closely. */
const DRAG_STIFFNESS = 900;
const DRAG_DAMPING = 58;
const MAX_SPEED = 24;
const STEP = 1 / 240;

export type Pose = { y: number; rise: number; tilt: number; scale: number; shade: number; opacity: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Where a record is, `depth` records behind the front one. Below zero it has
 * tipped towards you and out of the way. `y` counts in gaps between records,
 * `rise` in pixels.
 */
export function poseAt(depth: number, names: number, speed = 0): Pose {
  if (depth >= 0) {
    // Records spread slightly while they move, and settle together afterwards.
    const loose = Math.min(1, Math.abs(speed) / 12) * Math.sin(Math.min(1, depth / 5) * Math.PI) * 9;
    return {
      y: -depth * (1 - depth * 0.012),
      rise: -loose,
      tilt: 0,
      scale: 1 - depth * 0.024,
      shade: Math.min(0.42, depth * 0.05),
      opacity: clamp(names + 1 - depth, 0, 1),
    };
  }
  const fall = Math.min(1, -depth);
  return {
    y: 0,
    // Lifted a little clear of the crate first, then over the front edge.
    rise: fall * fall * 46 - Math.sin(fall * Math.PI) * 20,
    tilt: -78 * fall * fall * (1.6 - 0.6 * fall),
    scale: 1 + fall * 0.05,
    shade: fall * 0.35,
    opacity: clamp((1 - fall) * 5, 0, 1),
  };
}

type Splice = { from: number; shift: number };

export class CrateMotion {
  x: number;
  speed = 0;
  target: number;
  length: number;
  private isDivider: (index: number) => boolean;
  private places = new Map<number, number>();
  private low = 0;
  private high = -1;
  private spliceBehind: Splice | null = null;
  private spliceInFront: Splice | null = null;
  private drag: { from: number; direction: number } | null = null;

  constructor(index: number, length: number, isDivider: (index: number) => boolean) {
    this.x = index;
    this.target = index;
    this.length = length;
    this.isDivider = isDivider;
    this.reset(index);
  }

  /** Starts over at a record, without moving. */
  reset(index: number) {
    this.x = this.target = index;
    this.speed = 0;
    this.drag = this.spliceBehind = this.spliceInFront = null;
    this.places.clear();
    this.low = index - IN_FRONT;
    this.high = index + BEHIND;
    for (let p = this.low; p <= this.high; p += 1) this.places.set(p, p);
  }

  /** The crate's contents changed; `index` is where the front record is now. */
  update(index: number, length: number, isDivider: (index: number) => boolean) {
    this.length = length;
    this.isDivider = isDivider;
    if (index !== this.targetIndex) this.reset(index);
  }

  /** Which place in the crate is shown at a position. */
  indexAt(p: number): number {
    const place = this.places.get(p);
    if (place !== undefined) return place;
    if (p > this.high) {
      if (this.spliceBehind && p >= this.spliceBehind.from) return p + this.spliceBehind.shift;
      return this.places.get(this.high)! + p - this.high;
    }
    if (this.spliceInFront && p <= this.spliceInFront.from) return p + this.spliceInFront.shift;
    return this.places.get(this.low)! + p - this.low;
  }

  get targetIndex() {
    return this.indexAt(Math.round(this.target));
  }

  get isDragging() {
    return this.drag !== null;
  }

  positions() {
    return [...this.places.keys()];
  }

  /** Moves the window over the positions that can be seen, or soon will be. */
  private cover() {
    const low = Math.ceil(this.x - 1e-6) - IN_FRONT;
    const high = Math.floor(this.x + 1e-6) + BEHIND;
    while (this.high < high) {
      const index = this.indexAt(this.high + 1);
      this.places.set(++this.high, index);
      if (this.spliceBehind?.from === this.high) this.spliceBehind = null;
    }
    while (this.low > low) {
      const index = this.indexAt(this.low - 1);
      this.places.set(--this.low, index);
      if (this.spliceInFront?.from === this.low) this.spliceInFront = null;
    }
    while (this.low < low) this.places.delete(this.low++);
    while (this.high > high) this.places.delete(this.high--);
  }

  goTo(index: number, isInstant = false) {
    this.drag = null;
    if (isInstant) return this.reset(index);
    const now = Math.round(this.target);
    const distance = index - this.indexAt(now);
    const p = now + distance;
    if (Math.abs(distance) <= BEHIND && this.indexAt(p) === index && Math.abs(p - this.x) <= SLOT_COUNT) {
      this.target = p;
      if (p <= this.high) this.spliceBehind = null;
      if (p >= this.low) this.spliceInFront = null;
      return;
    }
    if (distance > 0) {
      const from = this.high + 1;
      this.target = from + IN_FRONT;
      this.spliceBehind = { from, shift: index - this.target };
      this.spliceInFront = null;
    } else {
      const from = this.low - 1;
      this.target = from - BEHIND;
      this.spliceInFront = { from, shift: index - this.target };
      this.spliceBehind = null;
    }
  }

  /** One record on or back, past any divider card. False at either end of the crate. */
  step(direction: 1 | -1): boolean {
    let index = this.targetIndex + direction;
    if (this.isDivider(index)) index += direction;
    if (index < 0 || index >= this.length) {
      this.speed += direction * 2.4;
      return false;
    }
    this.goTo(index);
    return true;
  }

  startDrag() {
    this.target = Math.round(this.target);
    this.drag = { from: this.target, direction: 0 };
  }

  dragBy(records: number) {
    if (!this.drag) return;
    const { from } = this.drag;
    const index = this.indexAt(from);
    const wanted = from + records;
    // Divider cards at the very front and the last record: it gives a little, then holds.
    const first = from - index + (this.isDivider(0) ? 1 : 0);
    const last = from - index + this.length - 1;
    const held = clamp(wanted, first, last);
    this.target = held + clamp((wanted - held) * 0.25, -0.35, 0.35);
    this.drag.direction = Math.sign(records);
  }

  /** Lets go: settles on a record. There is no throwing. */
  endDrag() {
    if (!this.drag) return;
    const { from, direction } = this.drag;
    this.drag = null;
    const moved = this.target - from;
    // A short, clear pull is enough for one record.
    let p = Math.round(from + moved + direction * 0.2);
    const index = this.indexAt(p);
    if (index < 0 || index >= this.length) p = Math.round(this.target);
    if (this.isDivider(this.indexAt(p))) p += direction < 0 && this.indexAt(p) > 0 ? -1 : 1;
    this.target = p;
  }

  /** Moves on by `seconds`. False once everything is still. */
  tick(seconds: number): boolean {
    const stiffness = this.drag ? DRAG_STIFFNESS : STIFFNESS;
    const damping = this.drag ? DRAG_DAMPING : DAMPING;
    let left = Math.min(seconds, 0.05);
    while (left > 0) {
      const dt = Math.min(STEP, left);
      left -= dt;
      this.speed += (stiffness * (this.target - this.x) - damping * this.speed) * dt;
      this.speed = clamp(this.speed, -MAX_SPEED, MAX_SPEED);
      this.x += this.speed * dt;
    }
    const isStill = Math.abs(this.target - this.x) < 0.0015 && Math.abs(this.speed) < 0.02;
    if (isStill) {
      this.x = this.target;
      this.speed = 0;
    }
    this.cover();
    return !isStill;
  }
}
