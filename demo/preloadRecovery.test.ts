import { describe, expect, it } from 'vitest';
import { recoverFromStaleChunks } from './preloadRecovery';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

function preloadError(target: EventTarget): Event {
  const event = new Event('vite:preloadError', { cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe('recoverFromStaleChunks', () => {
  // TC-3354
  it('reloads the page once when a page chunk of an older deploy fails to load', () => {
    const target = new EventTarget();
    let reloads = 0;
    recoverFromStaleChunks({
      target,
      storage: memoryStorage(),
      reload: () => reloads++,
      now: () => 1_000,
    });

    const event = preloadError(target);

    expect(reloads).toBe(1);
    expect(event.defaultPrevented).toBe(true);
  });

  // TC-3355
  it('does not reload again when the chunk still fails right after the reload', () => {
    const storage = memoryStorage();
    let reloads = 0;
    let time = 1_000;
    const target = new EventTarget();
    recoverFromStaleChunks({ target, storage, reload: () => reloads++, now: () => time });
    preloadError(target);

    // The page reloaded: a fresh document installs the handler again.
    const afterReload = new EventTarget();
    recoverFromStaleChunks({
      target: afterReload,
      storage,
      reload: () => reloads++,
      now: () => time,
    });
    time += 2_000;
    const event = preloadError(afterReload);

    expect(reloads).toBe(1);
    expect(event.defaultPrevented).toBe(false);

    // Much later (a new deploy, say), a failure may reload once more.
    time += 60_000;
    preloadError(afterReload);
    expect(reloads).toBe(2);
  });

  // TC-3355
  it('does not reload when it cannot remember having reloaded', () => {
    const target = new EventTarget();
    let reloads = 0;
    recoverFromStaleChunks({ target, storage: null, reload: () => reloads++, now: () => 1_000 });

    const event = preloadError(target);

    expect(reloads).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });
});
