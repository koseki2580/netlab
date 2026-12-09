/** Where the demo notes when it last reloaded to recover a missing chunk. */
export const PRELOAD_RELOAD_KEY = 'netlab-preload-reload-at';

/** A second failure this soon after the reload is a real outage, not a stale tab. */
const RELOAD_GUARD_MS = 30_000;

interface Options {
  readonly target: EventTarget;
  readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly reload: () => void;
  readonly now: () => number;
}

/**
 * A tab left open across a deploy asks for page chunks the new deploy no
 * longer serves; Vite reports that as `vite:preloadError`. Reload once so the
 * tab picks up the new deploy. A reload that does not fix it (the chunk is
 * missing for some other reason) is not repeated, and without storage to
 * remember the reload the page does not reload at all, so it can never loop.
 */
export function recoverFromStaleChunks({ target, storage, reload, now }: Options): void {
  target.addEventListener('vite:preloadError', (event) => {
    if (!storage) return;
    try {
      const last = storage.getItem(PRELOAD_RELOAD_KEY);
      if (last !== null && now() - Number(last) < RELOAD_GUARD_MS) return;
      storage.setItem(PRELOAD_RELOAD_KEY, String(now()));
    } catch {
      return;
    }
    event.preventDefault();
    reload();
  });
}
