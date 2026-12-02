// Tiny notice board: widgets announce noteworthy moments, the dog barks about them.
// Each key is announced once, so re-renders don't repeat the same bark.

type Listener = (msg: string) => void;
const listeners: Listener[] = [];
const seen = new Set<string>();

export function announce(key: string, msg: string): void {
  if (seen.has(key)) return;
  seen.add(key);
  if (seen.size > 500) seen.clear();
  listeners.forEach((fn) => fn(msg));
}

export const onAnnounce = (fn: Listener) => listeners.push(fn);
