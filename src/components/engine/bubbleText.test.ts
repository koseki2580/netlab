import { describe, expect, it } from 'vitest';
import { createTranslator } from '../../i18n/createTranslator';
import { en } from '../../i18n/locales/en';
import * as lazy from '../simulation/lazyDropWords';
import { bubbleText } from './bubbleText';
import type { HopBubble } from './packetStory';

const unanswered: HopBubble = {
  kind: 'drop',
  nodeId: 'pc-a',
  key: 'simulation.packetStory.dropOther',
  params: { reason: 'arp-no-reply' },
};

function words(catalog: Record<string, string>) {
  const merged = { ...en, ...catalog };
  return {
    locale: 'en',
    t: createTranslator('en', merged),
    has: (key: string) => merged[key] !== undefined,
    lazy,
  };
}

// TC-3161: a catalogue passed in may name its own words for a drop reason.
describe('TC-3161: the words of a drop bubble', () => {
  it('uses the catalogue’s own words for the reason when it has them', () => {
    const own = { 'simulation.packetStory.dropReason.arp-no-reply': 'Not sent: no way out' };
    expect(bubbleText(unanswered, words(own))).toBe('Not sent: no way out');
  });

  it('keeps the built-in words for the reason when the catalogue has none', () => {
    expect(bubbleText(unanswered, words({}))).toBe(
      'Stopped here: nobody in its VLAN answered the ARP, so nothing was sent',
    );
  });

  it('says a drop with no built-in words by its catalogue key', () => {
    const noRoute: HopBubble = {
      ...unanswered,
      key: 'simulation.packetStory.dropNoRoute',
      params: { reason: 'no-route' },
    };
    expect(bubbleText(noRoute, words({}))).toBe(en['simulation.packetStory.dropNoRoute']);
  });
});
