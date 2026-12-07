import type { TranslatorFn } from '../../i18n/types';
import type { HopBubble } from './packetStory';

/** The words loaded on demand for some drop reasons (`lazyDropWords.ts`). */
interface LazyWords {
  dropWords(reason: string | undefined, locale: string): string | null;
  bubbleWords(reason: string, locale: string): string;
}

export interface BubbleWords {
  readonly locale: string;
  readonly t: TranslatorFn;
  /** Whether the catalogue in use names a key; absent, it is taken to name none of its own. */
  readonly has?: ((key: string) => boolean) | undefined;
  /** Null until loaded. */
  readonly lazy: LazyWords | null;
}

/** The key under which a catalogue may name its own words for a drop reason (REQ-460). */
export function ownDropKey(reason: string): string {
  return `simulation.packetStory.dropReason.${reason}`;
}

/** The drop reason a bubble is about, or undefined for any other bubble. */
export function droppedReason(bubble: HopBubble | null | undefined): string | undefined {
  return bubble?.kind === 'drop' ? bubble.params.reason : undefined;
}

/**
 * The sentence the canvas says in a hop bubble.
 *
 * A drop is said, in order of preference, in the catalogue's own words for its
 * reason (`simulation.packetStory.dropReason.<reason>`, REQ-460), in the words
 * loaded on demand for that reason (REQ-350, REQ-353), or by the bubble's key.
 */
export function bubbleText(bubble: HopBubble | null, words: BubbleWords): string | null {
  if (!bubble) return null;
  const reason = droppedReason(bubble);
  if (reason) {
    const own = ownDropKey(reason);
    if (words.has?.(own)) return words.t(own, bubble.params);
    if (words.lazy?.dropWords(reason, words.locale)) {
      return words.lazy.bubbleWords(reason, words.locale);
    }
  }
  return words.t(bubble.key, bubble.params);
}
