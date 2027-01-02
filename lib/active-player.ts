/** Only one video on the site may make sound: whoever starts playing pauses the previous one. */
let active: { owner: object; pause: () => void } | null = null;

export function claimPlayback(owner: object, pause: () => void) {
  const previous = active;
  active = { owner, pause };
  if (previous && previous.owner !== owner) previous.pause();
}

export function releasePlayback(owner: object) {
  if (active?.owner === owner) active = null;
}
